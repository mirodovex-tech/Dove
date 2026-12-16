import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
process.env.NODE_ENV = 'test';
const { createTestApp, registerTestUser, createTestHabit } = await import('../../backend/tests/helpers.ts');
const { app, db } = await createTestApp();
const owner = await registerTestUser(app, { email: 'guided-plan@example.invalid', name: 'Alex', timezone: 'Africa/Lusaka' });
await createTestHabit(app, owner.token, { name: 'Read a few pages' });
const out = '/home/user/dove-production-release/docs/product/code-first-release/conversation';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
const errors = [], checks = [], writes = [];
let apiRequests = 0;
let providers = 0, failToday = false, failPlanRead = false;
page.on('pageerror', (error) => errors.push(error.message));
await page.addInitScript((token) => {
  localStorage.setItem('dove.token', token); localStorage.setItem('dove.questions.v1', '1');
  localStorage.setItem('dove.welcome.v2', '1'); localStorage.setItem('dove.idle-thoughts', 'off');
  // No OS/device speech or microphone in this offline browser fixture.
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, getVoices() { return []; }, speak() {}, addEventListener() {}, removeEventListener() {} } });
}, owner.token);
await page.route('**/*', async (route) => {
  const req = route.request(), url = new URL(req.url());
  if (url.origin !== (process.env.DOVE_PLANNER_ORIGIN || 'http://127.0.0.1:5174')) return route.abort();
  if (!url.pathname.startsWith('/api/')) return route.continue();
  apiRequests++;
  if (/\/ai\/|\/voice\//.test(url.pathname)) { providers++; return route.abort(); }
  if (req.method() !== 'GET') {
    assert.equal(url.pathname, '/api/v1/day-plans'); assert.equal(req.method(), 'POST');
    writes.push(req.postDataJSON());
  }
  if ((failToday && url.pathname === '/api/v1/today') || (failPlanRead && url.pathname === '/api/v1/day-plans' && req.method() === 'GET'))
    return route.fulfill({ status: 503, json: { error: { message: 'Synthetic read unavailable' } } });
  const response = await app.request('http://dove.test' + url.pathname + url.search, { method: req.method(), headers: req.headers(), ...(req.postData() ? { body: req.postData() } : {}) });
  return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') ?? 'application/json', body: await response.text() });
});
async function typeMode() {
  await page.getByRole('button', { name: 'Open main menu', exact: true }).click();
  await page.getByRole('tab', { name: 'Talk', exact: true }).click();
  await page.getByRole('button', { name: 'Type instead', exact: true }).click();
}
async function send(text) {
  await page.locator('textarea').fill(text);
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
}
async function said(text) { await page.locator('.dove-message.assistant').last().filter({ hasText: text }).waitFor(); }
async function fit(name, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => { const list = document.querySelector('.dove-message-list'); if (list) { list.style.scrollBehavior = 'auto'; list.scrollTop = list.scrollHeight; } });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true });
}
try {
  await page.goto((process.env.DOVE_PLANNER_ORIGIN || 'http://127.0.0.1:5174') + '/talk'); await typeMode();
  const beforeOffline = apiRequests;
  await page.context().setOffline(true);
  await send('hello'); await said('I’m here with you');
  await send('hi'); await said('I’m here with you');
  await send('thanks'); await said('You’re welcome');
  await send('how do I plan my day?'); await said('Reading and saving your real plan needs a connection');
  assert.equal(apiRequests, beforeOffline); assert.equal(providers, 0); assert.equal(writes.length, 0);
  await fit('offline-help', 390);
  checks.push('Hi, hello, thanks and planning instructions work with browser network offline and zero HTTP requests');
  await page.context().setOffline(false);
  failToday = true;
  await send('Dove, help me plan my day');
  await page.getByRole('alert').filter({ hasText: 'Synthetic read unavailable' }).waitFor();
  assert.equal(providers, 0); assert.equal(writes.length, 0);
  checks.push('Failed context read never falls through to legacy chat or saves');
  failToday = false; failPlanRead = true;
  await send('Dove, help me plan my day');
  await page.getByRole('alert').filter({ hasText: 'Synthetic read unavailable' }).waitFor();
  assert.equal(providers, 0); assert.equal(writes.length, 0);
  checks.push('Unavailable focus-plan read blocks guided start without AI fallback');
  failPlanRead = false;
  await send('Dove, help me plan my day'); await said('1 unfinished habit');
  assert.equal(writes.length, 0);
  await send('cancel'); await said('Planning draft closed');
  assert.equal(await page.getByLabel('Guided daily planning', { exact: true }).count(), 0);
  await send('Dove, help me plan my day'); await said('1 unfinished habit');
  checks.push('Cancel exits the guided lane with no mutation and can start fresh');
  await send('yes'); await said('clear budget');
  await send('half an hour'); await said('Name one to three');
  await send('Read a few pages'); await said('already appears in Today');
  await send('1. Finish application\n2. Prepare notes'); await said('6 minutes unallocated');
  assert.equal(writes.length, 0); assert.equal(providers, 0);
  checks.push('Conversation asks explicit budget/new steps, refuses ambiguous budget and duplicate existing habit');
  await fit('guided-conversation', 390); await fit('guided-conversation', 1280);
  await send('yes'); await said('does not save'); assert.equal(writes.length, 0);
  checks.push('A conversational yes cannot save or invoke tools');
  failPlanRead = true;
  await page.evaluate(() => { document.querySelector('.dove-message-list').style.scrollBehavior = 'auto'; });
  await page.getByRole('button', { name: 'Edit proposed plan', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('alert').filter({ hasText: 'Synthetic read unavailable' }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0); assert.equal(writes.length, 0);
  failPlanRead = false;
  await page.getByRole('button', { name: 'Edit proposed plan', exact: true }).click();
  const dialog = page.getByRole('dialog'); await dialog.waitFor();
  assert.equal(await dialog.getByLabel('What is the next small step?').nth(0).inputValue(), 'Finish application');
  assert.equal(await dialog.getByLabel('Minutes', { exact: true }).nth(0).inputValue(), '12');
  assert.equal(await dialog.getByLabel('How should this be saved?').nth(1).inputValue(), 'task');
  assert.equal(writes.length, 0);
  checks.push('Fresh read gate retries GET only; exact unsaved proposal opens shared editable editor');
  await dialog.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await dialog.getByRole('button', { name: 'Discard draft', exact: true }).click();
  assert.equal(writes.length, 0);
  await page.getByRole('button', { name: 'Edit proposed plan', exact: true }).click();
  await dialog.waitFor();
  assert.equal(await dialog.getByLabel('What is the next small step?').nth(0).inputValue(), 'Finish application');
  checks.push('Editor discard writes nothing; original conversation proposal can reopen for review');
  await dialog.getByLabel('What is the next small step?').nth(0).fill('Finish application documents');
  await dialog.getByRole('button', { name: 'Review plan', exact: true }).click();
  assert.equal(writes.length, 0); await fit('conversation-review', 390); await fit('conversation-review', 1280);
  checks.push('Edited proposal is reviewed without writes and fits mobile/desktop');
  await dialog.getByRole('button', { name: 'Confirm & save plan', exact: true }).click();
  await page.waitForURL('**/today');
  await page.getByRole('region', { name: 'Your focus plan.' }).getByRole('button', { name: /Finish application documents/ }).waitFor();
  assert.equal(writes.length, 1); assert.equal(writes[0].confirmed, true);
  assert.equal(writes[0].plan.items.length, 2); assert.ok(writes[0].plan.items.every((item) => item.kind === 'task'));
  checks.push('Only explicit modal confirmation posts once; owned saved plan is visible in Today');
  await page.goto((process.env.DOVE_PLANNER_ORIGIN || 'http://127.0.0.1:5174') + '/talk'); await typeMode();
  await send('Dove, help me plan my day'); await said('already have a saved focus plan');
  assert.equal(await page.getByRole('button', { name: 'Edit proposed plan', exact: true }).count(), 0);
  assert.equal(writes.length, 1); assert.equal(providers, 0);
  checks.push('Existing saved daily plan is not overwritten, duplicated or handed to AI tools');
  assert.deepEqual(errors, []);
  await writeFile(`${out}/browser-results.json`, JSON.stringify({ status: 'PASS', checks, writes: writes.length, providerCalls: providers, errors }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, writes: writes.length, providerCalls: providers, errors }));
} catch (error) { await page.screenshot({ path: `${out}/debug-failure.png`, fullPage: true }); console.error(await page.locator('body').innerText()); throw error; } finally { await browser.close(); await db.close?.(); }
