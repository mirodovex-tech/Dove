import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const browser = await chromium.launch({
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1365, height: 1000 } });
const errors = [],
  requests = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (r) => {
  if (!r.url().startsWith('data:') && !r.url().startsWith('file:')) requests.push(r.url());
});
await page.goto('file:///home/user/dove-brain.html');
await page.getByRole('heading', { name: /A little swagger/ }).waitFor();
const tested = [];
for (const voice of ['M5', 'F5']) {
  await page.getByTestId(`voice-${voice}`).click();
  for (const scene of ['win', 'reset', 'amused', 'rest', 'focus', 'repair']) {
    await page.getByTestId(`scene-${scene}`).click();
    await page.getByTestId('rehearsal-play').click();
    await page.waitForFunction(() =>
      document.querySelector('[data-testid="rehearsal-status"]').textContent.startsWith('playing'),
    );
    await page.waitForTimeout(180);
    const before = await page.locator('audio').evaluate((a) => ({
      currentTime: a.currentTime,
      duration: a.duration,
      readyState: a.readyState,
      paused: a.paused,
    }));
    if (before.currentTime <= 0 || before.paused || before.readyState < 2)
      throw new Error(`Audio did not advance ${voice} ${scene}`);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const pausedAt = await page.locator('audio').evaluate((a) => a.currentTime);
    await page.waitForTimeout(160);
    if (Math.abs((await page.locator('audio').evaluate((a) => a.currentTime)) - pausedAt) > 0.03)
      throw new Error('Pause clock drift');
    await page.getByTestId('rehearsal-interrupt').click();
    await page.waitForFunction(() =>
      document
        .querySelector('[data-testid="rehearsal-status"]')
        .textContent.includes('interrupted'),
    );
    const stopped = await page.locator('audio').evaluate((a) => a.paused);
    if (!stopped) throw new Error('Interruption did not stop audio');
    tested.push({
      voice,
      scene,
      duration: before.duration,
      method: await page.getByTestId('alignment-method').textContent(),
    });
  }
}
await page.getByTestId('scene-win').click();
await page.getByTestId('rehearsal-play').click();
await page.waitForFunction(() =>
  document.querySelector('[data-testid="rehearsal-status"]').textContent.startsWith('playing'),
);
await page.getByTestId('voice-M5').click();
await page.waitForTimeout(180);
if (!(await page.locator('audio').evaluate((a) => a.paused)))
  throw new Error('Voice change left playback active');
await page.getByTestId('scene-repair').click();
await page.getByTestId('rehearsal-play').click();
await page.waitForFunction(
  () => document.querySelector('[data-testid="rehearsal-status"]').textContent.startsWith('ended'),
  null,
  { timeout: 15000 },
);
await page.setViewportSize({ width: 374, height: 850 });
const mobile = await page.evaluate(() => ({
  viewport: innerWidth,
  scroll: document.documentElement.scrollWidth,
}));
if (mobile.scroll > mobile.viewport) throw new Error('Mobile horizontal overflow');
await page.screenshot({ path: '/home/user/dove-check/brain-mobile.png', fullPage: true });
const report = {
  tested,
  errors,
  requests,
  mobile,
  notes: ['Playback/timing mechanics only. Human listening and visual review still required.'],
};
await fs.writeFile(
  '/home/user/dove-check/brain-browser-report.json',
  JSON.stringify(report, null, 2),
);
await browser.close();
if (errors.length || requests.length) throw new Error(JSON.stringify({ errors, requests }));
console.log(JSON.stringify(report, null, 2));
