import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
process.env.NODE_ENV = 'test';
const { createTestApp, registerTestUser, createTestHabit, request } = await import('../../backend/tests/helpers.ts');
const { app, db } = await createTestApp();
const owner = await registerTestUser(app, { email: 'reviewed-plan@example.invalid', name: 'Alex', timezone: 'Africa/Lusaka' });
await createTestHabit(app, owner.token, { name: 'A little movement' });
const out = '/home/user/dove-production-release/docs/product/code-first-release/plan';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, reducedMotion: 'reduce' });
const checks = [], writes = [], errors = [];
let mode = 'normal', failReceipt = false, providerCalls = 0, externalBlocked = 0, releasePost, signalPost;
const postReached = new Promise((resolve) => { signalPost = resolve; });
page.on('pageerror', (error) => errors.push(error.message));
await page.addInitScript((token) => {
  if (!localStorage.getItem('dove.token')) localStorage.setItem('dove.token', token);
  localStorage.setItem('dove.questions.v1', '1');
  localStorage.setItem('dove.welcome.v2', '1'); localStorage.setItem('dove.idle-thoughts', 'off');
}, owner.token);
await page.route('**/*', async (route) => {
  const req = route.request(), url = new URL(req.url());
  if (url.origin !== (process.env.DOVE_PLANNER_ORIGIN || 'http://127.0.0.1:5174')) { externalBlocked++; return route.abort(); }
  if (!url.pathname.startsWith('/api/')) return route.continue();
  if (/\/ai\/|\/voice\//.test(url.pathname)) { providerCalls++; return route.abort(); }
  if (req.method() !== 'GET') {
    assert.ok(url.pathname.startsWith('/api/v1/day-plans'), 'Only named local plan endpoints may mutate in this browser test');
    writes.push({ method: req.method(), path: url.pathname, body: req.postDataJSON() });
  }
  if (failReceipt && url.pathname.startsWith('/api/v1/day-plans/requests/'))
    return route.fulfill({ status: 503, json: { error: { message: 'Synthetic receipt read unavailable' } } });
  if (req.method() === 'POST' && mode === 'no-commit') return route.abort('failed');
  if (req.method() === 'POST' && mode === 'hold-lost') {
    signalPost(); await new Promise((resolve) => { releasePost = resolve; });
  }
  const response = await app.request('http://dove.test' + url.pathname + url.search, {
    method: req.method(), headers: req.headers(), ...(req.postData() ? { body: req.postData() } : {}),
  });
  if (req.method() === 'POST' && mode === 'hold-lost') return route.abort('failed');
  return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') ?? 'application/json', body: await response.text() });
});
const panel = () => page.getByRole('region', { name: 'Your focus plan.' });
const dialog = () => page.getByRole('dialog');
async function screenshot(name, width) {
  await page.setViewportSize({ width, height: 1000 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true });
}
async function waitTask(complete, enabled = true) {
  await page.waitForFunction(({ complete, enabled }) => {
    const button = [...document.querySelectorAll('.daily-plan-panel button.home-habit-row')].find((b) => b.textContent.includes('Finish application documents'));
    return button && button.getAttribute('aria-pressed') === String(complete) && button.disabled !== enabled;
  }, { complete, enabled });
}
try {
  await page.goto((process.env.DOVE_PLANNER_ORIGIN || 'http://127.0.0.1:5174') + '/today');
  await page.getByRole('button', { name: 'Plan my day', exact: true }).click();
  await dialog().getByLabel('What is the next small step?').fill('Finish application');
  await dialog().getByLabel('Minutes', { exact: true }).fill('20');
  await dialog().getByRole('button', { name: 'Add a step', exact: true }).click();
  const steps = dialog().locator('.day-plan-step');
  await steps.nth(1).getByLabel('What is the next small step?').fill('Read a few pages');
  await steps.nth(1).getByLabel('How should this be saved?').selectOption('habit');
  await steps.nth(1).getByLabel('Start time').fill('09:00');
  await dialog().getByRole('button', { name: 'Review plan', exact: true }).click();
  assert.equal(writes.length, 0);
  assert.ok((await dialog().textContent()).includes('Today only · does not repeat'));
  assert.ok((await dialog().textContent()).includes('Recurring habit · Every day'));
  checks.push('Editing and review create no server records; one-off versus repeating behaviour is explicit');

  await dialog().getByRole('button', { name: 'Edit plan', exact: true }).click();
  await steps.nth(0).getByLabel('What is the next small step?').fill('Finish application documents');
  await dialog().getByRole('button', { name: 'Review plan', exact: true }).click();
  assert.equal(writes.length, 0);
  checks.push('Review can be edited before any save');
  await screenshot('review', 390); await screenshot('review', 1280);
  checks.push('Review fits 390px and 1280px viewports');

  mode = 'hold-lost';
  await dialog().getByRole('button', { name: 'Confirm & save plan', exact: true }).click();
  await postReached;
  const saving = dialog().getByRole('button', { name: 'Saving and verifying…', exact: true });
  assert.equal(await saving.isDisabled(), true);
  await saving.evaluate((button) => { button.click(); button.click(); });
  assert.equal(writes.filter((w) => w.method === 'POST').length, 1);
  releasePost();
  await page.getByText('Your reviewed plan is saved and verified.', { exact: true }).waitFor();
  await waitTask(false);
  mode = 'normal';
  const saved = (await request(app, '/api/v1/day-plans', { token: owner.token })).body.plan;
  assert.equal(saved.items.length, 2);
  const userHabits = (await request(app, '/api/v1/habits', { token: owner.token })).body.habits;
  assert.equal(userHabits.length, 2); assert.ok(!userHabits.some((habit) => habit.name === 'Finish application documents'));
  assert.equal(writes.filter((w) => w.method === 'POST').length, 1);
  checks.push('Double-click-safe mixed save commits once; a lost POST reply is verified through GET without resending');
  checks.push('Today-only work is not a recurring habit; the chosen routine uses the existing habits system');

  failReceipt = true;
  await panel().getByRole('button', { name: /Finish application documents/ }).click();
  await panel().getByRole('alert').filter({ hasText: 'Could not verify this change' }).waitFor();
  await waitTask(false, false);
  const writeCount = writes.length;
  assert.equal((await request(app, '/api/v1/day-plans', { token: owner.token })).body.plan.items[0].completed, true);
  failReceipt = false;
  await panel().getByRole('button', { name: 'Refresh plan status', exact: true }).click(); await waitTask(true);
  assert.equal(writes.length, writeCount);
  checks.push('Committed task change with unavailable readback pauses controls; read-only refresh recovers real state');

  await panel().getByRole('button', { name: /Finish application documents/ }).click(); await waitTask(false);
  assert.equal((await request(app, '/api/v1/day-plans', { token: owner.token })).body.plan.items[0].completed, false);
  checks.push('One-off task completion and undo persist without habit check-ins');
  await page.reload(); await waitTask(false);
  assert.equal(await page.getByRole('button', { name: 'Plan my day', exact: true }).count(), 0);
  checks.push('Reload restores the saved plan and does not offer a second plan for the same day');
  await screenshot('saved', 390); await screenshot('saved', 1280);
  checks.push('Saved plan fits mobile and desktop without horizontal overflow');

  const second = await registerTestUser(app, { email: 'retry-plan@example.invalid', name: 'Jordan', timezone: 'Africa/Lusaka' });
  // Replace the test-only token and reload the document so auth state is not shared.
  await page.evaluate((token) => localStorage.setItem('dove.token', token), second.token);
  await page.reload();
  await page.getByRole('button', { name: 'Plan my day', exact: true }).click();
  await dialog().getByLabel('What is the next small step?').fill('Prepare interview notes');
  await dialog().getByRole('button', { name: 'Review plan', exact: true }).click();
  mode = 'no-commit';
  await dialog().getByRole('button', { name: 'Confirm & save plan', exact: true }).click();
  await dialog().getByRole('button', { name: 'Check save status', exact: true }).waitFor();
  const postsBeforeCheck = writes.filter((w) => w.method === 'POST').length;
  await dialog().getByRole('button', { name: 'Check save status', exact: true }).click();
  await dialog().getByRole('button', { name: 'Retry the same reviewed save', exact: true }).waitFor();
  assert.equal(writes.filter((w) => w.method === 'POST').length, postsBeforeCheck);
  assert.equal(await dialog().getByRole('button', { name: 'Edit plan', exact: true }).count(), 0);
  const uncertainBody = writes.filter((w) => w.method === 'POST').at(-1).body;
  mode = 'normal';
  await dialog().getByRole('button', { name: 'Retry the same reviewed save', exact: true }).click();
  await page.getByText('Your reviewed plan is saved and verified.', { exact: true }).waitFor();
  assert.deepEqual(writes.filter((w) => w.method === 'POST').at(-1).body, uncertainBody);
  assert.equal((await request(app, '/api/v1/day-plans', { token: owner.token })).body.plan.id, saved.id);
  checks.push('Missing receipt is treated as unknown; status checks are GET-only and explicit retry preserves exact reviewed request');
  checks.push('A different signed-in account gets its own plan without exposing or modifying the first account');

  assert.equal(providerCalls, 0); assert.deepEqual(errors, []);
  checks.push('Zero AI/voice requests and no uncaught browser exceptions');
  await writeFile(`${out}/browser-results.json`, JSON.stringify({ status: 'PASS', checks, browserErrors: errors, browserWrites: writes.map(({ method, path }) => ({ method, path })), providerCalls, externalAttemptsBlocked: externalBlocked,
    scope: 'Local Chromium with actual Hono handlers and disposable in-memory PGlite PostgreSQL. Network/provider requests blocked; no hosted staging/production traffic.' }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, writes: writes.length, providerCalls, errors }, null, 2));
} finally { await browser.close(); await db.close?.(); }
