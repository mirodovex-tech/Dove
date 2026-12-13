// Opt-in real hosted-staging browser acceptance. Never production, never real payment.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { stagingPoolOptions } from '../../backend/dist/db/staging-runtime.js';
const require = createRequire(import.meta.url), pg = require('../../backend/node_modules/pg');
const file = process.env.DOVE_STAGING_CREDENTIALS;
if (!file || (await stat(file)).mode & 0o077) throw new Error('Owner-only staging credentials required.');
const c = JSON.parse(await readFile(file, 'utf8'));
const base = 'https://dove-supabase-staging-29x6y.sevalla.app';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const client = new pg.Client(stagingPoolOptions(c.connection));
const users = [], results = [], pageErrors = [];
await client.connect();
try {
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 950 } });
    const page = await context.newPage(); page.on('pageerror', e => pageErrors.push(e.name));
    await page.goto(base + '/plans');
    await page.getByLabel('Staging access password').fill(c.gateSecret);
    await page.getByRole('button', { name: 'Enter staging' }).click();
    await page.waitForURL(base + '/'); await page.goto(base + '/plans');
    await page.getByRole('heading', { name: 'A little less to carry.' }).waitFor();
    for (const [id, standard, launch] of [['mid', '$19.99', '$13.99'], ['plus', '$29.99', '$19.99'], ['ultra', '$59.99', '$43.99']]) {
      const card = page.getByTestId('plan-' + id);
      assert.match(await card.getByTestId('standard-price').innerText(), new RegExp(standard.replace(/[$.]/g, '\\$&')));
      assert.ok((await card.getByTestId('launch-price').innerText()).includes(launch));
      assert.equal(await card.getByRole('button', { name: 'Checkout not open' }).isDisabled(), true);
    }
    await page.getByRole('button', { name: 'Annual · 2 months equivalent savings' }).click();
    for (const [id, standard, launch] of [['mid', '$199.90', '$139.90'], ['plus', '$299.90', '$199.90'], ['ultra', '$599.90', '$439.90']]) {
      const card = page.getByTestId('plan-' + id);
      assert.ok((await card.getByTestId('standard-price').innerText()).includes(standard));
      assert.ok((await card.getByTestId('launch-price').innerText()).includes(launch));
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.screenshot({ path: `/home/user/dove-check/pricing-${width}.png`, fullPage: true });
    const catalogue = await context.request.get(base + '/api/v1/subscriptions/plans');
    assert.equal(catalogue.status(), 200); const data = await catalogue.json();
    assert.equal(data.pricingPolicy.checkoutEnabled, false); assert.equal(data.pricingPolicy.launch.startsAt, null);
    assert.equal((await context.request.post(base + '/api/v1/subscriptions/checkout', { data: { tier: 'plus', billingCycle: 'monthly', provider: 'stripe' } })).status(), 503);
    const signup = await context.request.post(base + '/api/v1/auth/register', { data: { email: `pricing-memory-${randomUUID()}@example.com`, password: 'SyntheticStaging123!', name: 'Synthetic memory tester', isAtLeast13: true, acceptedTerms: true } });
    assert.equal(signup.status(), 201); const session = await signup.json(); users.push(session.user.id);
    await page.addInitScript(token => { localStorage.setItem('dove.token', token); localStorage.setItem('dove.questions.v1', '1'); localStorage.setItem('dove.welcome.v2', '1'); }, session.accessToken);
    await page.goto(base + '/settings');
    const memory = page.locator('section', { has: page.getByRole('heading', { name: 'What Dove remembers' }) });
    await memory.getByRole('button', { name: 'Enable long-term memory' }).click();
    await memory.getByText('Memory enabled. No old conversations were imported.', { exact: true }).waitFor();
    const entry = memory.getByLabel('Save a useful preference');
    await entry.fill('Synthetic preference: short answers first.');
    await memory.getByRole('button', { name: 'Save preference', exact: true }).click();
    await memory.getByText('Preference saved.', { exact: true }).waitFor();
    const raw = await client.query('SELECT content FROM dove_private.dove_memories WHERE user_id=$1', [session.user.id]);
    assert.equal(raw.rows.length, 1); assert.ok(raw.rows[0].content.startsWith('enc:v1:'));
    await page.reload();
    await memory.getByText('Synthetic preference: short answers first.', { exact: true }).waitFor();
    await memory.getByRole('button', { name: 'Edit preference 1', exact: true }).click();
    await memory.getByLabel('Edit preference', { exact: true }).fill('Synthetic updated preference.');
    await memory.getByRole('button', { name: 'Save changes', exact: true }).click();
    await memory.getByText('Preference updated.', { exact: true }).waitFor();
    await memory.getByRole('button', { name: 'Forget preference 1', exact: true }).click();
    const confirmation = memory.getByRole('group', { name: 'Confirm forgetting' });
    await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await memory.getByText('Synthetic updated preference.', { exact: true }).count(), 1);
    await memory.getByRole('button', { name: 'Forget preference 1', exact: true }).click();
    await confirmation.getByRole('button', { name: 'Confirm forget preference', exact: true }).click();
    await memory.getByText('Preference forgotten.', { exact: true }).waitFor();
    await memory.getByLabel('Save a useful preference').fill('Synthetic second preference.');
    await memory.getByRole('button', { name: 'Save preference', exact: true }).click();
    await memory.getByText('Preference saved.', { exact: true }).waitFor();
    await memory.getByRole('button', { name: 'Forget all', exact: true }).click();
    await confirmation.getByRole('button', { name: 'Confirm forget all', exact: true }).click();
    await memory.getByText('All saved preferences were forgotten. Memory remains on.', { exact: true }).waitFor();
    await memory.getByRole('button', { name: 'Turn off & forget', exact: true }).click();
    await confirmation.getByRole('button', { name: 'Confirm turn off', exact: true }).click();
    await memory.getByRole('button', { name: 'Enable long-term memory' }).waitFor();
    await page.reload(); await memory.getByRole('button', { name: 'Enable long-term memory' }).waitFor();
    await page.screenshot({ path: `/home/user/dove-check/memory-polish-${width}.png`, fullPage: true });
    results.push({ width, approvedMonthlyAndAnnualPrices: true, checkoutBlocked: true, launchNotStarted: true, noHorizontalOverflowOnPricing: true, memoryEnableSaveReloadEditConfirmedForgetAndDisable: true, encryptedMemoryStorage: true });
    await context.close();
  }
  assert.deepEqual(pageErrors, []);
} finally {
  if (users.length) await client.query('DELETE FROM dove_private.users WHERE id=ANY($1::text[])', [users]);
  await client.end(); await browser.close();
}
await writeFile('/home/user/dove-check/pricing-memory-hosted-browser-report.json', JSON.stringify({ passed: true, results, pageErrors, syntheticUsersRemoved: users.length, realPayments: false, productionChanged: false }, null, 2) + '\n');
console.log(JSON.stringify({ passed: true, widths: results.map(r => r.width), pageErrors, fixturesRemoved: users.length }));
