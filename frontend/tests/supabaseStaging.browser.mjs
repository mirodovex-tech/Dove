// Real HTTP + browser smoke; opt-in protected runtime credentials, no API mocks.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { stagingPoolOptions } from '../../backend/dist/db/staging-runtime.js';
const require = createRequire(import.meta.url), pg = require('../../backend/node_modules/pg');
const credentialPath = process.env.DOVE_STAGING_CREDENTIALS;
if (!credentialPath || (await stat(credentialPath)).mode & 0o077) throw new Error('Owner-only staging credential file required.');
const c = JSON.parse(await readFile(credentialPath, 'utf8'));
const base = process.env.DOVE_STAGING_URL ?? 'http://127.0.0.1:5174';
const hosted = new URL(base).hostname === 'dove-supabase-staging-29x6y.sevalla.app' && new URL(base).protocol === 'https:';
if (new URL(base).hostname !== '127.0.0.1' && !hosted) throw new Error('Only loopback or the explicitly approved staging host is allowed.');
const reportPrefix = hosted ? 'supabase-hosted-staging' : 'supabase-staging';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const userIds = [], results = [], pageErrors = [], foreignRequests = [], foreignResponses = [], blockedForeignRequests = [], cspViolations = [];
const client = new pg.Client(stagingPoolOptions(c.connection));
await client.connect();
try {
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', e => pageErrors.push(e.name));
    page.on('response', r => { if (new URL(r.url()).origin !== new URL(base).origin) foreignResponses.push(new URL(r.url()).origin); });
    page.on('requestfailed', r => { if (new URL(r.url()).origin !== new URL(base).origin) blockedForeignRequests.push({ origin: new URL(r.url()).origin, reason: r.failure()?.errorText }); });
    page.on('request', r => { if (new URL(r.url()).origin !== new URL(base).origin) foreignRequests.push(new URL(r.url()).origin); });
    await page.exposeFunction('recordStagingCspViolation', event => cspViolations.push(event));
    await page.addInitScript(() => { localStorage.setItem('dove.welcome.v2', '1'); document.addEventListener('securitypolicyviolation', event => { window.recordStagingCspViolation({ blockedURI: event.blockedURI, directive: event.effectiveDirective }); }); });
    assert.equal((await context.request.get(base + '/api/v1/auth/me')).status(), 401);
    await page.goto(base + '/login');
    await page.getByRole('heading', { name: 'Dove · Private staging' }).waitFor();
    await page.getByLabel('Staging access password').fill(c.gateSecret);
    await page.getByRole('button', { name: 'Enter staging' }).click();
    await page.waitForURL(base + '/');
    const ready = await context.request.get(base + '/ready'); assert.equal(ready.status(), 200);
    const email = `staging-http-${randomUUID()}@example.com`, password = 'SyntheticStaging123!';
    const signup = await context.request.post(base + '/api/v1/auth/register', { data: { email, password, name: 'Synthetic staging tester', isAtLeast13: true, acceptedTerms: true } });
    assert.equal(signup.status(), 201);
    const user = await signup.json(); userIds.push(user.user.id);
    const auth = { Authorization: 'Bearer ' + user.accessToken };
    const create = await context.request.post(base + '/api/v1/habits', { headers: auth, data: { name: 'Synthetic staging habit', schedule: { type: 'daily' } } }); assert.equal(create.status(), 201);
    // Real visible native-login form, not an injected access token or mocked API.
    await page.context().clearCookies({ name: 'dove_access_token' });
    await page.goto(base + '/login');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.locator('input[autocomplete="current-password"]').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL('**/today', { timeout: 30000 });
    await page.getByText('PRIVATE STAGING · SYNTHETIC DATA · NOT YOUR LIVE ACCOUNT', { exact: true }).waitFor();
    const bob = await context.request.post(base + '/api/v1/auth/register', { data: { email: `staging-other-${randomUUID()}@example.com`, password, name: 'Synthetic second tester', isAtLeast13: true, acceptedTerms: true } });
    assert.equal(bob.status(), 201); const second = await bob.json(); userIds.push(second.user.id);
    const list = await context.request.get(base + '/api/v1/habits', { headers: { Authorization: 'Bearer ' + second.accessToken } });
    assert.equal(list.status(), 200); assert.ok(!(await list.text()).includes('Synthetic staging habit'));
    for (const path of ['/api/v1/connectors', '/api/v1/subscriptions', '/api/v1/auth/google/start', '/api/v1/system/aws']) assert.equal((await context.request.get(base + path, { headers: auth })).status(), 503);
    // Screenshot contains only synthetic account/records, never gate/DB secrets.
    await page.screenshot({ path: `/home/user/dove-check/${reportPrefix}-${width}.png`, fullPage: true });
    results.push({ width, passed: true, privateGate: true, ready: true, realSignupAndLogin: true, habitCreated: true, secondUserIsolation: true, externalIntegrationsBlocked: true, apiTransport: 'real HTTP to restricted-login Supabase staging' });
    await context.close();
  }
  assert.deepEqual(pageErrors, []); assert.deepEqual(foreignResponses, []);
  assert.equal(blockedForeignRequests.length, foreignRequests.length);
  assert.ok(blockedForeignRequests.every(r => r.origin === 'https://fonts.googleapis.com'));
  assert.equal(cspViolations.filter(v => v.blockedURI.startsWith('https://fonts.googleapis.com')).length, foreignRequests.length);
} finally {
  if (userIds.length) await client.query('DELETE FROM dove_private.users WHERE id = ANY($1::text[])', [userIds]);
  await client.end(); await browser.close();
}
await writeFile(`/home/user/dove-check/${reportPrefix}-browser-report.json`, JSON.stringify({ passed: true, target: hosted ? base : 'workspace-loopback', results, pageErrors, foreignRequests, foreignResponses, blockedForeignRequests, cspViolations, syntheticUsersRemoved: userIds.length, productionConfigurationChanged: false }, null, 2) + '\n');
console.log(JSON.stringify({ passed: true, widths: results.map(r => r.width), pageErrors, foreignResponses, blockedForeignRequests, cspViolations, fixturesRemoved: userIds.length }));
