import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 1250, height: 950 } });
  const errors = [],
    requests = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) requests.push(r.url());
  });
  await page.goto('file:///home/user/dove-story.html');
  await page.getByRole('heading', { name: /The Unsent Message/ }).waitFor();
  const checked = [];
  for (let i = 0; i < 12; i++) {
    await page.getByTestId(`chapter-${i}`).click();
    if (!(await page.getByTestId('story-prose').textContent()).trim())
      throw new Error(`Empty chapter ${i}`);
    checked.push(i);
  }
  await page.getByLabel('Creator view · spoilers').uncheck();
  await page.getByTestId('story-locked').waitFor();
  await page.getByRole('slider', { name: 'Simulated community signals' }).fill('5000');
  await page.getByTestId('story-locked').waitFor();
  await page.getByRole('slider', { name: 'Simulated earned tokens' }).fill('299');
  await page.getByTestId('story-locked').waitFor();
  await page.getByRole('slider', { name: 'Simulated earned tokens' }).fill('300');
  await page.getByTestId('story-prose').waitFor();
  if (!(await page.getByTestId('story-progress').textContent()).includes('12/12'))
    throw new Error('Ending not unlocked at threshold');
  await page.getByTestId('chapter-11').click();
  if ((await page.getByText('Available in this simulation', { exact: true }).count()) !== 4)
    throw new Error('Community floor mismatch');
  await page.getByRole('slider', { name: 'Simulated earned tokens' }).fill('0');
  await page.getByTestId('chapter-0').click();
  await page.getByTestId('story-prose').waitFor();
  await page.getByLabel('Creator view · spoilers').check();
  await page.getByTestId('chapter-5').click();
  await page.screenshot({ path: '/home/user/dove-check/story-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 374, height: 850 });
  const mobile = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  if (mobile.scroll > mobile.width) throw new Error('Mobile overflow');
  await page.screenshot({ path: '/home/user/dove-check/story-mobile.png', fullPage: true });
  const report = {
    chaptersChecked: checked,
    errors,
    requests,
    mobile,
    checks: [
      '12 creator chapters',
      'player locked view',
      'community cannot unlock main ending',
      '299/300 boundary',
      'free main ending',
      'community spoiler floor',
      'free prologue',
    ],
    scope: 'Static creator preview only; no live wallet, community metric or purchase was called.',
  };
  await fs.writeFile(
    '/home/user/dove-check/story-browser-report.json',
    JSON.stringify(report, null, 2),
  );
  if (errors.length || requests.length) throw new Error(JSON.stringify({ errors, requests }));
  console.log(report);
} finally {
  await browser.close();
}
