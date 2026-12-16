import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const origin = process.env.DOVE_REACTION_ORIGIN || 'http://127.0.0.1:5180';
const output = '/home/user/.cache/dove-reaction-preview';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const reports = [];
try {
  for (const [width, height, voice, reduced] of [
    [1440, 1100, 'M5', false],
    [390, 850, 'F5', false],
    [390, 480, 'M5', true],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    const page = await context.newPage();
    const errors = [],
      routes = [];
    let external = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) {
        external++;
        return route.abort();
      }
      if (url.pathname === '/__preview/reaction') routes.push(route.request().method());
      return route.continue();
    });
    await page.goto(origin + '/reactions');
    await page.getByRole('button', { name: 'Play with speech', exact: true }).waitFor();
    if (voice !== 'M5') await page.getByLabel('Preview voice', { exact: true }).selectOption(voice);
    if (reduced) await page.getByLabel('Reduced motion', { exact: true }).check();
    const studies = [
      ['Smart glasses', 'smart_glasses'],
      ['The connection', 'lightbulb'],
      ['On the case', 'detective'],
      ['An earned win', 'confetti'],
      ['Boss mode', 'boss'],
      ['Shared joke', 'knowing_wink'],
      ['Knowing eyebrow', 'raised_brow'],
      ['Challenge accepted', 'playful_challenge'],
    ];
    for (let index = 0; index < studies.length; index++) {
      const [name, reaction] = studies[index];
      console.log('Checking', width, voice, name);
      if (index)
        await page.getByRole('button', { name: new RegExp(`0${index + 1} ${name}`) }).click();
      const play = page.getByRole('button', { name: 'Play with speech', exact: true });
      await assert.doesNotReject(() => play.waitFor());
      await page
        .waitForFunction(
          () => {
            const b = [...document.querySelectorAll('button')].find(
              (b) => b.textContent === 'Play with speech',
            );
            return b && !b.disabled;
          },
          null,
          { timeout: 6000 },
        )
        .catch(async (e) => {
          console.log(await page.locator('body').innerText());
          throw e;
        });
      assert.equal(
        await page.getByTestId('reaction-face').getAttribute('data-reaction'),
        reaction,
        'Guarded model cue reaches face',
      );
      // Compare actual rendered transforms, not a duplicate assertion on helper math.
      const alignment = await page.evaluate(() => {
        const stage = document.querySelector('.reaction-stage');
        const overlay = stage.querySelector('[data-testid="accessory-anchor"]').getScreenCTM();
        const face = stage.querySelector('svg:not([data-testid])>g').getScreenCTM();
        return ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => Math.abs(overlay[k] - face[k]));
      });
      assert.ok(
        alignment.every((d) => d < 0.01),
        'Accessory and authored face share the exact transform',
      );
      if (width === 1440)
        await page.screenshot({ path: `${output}/study-${index + 1}-fitted.png`, fullPage: true });
      await play.click();
      if (reduced) {
        await page.waitForFunction(
          () => document.querySelector('.reaction-player audio')?.currentTime > 0.15,
        );
        assert.equal(
          Number(await page.locator('[data-mouth-open]').getAttribute('data-mouth-open')),
          0,
        );
      } else
        await page.waitForFunction(
          () =>
            Number(document.querySelector('[data-mouth-open]')?.getAttribute('data-mouth-open')) >
            0.02,
          null,
          { timeout: 8000 },
        );
      const audioTime = await page
        .locator('audio')
        .last()
        .evaluate((a) => a.currentTime);
      assert.ok(audioTime > 0);
      const speakingAlignment = await page.evaluate(() => {
        const s = document.querySelector('.reaction-stage'),
          a = s.querySelector('[data-testid=accessory-anchor]').getScreenCTM(),
          f = s.querySelector('svg:not([data-testid])>g').getScreenCTM();
        return ['a', 'b', 'c', 'd', 'e', 'f'].every((k) => Math.abs(a[k] - f[k]) < 0.01);
      });
      assert.ok(
        speakingAlignment,
        'Props stay attached during speech and acting, not only at rest',
      );
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      const paused = await page.getByTestId('accessory-anchor').getAttribute('opacity'),
        t1 = await page
          .locator('audio')
          .last()
          .evaluate((a) => a.currentTime);
      await page.waitForTimeout(130);
      assert.equal(
        await page.getByTestId('accessory-anchor').getAttribute('opacity'),
        paused,
        'Reaction freezes with audio',
      );
      assert.equal(
        await page
          .locator('audio')
          .last()
          .evaluate((a) => a.currentTime),
        t1,
      );
      const seek = page.getByRole('slider', { name: 'Speech position' });
      await seek.fill('1200');
      await seek.dispatchEvent('input');
      await page.waitForTimeout(90);
      assert.ok(
        Math.abs(
          (await page
            .locator('audio')
            .last()
            .evaluate((a) => a.currentTime)) - 1.2,
        ) < 0.02,
        'Seek follows media time',
      );
      if (reduced)
        assert.equal(
          await page.getByTestId('reaction-face').getAttribute('data-reaction-nod'),
          '0.000',
        );
      await page.getByRole('button', { name: 'Resume', exact: true }).click();
      await page.waitForTimeout(120);
      await page.getByRole('button', { name: 'Interrupt', exact: true }).click();
      assert.equal(await page.getByTestId('reaction-face').getAttribute('data-reaction'), 'none');
      assert.equal(
        Number(await page.locator('[data-mouth-open]').getAttribute('data-mouth-open')),
        0,
      );
      await page.getByRole('button', { name: 'Replay with speech', exact: true }).click();
      await page.waitForTimeout(160);
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      assert.ok(
        (await page
          .locator('audio')
          .last()
          .evaluate((a) => a.currentTime)) < 0.7,
        'Replay restarts media, not an independent prop timer',
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
    }
    // The preview server routes synthetic envelopes only and does not expose production APIs.
    const block = await page.request.post(origin + '/api/v1/ai/chat', {
      data: { message: 'do not send' },
    });
    assert.equal(block.status(), 404);
    assert.deepEqual(errors, []);
    assert.ok(routes.length >= 8);
    await page.screenshot({
      path: `${output}/review-${width}-${height}-${voice}.png`,
      fullPage: true,
    });
    reports.push({
      width,
      height,
      voice,
      reduced,
      studies: 8,
      anchoring: 'actual SVG matrices match',
      speechPauseSeekInterruptReplay: true,
      api: 'synthetic routing only',
      pageErrors: errors,
      externalRequestsBlocked: external,
    });
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(`${output}/browser-report.json`, JSON.stringify(reports, null, 2));
console.log(JSON.stringify(reports, null, 2));
