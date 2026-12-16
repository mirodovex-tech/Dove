import { chromium } from 'playwright';
import { writeFile, mkdir } from 'node:fs/promises';
import { createSilentWav, TIMING_FIXTURE } from '../src/lib/doveSpeechFixture.ts';
const artifacts = process.env.DOVE_TEST_ARTIFACT_DIR || '/tmp/dove-speech-tests';
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 1050 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('dove.welcome.v2', '1'));
await page.goto(`${process.env.DOVE_TEST_URL || 'http://localhost:5173'}/speech`);
await page.getByRole('button', { name: 'Load silent timing test', exact: true }).click();
await page.getByRole('button', { name: 'Play / resume', exact: true }).waitFor();
await page.waitForFunction(
  () =>
    !document.querySelector('button')?.disabled && document.querySelector('audio').duration === 7,
);
await page.screenshot({ path: `${artifacts}/speech-workshop.png`, fullPage: true });
const state = () =>
  page.evaluate(() => ({
    time: document.querySelector('audio').currentTime,
    paused: document.querySelector('audio').paused,
    status: document.querySelector('[data-testid="playback-status"]').textContent,
    expression: document.querySelector('[data-testid="speech-face"] [data-expression]').dataset
      .expression,
    open: Number(
      document.querySelector('[data-testid="speech-face"] [data-mouth-open]').dataset.mouthOpen,
    ),
  }));
await page.getByRole('button', { name: 'Play / resume', exact: true }).click();
const run = await page.evaluate(async () => {
  const audio = document.querySelector('audio'),
    face = document.querySelector('[data-testid="speech-face"] [data-expression]');
  const gaps = { comma: [], fullstop: [] };
  const gapFills = [];
  let maxOpen = 0;
  const shapes = new Set(),
    expressions = new Set(),
    paths = new Set();
  const start = performance.now();
  while (performance.now() - start < 7300) {
    const t = audio.currentTime * 1000;
    const open = Number(face.dataset.mouthOpen);
    maxOpen = Math.max(maxOpen, open);
    if ((t > 1340 && t < 1580) || (t > 2550 && t < 2950))
      gapFills.push(
        Number(face.querySelector('svg > g > g:last-child > path').getAttribute('fill-opacity')),
      );
    if (t > 1340 && t < 1580) gaps.comma.push(open);
    if (t > 2550 && t < 2950) gaps.fullstop.push(open);
    shapes.add(face.dataset.viseme);
    expressions.add(face.dataset.expression);
    paths.add(face.querySelector('svg > g > g:last-child > path')?.getAttribute('d'));
    await new Promise((r) => setTimeout(r, 15));
  }
  return {
    gaps,
    gapFills,
    maxOpen,
    shapes: [...shapes],
    expressions: [...expressions],
    mouthPaths: paths.size,
    ended: audio.ended,
  };
});
if (
  !run.ended ||
  run.gaps.comma.length < 3 ||
  run.gaps.fullstop.length < 3 ||
  run.gaps.comma.some((x) => x !== 0) ||
  run.gaps.fullstop.some((x) => x !== 0) ||
  run.gapFills.some((x) => x !== 0)
)
  throw Error('Pause/end failure ' + JSON.stringify(run));
if (
  run.maxOpen < 0.8 ||
  run.mouthPaths < 10 ||
  !run.shapes.includes('MBP') ||
  run.expressions.join(',') !== 'concerned,encouraging,happy'
)
  throw Error('Speech motion/expression failure');
// Pause closes mouth and freezes audio time.
await page.getByRole('button', { name: 'Stop', exact: true }).click();
await page.getByRole('button', { name: 'Play / resume', exact: true }).click();
await page.waitForTimeout(1000);
await page.getByRole('button', { name: 'Pause', exact: true }).click();
const paused1 = await state();
await page.waitForTimeout(350);
const paused2 = await state();
if (paused1.open !== 0 || paused1.time !== paused2.time) throw Error('Pause did not freeze/close');
// Paused seek lands at the new expression, never advances the mouth.
await page.locator('#speech-position').fill('4200');
await page.waitForTimeout(120);
const seeked = await state();
if (Math.abs(seeked.time - 4.2) > 0.05 || seeked.expression !== 'encouraging' || seeked.open !== 0)
  throw Error('Seek failure ' + JSON.stringify(seeked));
await page.getByRole('button', { name: 'Play / resume', exact: true }).click();
await page.waitForTimeout(150);
// Synthetic waiting event exercises the same callback a real buffer underrun uses.
await page.evaluate(() => document.querySelector('audio').dispatchEvent(new Event('waiting')));
const buffering = await state();
if (buffering.open !== 0 || buffering.status !== 'buffering') throw Error('Buffering failure');
await page.evaluate(() => document.querySelector('audio').dispatchEvent(new Event('playing')));
await page.getByRole('button', { name: 'Interrupt → listen', exact: true }).click();
const interrupted1 = await state();
await page.waitForTimeout(250);
const interrupted2 = await state();
if (
  !interrupted1.paused ||
  interrupted1.open !== 0 ||
  interrupted1.expression !== 'neutral' ||
  interrupted1.time !== interrupted2.time
)
  throw Error('Interrupt failure');
// Playback rate changes use media time, no schedule rescaling.
await page.getByRole('button', { name: 'Stop', exact: true }).click();
await page.getByLabel('Playback speed', { exact: true }).selectOption('1.5');
await page.getByRole('button', { name: 'Play / resume', exact: true }).click();
await page.waitForTimeout(600);
const fast = await state();
if (fast.time < 0.65 || fast.time > 1.3) throw Error('Playback rate failure');
await page.getByRole('button', { name: 'Stop', exact: true }).click();
// An invalid replacement removes the old timeline and stops audio.
await page.getByLabel('Aligned timing JSON', { exact: true }).fill('{"version":2}');
await page.getByRole('button', { name: 'Validate & apply timings', exact: true }).click();
await page.waitForFunction(
  () => document.querySelector('[data-testid="playback-status"]').textContent === 'idle',
);
const invalid = await state();
if (!invalid.paused || invalid.open !== 0) throw Error('Invalid replacement failed');
if (!(await page.getByRole('alert').count())) throw Error('No validation error');
// Local audio never inherits alignment from the previous utterance.
const wav = Buffer.from(await createSilentWav(3000).arrayBuffer());
await page
  .locator('#speech-file')
  .setInputFiles({ name: 'local-recording.wav', mimeType: 'audio/wav', buffer: wav });
await page.waitForFunction(() => document.querySelector('audio').duration === 3);
if (!(await page.getByRole('button', { name: 'Play / resume', exact: true }).isDisabled()))
  throw Error('Old timeline leaked into replacement audio');
await page.getByLabel('Aligned timing JSON', { exact: true }).fill(JSON.stringify(TIMING_FIXTURE));
await page.getByRole('button', { name: 'Validate & apply timings', exact: true }).click();
if (!(await page.getByRole('alert').filter({ hasText: 'differ' }).count()))
  throw Error('Missing duration mismatch warning');
// Unknown expression IDs degrade safely, never access prototype properties.
const unknown = structuredClone(TIMING_FIXTURE);
unknown.expressions[0].expression = '__proto__';
await page.getByLabel('Aligned timing JSON', { exact: true }).fill(JSON.stringify(unknown));
await page.getByRole('button', { name: 'Validate & apply timings', exact: true }).click();
await page.waitForFunction(
  () =>
    document.querySelector('[data-testid="speech-face"] [data-expression]').dataset.expression ===
    'neutral',
);
const fallback = await state();
if (fallback.expression !== 'neutral') throw Error('Unknown expression failed neutral fallback');
// Reduced-motion preference blocks lip animation even during media playback.
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.getByRole('button', { name: 'Play / resume', exact: true }).click();
await page.waitForTimeout(500);
const reduced = await state();
if (reduced.open !== 0 || reduced.paused) throw Error('Reduced-motion playback failed');
await page.getByRole('button', { name: 'Stop', exact: true }).click();
await page.setViewportSize({ width: 390, height: 844 });
const mobile = await page.evaluate(() => ({
  width: innerWidth,
  scroll: document.documentElement.scrollWidth,
}));
await page.screenshot({ path: `${artifacts}/speech-mobile.png`, fullPage: true });
const report = {
  errors,
  run,
  paused1,
  paused2,
  seeked,
  buffering,
  interrupted1,
  interrupted2,
  fast,
  invalid,
  fallback,
  reduced,
  mobile,
};
await writeFile(`${artifacts}/speech-report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (errors.length) throw Error('Browser errors: ' + errors.join('; '));
if (mobile.width !== mobile.scroll) throw Error('Mobile layout overflows');
await browser.close();
