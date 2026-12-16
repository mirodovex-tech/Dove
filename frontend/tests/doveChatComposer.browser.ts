import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import scripts from '../src/data/doveMoments.json';
const origin = process.env.DOVE_COMPOSER_ORIGIN || 'http://127.0.0.1:5173';
const output = '/home/user/.cache/dove-fullscreen-release/composer';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const results: unknown[] = [];
try {
  for (const [width, height, reduced] of [
    [374, 850, false],
    [390, 480, false],
    [768, 850, false],
    [1280, 850, false],
    [390, 850, true],
  ] as const) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    const page = await context.newPage();
    const errors: string[] = [],
      unexpectedApi: string[] = [],
      external: string[] = [];
    let chatCalls = 0,
      voiceCalls = 0,
      micStarts = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript('window.__name = (target) => target;');
    await page.addInitScript(() => {
      localStorage.setItem('dove.token', 'synthetic-ui-only');
      localStorage.setItem('dove.questions.v1', '1');
      localStorage.setItem('dove.welcome.v2', '1');
      const w = window as any;
      w.__micStarts = 0;
      w.SpeechSynthesisUtterance = class {};
      Object.defineProperty(w, 'speechSynthesis', {
        configurable: true,
        value: { getVoices: () => [], cancel: () => {}, speak: () => {} },
      });
      w.SpeechRecognition = class {
        onstart: any;
        onend: any;
        start() {
          w.__micStarts++;
          queueMicrotask(() => this.onstart?.());
        }
        abort() {}
        stop() {
          this.onend?.();
        }
      };
    });
    await page.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url()),
        path = url.pathname;
      if (url.origin !== origin) {
        external.push(url.href);
        return route.abort();
      }
      if (!path.startsWith('/api/')) return route.continue();
      if (path.endsWith('/auth/me'))
        return route.fulfill({
          json: { user: { id: 'synthetic', name: 'Test', email: 'test@example.invalid' } },
        });
      if (path.endsWith('/today'))
        return route.fulfill({
          json: {
            date: '2026-12-03',
            timezone: 'Africa/Lusaka',
            habits: [],
            summary: { total: 0, completed: 0, remaining: 0 },
          },
        });
      if (path.endsWith('/ai/chat')) {
        chatCalls++;
        const data = request.postDataJSON();
        assert.ok(data.message.trim());
        assert.equal(data.thinkingMode, 'auto');
        return route.fulfill({
          json: {
            response_plan: scripts[0].plan,
            cards: [{ body: 'A checked synthetic response.', items: null }],
            quick_replies: [],
            history: [],
            actions: [],
          },
        });
      }
      if (path.includes('/voice/')) {
        voiceCalls++;
        return route.abort();
      }
      unexpectedApi.push(path);
      return route.fulfill({ json: {} });
    });
    await page.goto(origin + '/today');
    await page.getByRole('button', { name: 'Open Dove', exact: true }).click();
    await page.getByRole('button', { name: 'Open Dove menu', exact: true }).click();
    await page.getByRole('button', { name: 'Type instead', exact: true }).click();
    const composer = page.getByTestId('dove-chat-composer'),
      field = page.getByRole('textbox', { name: 'Message Dove' });
    await field.waitFor();
    await page.locator('.dove-chat-scene-stage').waitFor();
    assert.equal(await composer.getAttribute('data-expanded'), 'true');
    await page.getByRole('button', { name: 'Back to Dove', exact: true }).focus();
    await page.waitForTimeout(450);
    assert.equal(await composer.getAttribute('data-expanded'), 'false');
    const closed = await composer.boundingBox();
    assert.ok(closed && closed.height >= 64 && closed.height < 90);
    assert.equal(
      await page.getByRole('button', { name: 'Use microphone', exact: true }).count(),
      1,
    );
    await field.focus();
    await page.waitForTimeout(450);
    const open = await composer.boundingBox();
    assert.ok(open && open.height > closed.height + 30);
    assert.ok(open.y + open.height <= height && open.x >= 0 && open.x + open.width <= width);
    await field.fill('A thought for Dove.');
    await page.keyboard.press('Shift+Enter');
    assert.ok((await field.inputValue()).includes('\n'));
    assert.equal(chatCalls, 0);
    await field.evaluate((el) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          bubbles: true,
          isComposing: true,
        }),
      ),
    );
    assert.equal(chatCalls, 0, 'IME composition does not submit');
    await field.fill('A thought for Dove.');
    await page.keyboard.press('Enter');
    await page.getByText('A checked synthetic response.', { exact: true }).waitFor();
    assert.equal(chatCalls, 1);
    assert.equal(voiceCalls, 0);
    assert.equal(await field.inputValue(), '');
    assert.equal(
      await page.getByRole('button', { name: 'Use microphone', exact: true }).count(),
      1,
    );
    await field.fill('A'.repeat(2100));
    assert.equal((await field.inputValue()).length, 2000);
    await field.fill(Array.from({ length: 15 }, (_, i) => `Editable line ${i}`).join('\n'));
    await page.waitForTimeout(100);
    const send = await page
      .getByRole('button', { name: 'Send message', exact: true })
      .boundingBox();
    assert.ok(send && send.width >= 44 && send.height >= 44 && send.y + send.height <= height);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    const transition = await composer.evaluate((el) => getComputedStyle(el).transitionDuration);
    if (reduced) assert.ok(transition.split(',').every((x) => Number.parseFloat(x) <= 0.00002));
    await page.screenshot({
      path: `${output}/composer-${width}-${height}${reduced ? '-reduced' : ''}.png`,
    });
    await field.fill('');
    micStarts = await page.evaluate(() => (window as any).__micStarts);
    await page.getByRole('button', { name: 'Use microphone', exact: true }).click();
    await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => (window as any).__micStarts), micStarts + 1);
    assert.equal(voiceCalls, 0);
    assert.deepEqual(errors, []);
    // Existing app font links may load on navigation; the scene must never add its own Inter request.
    assert.ok(
      !external.some(
        (url) => url.includes('fonts.googleapis') && /family=Inter(?:[&:+]|$)/.test(url),
      ),
      'No Swishy Inter font request',
    );
    results.push({
      width,
      height,
      reducedMotion: reduced,
      chatCalls,
      voiceCalls,
      errors,
      collapsedHeight: closed.height,
      expandedHeight: open.height,
      externalRequestsBlocked: external.length,
      unexpectedApiMocked: [...new Set(unexpectedApi)],
    });
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(
  `${output}/composer-browser-report.json`,
  JSON.stringify({ origin, syntheticApi: true, productionMutations: 0, results }, null, 2),
);
console.log(JSON.stringify(results, null, 2));
