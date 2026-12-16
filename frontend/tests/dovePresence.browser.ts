import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
const errors: string[] = [];
let audioRequests = 0;
page.on('pageerror', (e) => errors.push(e.message));
await page.clock.install();
await page.addInitScript('window.__name = (target) => target;');
await page.addInitScript(() => {
  localStorage.setItem('dove.token', 'isolated-test');
  localStorage.setItem('dove.questions.v1', '1');
  const w = window as any;
  w.SpeechSynthesisUtterance = class {};
  Object.defineProperty(w, 'speechSynthesis', {
    configurable: true,
    value: {
      getVoices: () => [],
      cancel: () => {},
      speak: (u: any) =>
        queueMicrotask(() => {
          u.onstart?.();
          u.onend?.();
        }),
    },
  });
  w.SpeechRecognition = class {
    lang = '';
    continuous = false;
    interimResults = false;
    onstart: any;
    onend: any;
    onerror: any;
    onresult: any;
    start() {
      queueMicrotask(() => this.onstart?.());
    }
    stop() {
      this.onend?.();
    }
    abort() {}
  };
});
await page.route('**/api/v1/**', (route) => {
  const path = new URL(route.request().url()).pathname;
  if (path.includes('/voice/')) audioRequests++;
  if (path.endsWith('/auth/me'))
    return route.fulfill({ json: { user: { name: 'Test', email: 'test@example.com' } } });
  if (path.endsWith('/today'))
    return route.fulfill({
      json: {
        date: '2026-12-03',
        timezone: 'Africa/Lusaka',
        habits: [],
        summary: { total: 0, completed: 0, remaining: 0 },
      },
    });
  return route.fulfill({ json: {} });
});
await page.goto('http://127.0.0.1:5173/today');
await page.getByTestId('floating-dove').waitFor();
const presentation = await page.getByTestId('floating-dove').evaluate((e) => {
  const outer = getComputedStyle(e),
    face = e.querySelector('[data-expression]')!;
  const all = [face, ...face.querySelectorAll('div')].map(
    (n) => getComputedStyle(n).backgroundColor,
  );
  return {
    background: outer.backgroundColor,
    border: outer.borderTopWidth,
    shadow: outer.boxShadow,
    faceBackgrounds: all,
  };
});
assert.equal(presentation.background, 'rgba(0, 0, 0, 0)');
assert.equal(presentation.border, '0px');
assert.equal(presentation.shadow, 'none');
assert.ok(
  presentation.faceBackgrounds.every((c) => c === 'rgba(0, 0, 0, 0)'),
  'No yellow plate anywhere inside the face',
);
await page.clock.fastForward(61000);
await page.getByTestId('dove-idle-thought').waitFor();
const thought = await page.getByTestId('dove-idle-thought').innerText();
const box = await page.getByTestId('dove-idle-thought').boundingBox();
assert.ok(box && box.x >= 0 && box.x + box.width <= 390 && box.y >= 0);
assert.equal(audioRequests, 0, 'Quiet thoughts do not synthesize audio or request transcription');
await mkdir('/home/user/.cache/dove-live-smoke', { recursive: true });
await page.screenshot({ path: '/home/user/.cache/dove-live-smoke/passing-thought.png' });
await page.clock.fastForward(7100);
assert.equal(await page.getByTestId('dove-idle-thought').count(), 0, 'Thought expires');
await page.clock.fastForward(90000);
assert.equal(await page.getByTestId('dove-idle-thought').count(), 0, 'No rapid repeat');
await page.getByRole('button', { name: 'Open Dove', exact: true }).click();
await page.getByTestId('dove-fullscreen').waitFor();
assert.equal(
  await page.getByTestId('dove-idle-thought').count(),
  0,
  'No idle interruption in conversation',
);
const voiceBackground = await page
  .getByTestId('fullscreen-dove-face')
  .locator('[data-expression]')
  .evaluate((e) => getComputedStyle(e).backgroundColor);
assert.equal(voiceBackground, 'rgba(0, 0, 0, 0)');
await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
assert.equal(
  await page.locator('button:visible').count(),
  1,
  'Only the floating menu icon appears over the face',
);
await page.getByRole('button', { name: 'Open Dove menu', exact: true }).click();
const mic = page.getByRole('button', { name: 'Speak to Dove', exact: true });
assert.equal(await mic.getAttribute('aria-pressed'), 'true');
await page.getByRole('button', { name: 'Done speaking', exact: true }).click();
await page.getByText(/I did not catch that/).waitFor();
assert.equal(
  await page.getByTestId('dove-fullscreen').count(),
  1,
  'An empty utterance does not dismiss the face',
);
await page.getByRole('tab', { name: 'Settings', exact: true }).click();
const preference = page.getByRole('switch', { name: /Passing thoughts/ });
assert.equal(await preference.getAttribute('aria-checked'), 'true');
await preference.click();
assert.equal(await preference.getAttribute('aria-checked'), 'false');
await page.getByRole('button', { name: 'Close Dove', exact: true }).click();
await page.clock.fastForward(240000);
assert.equal(
  await page.getByTestId('dove-idle-thought').count(),
  0,
  'Off switch prevents thoughts',
);
assert.equal(await page.evaluate(() => localStorage.getItem('dove.idle-thoughts')), 'off');
assert.deepEqual(errors, []);
const report = {
  presentation,
  thought,
  voiceBackground,
  errors,
  quiet: true,
  preferencePersists: true,
  controlsRemainAvailable: true,
  mockedRecognition: true,
};
await writeFile(
  '/home/user/.cache/dove-fullscreen-release/presence-browser-report.json',
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report, null, 2));
await browser.close();
