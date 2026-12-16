import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
process.env.NODE_ENV = 'test';
const { createTestApp, registerTestUser, createTestHabit, request } = await import('../../backend/tests/helpers.ts');
const { app, db } = await createTestApp();
const { checkins } = await import('../../backend/src/db/schema.ts');
const { and, eq } = await import('../../backend/node_modules/drizzle-orm/index.js');
const session = await registerTestUser(app, { email: 'today-progress@example.invalid', name: 'Alex' });
await createTestHabit(app, session.token, { name: 'Read a few pages', description: 'One small step.' });
await createTestHabit(app, session.token, { name: 'A little movement' });
const initial = (await request(app, '/api/v1/today', { token: session.token })).body;
const habit = initial.habits.find((h) => h.name === 'Read a few pages');
const checkinPath = `/api/v1/habits/${habit.id}/checkins/${initial.date}`;
const out = process.env.TODAY_EVIDENCE_DIR ?? '/home/user/dove-production-release/docs/product/code-first-release/today';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 980 }, reducedMotion: 'reduce' });
const errors = [], checks = [], writes = [];
let providerCalls = 0, externalAttempts = 0, mode = 'normal', failRead = false, release;
let reachedHeld;
const held = new Promise((resolve) => { reachedHeld = resolve; });
page.on('pageerror', (error) => errors.push(error.message));
await page.addInitScript((token) => {
  localStorage.setItem('dove.token', token);
  localStorage.setItem('dove.questions.v1', '1');
  localStorage.setItem('dove.welcome.v2', '1');
  localStorage.setItem('dove.idle-thoughts', 'off');
}, session.token);
await page.route('**/*', async (route) => {
  const req = route.request(), url = new URL(req.url());
  if (url.origin !== (process.env.DOVE_PLANNER_ORIGIN || 'http://127.0.0.1:5174')) { externalAttempts++; return route.abort(); }
  if (!url.pathname.startsWith('/api/')) return route.continue();
  if (/\/ai\/|\/voice\//.test(url.pathname)) { providerCalls++; return route.abort(); }
  if (req.method() !== 'GET') {
    assert.equal(url.pathname, checkinPath, 'Only the named synthetic check-in may be changed by the browser');
    writes.push({ method: req.method(), path: url.pathname });
  }
  if (url.pathname === '/api/v1/today' && failRead)
    return route.fulfill({ status: 503, json: { error: { message: 'Synthetic read unavailable.' } } });
  if (req.method() === 'PUT' && mode === 'reject')
    return route.fulfill({ status: 503, json: { error: { message: 'Synthetic write unavailable.' } } });
  if (req.method() === 'PUT' && mode === 'hold') {
    reachedHeld();
    await new Promise((resolve) => { release = resolve; });
  }
  const response = await app.request('http://dove.test' + url.pathname + url.search, {
    method: req.method(), headers: req.headers(), ...(req.postData() ? { body: req.postData() } : {}),
  });
  if (req.method() === 'PUT' && (mode === 'lost' || mode === 'unknown')) {
    if (mode === 'unknown') failRead = true;
    return route.abort('failed');
  }
  return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') ?? 'application/json', body: await response.text() });
});
const row = () => page.getByRole('button', { name: /Read a few pages/ });
const assertRow = async (complete, enabled = true) => {
  await row().waitFor();
  await page.waitForFunction(({ complete, enabled }) => {
    const button = [...document.querySelectorAll('button.home-habit-row')].find((b) => b.textContent.includes('Read a few pages'));
    return button && button.getAttribute('aria-pressed') === String(complete) && button.disabled !== enabled;
  }, { complete, enabled });
};
try {
  await page.goto((process.env.DOVE_PLANNER_ORIGIN || 'http://127.0.0.1:5174') + '/today');
  await assertRow(false); checks.push('Initial Today matches isolated PostgreSQL state');
  mode = 'hold';
  await row().click(); await held;
  assert.equal(await row().getAttribute('aria-pressed'), 'false');
  assert.equal(await row().getAttribute('aria-busy'), 'true');
  assert.equal(await row().isDisabled(), true);
  await row().evaluate((button) => { button.click(); button.click(); });
  assert.equal(writes.length, 1);
  release(); mode = 'normal'; await assertRow(true);
  assert.equal((await request(app, '/api/v1/today', { token: session.token })).body.summary.completed, 1);
  checks.push('Pending is visible without optimistic completion; duplicate clicks emit only one PUT; server read confirms completion');

  await row().click(); await assertRow(false);
  assert.equal(writes.at(-1).method, 'DELETE');
  assert.equal((await request(app, '/api/v1/today', { token: session.token })).body.summary.completed, 0);
  checks.push('Undo persists with DELETE and refreshed actual totals');

  mode = 'lost'; await row().click(); await assertRow(true);
  assert.equal(writes.filter((w) => w.method === 'PUT').length, 2);
  assert.ok((await page.getByRole('status').allTextContents()).some((text) => text.includes('Today confirms')));
  checks.push('Lost write response after real commit reconciles by GET; no automatic write retry');

  mode = 'normal'; await row().click(); await assertRow(false);
  mode = 'unknown'; await row().click();
  await page.getByRole('alert').filter({ hasText: 'Could not verify the save' }).waitFor();
  assert.equal(await row().isDisabled(), true);
  assert.equal(await row().getAttribute('aria-pressed'), 'false');
  const beforeRefresh = writes.length;
  assert.equal((await request(app, '/api/v1/today', { token: session.token })).body.summary.completed, 1);
  mode = 'normal'; failRead = false;
  await page.getByRole('button', { name: 'Refresh status' }).click(); await assertRow(true);
  assert.equal(writes.length, beforeRefresh);
  checks.push('Uncertain save locks controls and labels last loaded view; Refresh status reads committed state without resending');

  await row().click(); await assertRow(false);
  mode = 'reject'; await row().click();
  await page.getByRole('alert').filter({ hasText: 'save was not confirmed' }).waitFor();
  await assertRow(false);
  checks.push('Rejected PUT never celebrates or increments completion');

  mode = 'normal';
  await request(app, checkinPath, { method: 'PUT', token: session.token, body: { status: 'completed' } });
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await assertRow(true);
  checks.push('Returning focus refreshes changes made outside this Today view');

  await request(app, checkinPath, { method: 'PUT', token: session.token, body: { status: 'partial', progressValue: 1 } });
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await assertRow(false);
  await row().getByText('Partly done · keep going at your pace').waitFor();
  await page.getByRole('button', { name: 'Still to do', exact: true }).click();
  assert.equal(await row().count(), 1);
  checks.push('Partial completion stays in Still to do instead of becoming a false completed task');

  // Fixture-only status setup in the isolated test DB; not a production freeze or reward mutation.
  await db.update(checkins).set({ status: 'frozen' }).where(and(eq(checkins.habitId, habit.id), eq(checkins.date, initial.date)));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(() => ![...document.querySelectorAll('button.home-habit-row')].some((b) => b.textContent.includes('Read a few pages')));
  await page.getByRole('button', { name: 'All', exact: true }).click(); await assertRow(false);
  await row().getByText('Streak protected · not completed').waitFor();
  assert.equal((await request(app, '/api/v1/today', { token: session.token })).body.summary.completed, 0);
  checks.push('Frozen streak retains correct backend totals and is not shown as completed or still pending');

  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 980 });
    // Viewport/media-query layout and webfont metrics must settle before measuring.
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 8).map((el) => ({ tag: el.tagName, className: String(el.className), right: el.getBoundingClientRect().right, text: el.textContent?.slice(0, 80) })));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, JSON.stringify({ width, overflow }));
    await page.screenshot({ path: `${out}/today-${width}.png`, fullPage: true });
  }
  checks.push('390px and 1280px views have no horizontal overflow');
  assert.deepEqual(errors, []); assert.equal(providerCalls, 0);
  checks.push('No uncaught browser exceptions or AI/voice requests');
  await writeFile(`${out}/browser-results.json`, JSON.stringify({ status: 'PASS', checks, browserWrites: writes, providerCalls, externalAttemptsBlocked: externalAttempts, browserErrors: errors,
    scope: 'Local Chromium + intercepted requests to real Hono handlers and isolated in-memory PGlite PostgreSQL. No hosted staging or production traffic; no real provider calls.' }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, browserWrites: writes.length, providerCalls, browserErrors: errors }, null, 2));
} finally {
  await browser.close(); await db.close?.();
}
