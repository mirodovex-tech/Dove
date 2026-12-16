import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import data from '../src/data/doveMoments.json';
import { bindPlanToAlignedAudio } from '../src/lib/dovePerformance';
import { compileSpeechTimeline } from '../src/lib/doveSpeech';
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1390, height: 1000 } });
const errors: string[] = [],
  requests: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (r) => {
  if (!r.url().startsWith('data:') && !r.url().startsWith('file:')) requests.push(r.url());
});
const started = performance.now();
await page.goto('file:///home/user/dove-60-moments.html');
await page.getByRole('heading', { name: /60 moments/ }).waitFor();
const bootMs = performance.now() - started;
const results: unknown[] = [];
const allStartMs: number[] = [];
for (const voice of ['M5', 'F5'] as const) {
  await page.getByTestId(`moment-voice-${voice}`).click();
  for (const scene of data) {
    await page.getByTestId(`moment-${scene.id}`).click();
    await page.getByTestId('moment-play').click();
    await page.waitForFunction(() =>
      document.querySelector('[data-testid="moment-status"]')?.textContent?.startsWith('playing'),
    );
    const stats = await page.evaluate(async () => {
      const audio = document.querySelector(
        '[data-testid="moment-player"] audio',
      ) as HTMLAudioElement;
      const root = document.querySelector('[data-testid="moment-player"]') as HTMLElement;
      const face = document.querySelector(
        '[data-testid="moment-face"] [data-mouth-open]',
      ) as HTMLElement;
      const observed: { time: number; painted: number; open: number; shape: string | undefined }[] =
        [];
      const begin = performance.now();
      while (performance.now() - begin < 140) {
        await new Promise(requestAnimationFrame);
        const pupils = face.querySelectorAll('svg circle');
        if (pupils.length !== 2) throw new Error('Expected two rendered pupils');
        for (const pupil of pupils) {
          if (Number(pupil.getAttribute('cx')) !== 0)
            throw new Error('Dove looked sideways while talking');
          const eye = pupil.parentElement?.querySelector('ellipse');
          if (
            Number(eye?.getAttribute('ry')) > Number(pupil.getAttribute('r')) + 3 &&
            Number(pupil.getAttribute('cy')) !== 0
          )
            throw new Error('Dove looked up or down while talking');
        }
        observed.push({
          time: audio.currentTime * 1000,
          painted: Number(root.dataset.audioPositionMs),
          open: Number(face.dataset.mouthOpen),
          shape: face.dataset.viseme,
        });
      }
      return {
        observed,
        paused: audio.paused,
        duration: audio.duration,
        currentTime: audio.currentTime,
        start: document.querySelector('[data-testid="media-start"]')?.textContent,
      };
    });
    if (stats.paused || stats.currentTime <= 0)
      throw new Error(`Playback did not advance: ${scene.id} ${voice}`);
    const take = scene.variants[voice];
    if (Math.abs(stats.duration * 1000 - take.timeline.durationMs) > 85)
      throw new Error(`Duration mismatch: ${scene.id} ${voice}`);
    const compiled = compileSpeechTimeline(
      bindPlanToAlignedAudio(scene.plan, take.timeline, take.phrases, {
        expressionLeadMs: 70,
        transitionMs: 120,
      }),
    );
    for (const s of stats.observed) {
      const expected = compiled.sample(s.painted);
      if (Math.abs(expected.mouth.openness - s.open) > 0.001)
        throw new Error(`Face does not match its audio sample: ${scene.id} ${voice}`);
    }
    const lag = stats.observed.map((s) => Math.max(0, s.time - s.painted));
    const match = stats.start?.match(/([\d.]+) ms/);
    if (match) allStartMs.push(Number(match[1]));
    await page.getByTestId('moment-interrupt').click();
    await page.waitForFunction(() =>
      document.querySelector('[data-testid="moment-status"]')?.textContent?.includes('interrupted'),
    );
    const after = await page.evaluate(() => ({
      paused: (document.querySelector('[data-testid="moment-player"] audio') as HTMLAudioElement)
        .paused,
      open: Number(
        (document.querySelector('[data-testid="moment-face"] [data-mouth-open]') as HTMLElement)
          .dataset.mouthOpen,
      ),
    }));
    if (!after.paused || after.open !== 0)
      throw new Error(`Interrupt failed: ${scene.id} ${voice}`);
    results.push({
      scene: scene.id,
      voice,
      durationMs: Math.round(stats.duration * 1000),
      maxPaintAgeMs: Math.round(Math.max(...lag)),
      start: stats.start,
    });
  }
}
// Search and reaction filters are real, composable filters, not decorative controls.
await page.getByLabel('Territory', { exact: true }).selectOption('Care');
if ((await page.getByTestId('moment-count').textContent()) !== '6 of 60 moments')
  throw new Error('Category filter');
await page.getByRole('button', { name: 'Clear filters' }).click();
await page.getByLabel('Reaction', { exact: true }).selectOption('sleepy');
if ((await page.getByTestId('moment-count').textContent()) !== '1 of 60 moments')
  throw new Error('Reaction filter');
await page.getByRole('button', { name: 'Clear filters' }).click();
await page.getByRole('searchbox').fill('password');
if ((await page.getByTestId('moment-count').textContent()) !== '1 of 60 moments')
  throw new Error('Search filter');
await page.getByRole('button', { name: 'Clear filters' }).click();
await page.getByTestId('moment-win').click();
await page.getByText('Timing controls & feedback', { exact: true }).click();
await page.getByRole('slider', { name: 'Face offset', exact: true }).fill('80');
await page.getByTestId('moment-play').click();
await page.waitForTimeout(180);
const offset = await page
  .getByTestId('moment-player')
  .evaluate(
    (el) =>
      Number((el as HTMLElement).dataset.samplePositionMs) -
      Number((el as HTMLElement).dataset.audioPositionMs),
  );
if (Math.abs(offset - 80) > 0.01) throw new Error('Manual offset is not audio-relative');
await page.getByRole('button', { name: 'Pause', exact: true }).click();
const pausedAt = await page
  .locator('[data-testid="moment-player"] audio')
  .evaluate((a) => (a as HTMLAudioElement).currentTime);
await page.waitForTimeout(120);
if (
  Math.abs(
    (await page
      .locator('[data-testid="moment-player"] audio')
      .evaluate((a) => (a as HTMLAudioElement).currentTime)) - pausedAt,
  ) > 0.02
)
  throw new Error('Paused media clock drift');
await page.getByRole('button', { name: 'Reset offset' }).click();
await page.getByRole('button', { name: 'Flag shimmer', exact: true }).click();
await page.getByRole('button', { name: 'Flag timing', exact: true }).click();
await page.getByText('Your listening notes · 2', { exact: true }).click();
if (
  !(await page.getByRole('textbox', { name: 'Listening notes' }).inputValue()).includes('Shimmer')
)
  throw new Error('Review note missing');
// One natural end, source switch, and mutually exclusive comparison playback.
await page.getByTestId('moment-repair').click();
await page.getByTestId('moment-play').click();
await page.waitForFunction(
  () => document.querySelector('[data-testid="moment-status"]')?.textContent?.startsWith('ended'),
  null,
  { timeout: 15000 },
);
await page.getByText('Hear the texture change · same-source comparison', { exact: true }).click();
await page.locator('#voice-check audio').evaluate((a) => (a as HTMLAudioElement).play());
await page.getByTestId('moment-play').click();
await page.waitForTimeout(150);
if (!(await page.locator('#voice-check audio').evaluate((a) => (a as HTMLAudioElement).paused)))
  throw new Error('Two audio sources play together');
await page.getByTestId('moment-voice-M5').click();
await page.waitForTimeout(100);
if (
  !(await page
    .locator('[data-testid="moment-player"] audio')
    .evaluate((a) => (a as HTMLAudioElement).paused))
)
  throw new Error('Source switch did not stop audio');
await page.setViewportSize({ width: 374, height: 850 });
await page.screenshot({ path: '/home/user/dove-check/moments-mobile.png', fullPage: true });
const mobile = await page.evaluate(() => ({
  viewport: innerWidth,
  scroll: document.documentElement.scrollWidth,
}));
if (mobile.scroll > mobile.viewport) throw new Error('Mobile overflow');
await page.setViewportSize({ width: 1390, height: 1000 });
await page.screenshot({ path: '/home/user/dove-check/moments-desktop.png', fullPage: true });
const sorted = allStartMs.sort((a, b) => a - b);
const report = {
  takesTested: results.length,
  gaze: 'Both rendered pupils checked for direct gaze throughout each take sample; blink clipping allowed',
  bootMs: Math.round(bootMs),
  mediaStartMedianMs: sorted[Math.floor(sorted.length / 2)],
  mediaStartP95Ms: sorted[Math.floor(sorted.length * 0.95)],
  errors,
  requests,
  mobile,
  results,
  notes:
    'Headless local media-event and DOM-paint measurements, not speaker-to-ear latency or a human listening assessment.',
};
await writeFile(
  '/home/user/dove-check/moments-browser-report.json',
  JSON.stringify(report, null, 2),
);
await browser.close();
if (errors.length || requests.length) throw new Error(JSON.stringify({ errors, requests }));
console.log(
  JSON.stringify({ ...report, results: `${results.length} takes; see report file` }, null, 2),
);
