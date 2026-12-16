// UI exercises the real Hono API and migrated PGlite, not canned memory responses.
// Only the AI provider is a test stand-in; nothing is sent to a live service.
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import type { AiClient } from '../../backend/src/integrations/ai/types.js';
process.env.NODE_ENV = 'test';
const { createTestApp, registerTestUser, request } = await import('../../backend/tests/helpers.js');
const ai = {
  model: 'ui-test-only',
  chat: async () => ({
    message: {
      role: 'assistant',
      content: JSON.stringify({
        bubble_mood: 'focused',
        delivery: { mode: 'focused', expression: 'curious', laugh: 'none', phrase_expressions: [] },
        cards: [
          {
            type: 'dove_message',
            title: 'Test answer',
            body: 'A test answer from the isolated provider stand-in.',
            items: null,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['Keep going', 'Another idea'],
      }),
      toolCalls: [],
    },
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
  }),
} as unknown as AiClient;
const { app, db } = await createTestApp({ ai });
const session = await registerTestUser(app, { email: 'ui-memory@example.com' });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.route('**/api/v1/**', async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const response = await app.request(`http://dove.test${url.pathname}${url.search}`, {
    method: req.method(),
    headers: req.headers(),
    ...(req.method() !== 'GET' ? { body: req.postData() } : {}),
  });
  const text = await response.text();
  await route.fulfill({
    status: response.status,
    contentType: response.headers.get('content-type') ?? 'application/json',
    body: text,
  });
});
await page.addInitScript('window.__name = (target) => target;');
await page.addInitScript(() => {
  const w = window as any;
  w.SpeechSynthesisUtterance = class {};
  Object.defineProperty(w, 'speechSynthesis', {
    configurable: true,
    value: { getVoices: () => [], cancel: () => {}, speak: () => {} },
  });
});
await page.addInitScript((token) => {
  localStorage.setItem('dove.token', token);
  localStorage.setItem('dove.questions.v1', '1');
  localStorage.setItem('dove.welcome.v2', '1');
}, session.token);
await page.goto('http://127.0.0.1:5173/settings');
await page.getByText('Memory off', { exact: true }).waitFor();
await page.getByRole('button', { name: 'Enable long-term memory' }).click();
await page.getByLabel('Save a useful preference').fill('Short answers first, please.');
await page.getByRole('button', { name: 'Save preference', exact: true }).click();
await page.getByText('Short answers first, please.', { exact: true }).waitFor();
await page.reload();
await page.getByText('Short answers first, please.', { exact: true }).waitFor();
await page.getByRole('button', { name: 'Edit', exact: true }).click();
await page.getByLabel('Edit preference', { exact: true }).fill('Use examples, then details.');
await page.getByRole('button', { name: 'Save changes', exact: true }).click();
await page.getByText('Use examples, then details.', { exact: true }).waitFor();
await page.getByRole('button', { name: 'Forget', exact: true }).click();
await page.getByText('Nothing saved.', { exact: false }).waitFor();
await page.getByLabel('Save a useful preference').fill('This must be forgotten.');
await page.getByRole('button', { name: 'Save preference', exact: true }).click();
await page.getByText('This must be forgotten.', { exact: true }).waitFor();
await page.getByRole('button', { name: 'Turn off & forget' }).click();
await page.getByRole('button', { name: 'Cancel', exact: true }).click();
await page.getByText('Memory on', { exact: true }).waitFor();
await page.getByRole('button', { name: 'Turn off & forget' }).click();
await page.getByRole('button', { name: 'Confirm turn off' }).click();
await page.getByText('Memory off', { exact: true }).waitFor();
const after = await request(app, '/api/v1/memory', { token: session.token });
if (after.body.enabled || after.body.memories.length) throw new Error('Consent revocation failed');
await page.getByRole('link', { name: 'Talk', exact: true }).click();
await page.getByRole('button', { name: 'Open Dove menu', exact: true }).click();
await page.getByRole('button', { name: 'Type instead', exact: true }).click();
await page
  .getByRole('textbox', { name: 'Message Dove' })
  .fill('Explain a fascinating fact about space.');
await page.getByRole('button', { name: 'Send message', exact: true }).click();
await page
  .getByText('A test answer from the isolated provider stand-in.', { exact: true })
  .waitFor({ timeout: 8000 })
  .catch(async (e) => {
    console.log((await page.locator('body').innerText()).slice(-5000));
    throw e;
  });
await page.getByRole('button', { name: 'Open Dove menu', exact: true }).click();
await page.getByRole('tab', { name: 'Settings', exact: true }).click();
await page.getByRole('button', { name: 'Clear this conversation' }).click();
await page.getByRole('button', { name: 'Close Dove menu', exact: true }).click();
await page.getByText('An idea, a problem,', { exact: false }).waitFor();
await page.setViewportSize({ width: 374, height: 850 });
const mobile = await page.evaluate(() => ({
  width: innerWidth,
  scroll: document.documentElement.scrollWidth,
}));
if (mobile.scroll > mobile.width) throw new Error('Talk page overflow');
await browser.close();
await db.close();
if (errors.length) throw new Error(errors.join('\n'));
const report = {
  realApi: true,
  migratedDatabase: true,
  ai: 'isolated test stand-in',
  errors,
  mobile,
  checks: [
    'default off',
    'opt in',
    'save',
    'reload persists',
    'edit',
    'forget one',
    'cancel disable',
    'disable deletes',
    'real chat route + plan',
    'clear conversation',
  ],
};
await writeFile(
  '/home/user/.cache/dove-fullscreen-release/memory-browser-report.json',
  JSON.stringify(report, null, 2),
);
console.log(report);
