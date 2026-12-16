import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import scripts from '../src/data/doveMoments.json';
const origin = process.env.DOVE_IMMERSIVE_ORIGIN || 'http://127.0.0.1:5173';
const output =
  process.env.DOVE_IMMERSIVE_OUTPUT || '/home/user/.cache/dove-fullscreen-release/browser';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const results: unknown[] = [];
try {
  for (const [width, height, reduced] of [
    [320, 850, false],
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
    const errors: string[] = [];
    let aiCalls = 0,
      providerCalls = 0,
      forbiddenWrites = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript('window.__name = (target) => target;');
    await page.addInitScript(() => {
      localStorage.setItem('dove.token', 'synthetic-immersive');
      localStorage.setItem('dove.questions.v1', '1');
      localStorage.setItem('dove.welcome.v2', '1');
      const w = window as any;
      w.__opening = { queued: 0, cancelled: 0, active: false, utterance: null, failNext: false };
      w.SpeechSynthesisUtterance = class {
        text: string;
        constructor(text: string) {
          this.text = text;
        }
      };
      Object.defineProperty(w, 'speechSynthesis', {
        configurable: true,
        value: {
          getVoices: () => [],
          cancel: () => {
            w.__opening.active = false;
            w.__opening.cancelled++;
          },
          speak: (u: any) => {
            w.__opening.queued++;
            w.__opening.utterance = u;
            w.__opening.active = true;
            queueMicrotask(() => {
              if (w.__opening.failNext) {
                w.__opening.failNext = false;
                w.__opening.active = false;
                u.onerror?.();
              } else u.onstart?.();
            });
          },
        },
      });
      w.__mic = { starts: 0, active: false, engine: null };
      w.SpeechRecognition = class {
        onstart: any;
        onend: any;
        onresult: any;
        onerror: any;
        start() {
          if (w.__opening.active) throw Error('Microphone started during greeting');
          w.__mic.starts++;
          w.__mic.engine = this;
          w.__mic.active = true;
          queueMicrotask(() => this.onstart?.());
        }
        abort() {
          w.__mic.active = false;
        }
        stop() {
          w.__mic.active = false;
          this.onend?.();
        }
      };
      w.__endOpening = () => {
        const u = w.__opening.utterance;
        w.__opening.active = false;
        u.onend?.();
      };
    });
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname;
      if (url.origin !== origin) return route.abort();
      if (!path.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(req.method())) {
          forbiddenWrites++;
          return route.abort();
        }
        return route.continue();
      }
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
        aiCalls++;
        return route.fulfill({
          json: {
            response_plan: scripts[0].plan,
            cards: [{ body: 'A complete synthetic reply.', items: null }],
            history: [],
            quick_replies: [],
            actions: [],
          },
        });
      }
      if (path.includes('/voice/')) {
        providerCalls++;
        return route.abort();
      }
      if (path.endsWith('/connectors/actions')) return route.fulfill({ json: { actions: [] } });
      return route.fulfill({ json: {} });
    });
    const openMenu = async () => {
      const button = page.getByRole('button', { name: 'Open Dove menu', exact: true });
      await button
        .or(page.getByRole('dialog', { name: 'Dove menu', exact: true }))
        .first()
        .waitFor();
      if (await button.isVisible()) await button.click();
      await page.getByRole('dialog', { name: 'Dove menu', exact: true }).waitFor();
    };
    await page.goto(origin + '/today');
    await page.getByRole('link', { name: "Let's talk", exact: true }).click();
    await page
      .waitForFunction(() => (window as any).__opening.queued === 1, {}, { timeout: 8000 })
      .catch(async (error) => {
        console.log(
          JSON.stringify({
            errors,
            state: await page.evaluate(() => ({
              opening: (window as any).__opening,
              body: document.body.innerText,
            })),
          }),
        );
        throw error;
      });
    assert.equal(
      await page.evaluate(() => (window as any).__opening.utterance.text),
      'What would the boss like done?',
    );
    assert.equal(
      await page.evaluate(() => (window as any).__mic.starts),
      0,
      'No mic before greeting ends',
    );
    await page.getByRole('button', { name: 'Open Dove menu', exact: true }).waitFor();
    const face = await page.getByTestId('fullscreen-dove-face').boundingBox();
    assert.ok(
      face && face.width === width && face.height === height && face.x === 0 && face.y === 0,
    );
    assert.equal(
      await page.locator('button:visible').count(),
      6,
      'Home, Menu and three persistent session controls supplement the existing floating menu',
    );
    assert.equal(aiCalls, 0);
    assert.equal(providerCalls, 0);
    await page.screenshot({
      path: `${output}/face-${width}-${height}${reduced ? '-reduced' : ''}.png`,
    });
    await page.evaluate(() => (window as any).__endOpening());
    await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => (window as any).__mic.starts), 1);
    await openMenu();
    await page.getByRole('tab', { name: 'Talk', exact: true }).waitFor();
    assert.equal(await page.getByRole('tab').count(), 4);
    await page.getByRole('tab', { name: 'Talk', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(
      await page.getByRole('tab', { name: 'Today', exact: true }).getAttribute('aria-selected'),
      'true',
    );
    await page.keyboard.press('End');
    assert.equal(
      await page.getByRole('tab', { name: 'Settings', exact: true }).getAttribute('aria-selected'),
      'true',
    );
    await page.keyboard.press('Home');
    assert.equal(
      await page.getByRole('tab', { name: 'Talk', exact: true }).getAttribute('aria-selected'),
      'true',
    );
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      assert.equal(
        await page
          .getByRole('dialog', { name: 'Dove menu' })
          .evaluate((el) => el.contains(document.activeElement)),
        true,
      );
    }
    await page.waitForTimeout(reduced ? 30 : 650);
    const panel = await page.getByRole('tabpanel').boundingBox();
    assert.ok(
      panel &&
        panel.x >= 0 &&
        panel.y >= 0 &&
        panel.x + panel.width <= width &&
        panel.y + panel.height <= height,
    );
    await page.screenshot({
      path: `${output}/menu-${width}-${height}${reduced ? '-reduced' : ''}.png`,
    });
    await page.getByRole('button', { name: 'Type instead', exact: true }).click();
    const field = page.getByRole('textbox', { name: 'Message Dove' });
    await field.fill('Let us make a plan.');
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    await page.getByText('A complete synthetic reply.', { exact: true }).waitFor();
    assert.equal(aiCalls, 1);
    assert.equal(providerCalls, 0, 'Text replies never synthesize automatically');
    await openMenu();
    await page.getByRole('tab', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Female voice', exact: true }).click();
    assert.equal(
      await page
        .getByRole('button', { name: 'Female voice', exact: true })
        .getAttribute('aria-pressed'),
      'true',
    );
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Open Dove menu', exact: true }).waitFor();
    await openMenu();
    await page.getByRole('button', { name: 'Close Dove', exact: true }).click();
    await page.getByRole('link', { name: "Let's talk", exact: true }).waitFor();
    const starts = await page.evaluate(() => (window as any).__mic.starts);
    await page.getByRole('link', { name: "Let's talk", exact: true }).click();
    await page.waitForFunction(() => (window as any).__opening.queued === 2);
    await page.evaluate(() => {
      const w = window as any;
      w.__lateOpeningEnd = w.__opening.utterance.onend;
    });
    await openMenu();
    await page.evaluate(() => (window as any).__lateOpeningEnd?.());
    assert.equal(
      await page.evaluate(() => (window as any).__mic.starts),
      starts,
      'Menu cancels opening and blocks stale auto-listen',
    );
    await page.getByRole('button', { name: 'Close Dove', exact: true }).click();
    await page.getByRole('link', { name: "Let's talk", exact: true }).waitFor();
    await page.evaluate(() => ((window as any).__opening.failNext = true));
    await page.getByRole('link', { name: "Let's talk", exact: true }).click();
    await page
      .getByRole('alert')
      .filter({ hasText: 'The opening voice could not start' })
      .waitFor();
    assert.equal(
      await page.evaluate(() => (window as any).__mic.starts),
      starts,
      'Blocked speech does not guess when to listen',
    );
    await page.getByRole('button', { name: 'Speak to Dove', exact: true }).click();
    await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
    assert.equal(
      await page.evaluate(() => (window as any).__mic.starts),
      starts + 1,
      'Manual mic still works after a blocked greeting',
    );
    await openMenu();
    await page.getByRole('button', { name: 'Close Dove', exact: true }).click();
    if (width === 374) {
      // Hiding the tab must cancel the greeting; stale end events cannot restart capture.
      const beforeHidden = await page.evaluate(() => (window as any).__mic.starts);
      await page.getByRole('link', { name: "Let's talk", exact: true }).click();
      await page.waitForFunction(() => (window as any).__opening.active);
      await page.evaluate(() => {
        const w = window as any;
        w.__hiddenEnd = w.__opening.utterance.onend;
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: false });
        document.dispatchEvent(new Event('visibilitychange'));
        (window as any).__hiddenEnd?.();
      });
      assert.equal(await page.evaluate(() => (window as any).__mic.starts), beforeHidden);
      await openMenu();
      await page.getByRole('tab', { name: 'Settings', exact: true }).click();
      await page.getByRole('button', { name: 'Mute spoken replies', exact: true }).click();
      await page.getByRole('button', { name: 'Close Dove', exact: true }).click();
      await page.getByRole('link', { name: "Let's talk", exact: true }).waitFor();
      const queued = await page.evaluate(() => (window as any).__opening.queued);
      await page.getByRole('link', { name: "Let's talk", exact: true }).click();
      await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => (window as any).__opening.queued),
        queued,
        'Opening respects explicit mute',
      );
      await openMenu();
      await page.getByRole('button', { name: 'Close Dove', exact: true }).click();
    }
    // New discoverable navigation works without relying on the animated dock.
    await page.getByRole('link', { name: "Let's talk", exact: true }).click();
    await page.getByRole('button', { name: 'Open main menu', exact: true }).click();
    await page.getByRole('dialog', { name: 'Dove menu' }).waitFor();
    assert.equal(
      await page.getByRole('tab', { name: 'Today', exact: true }).getAttribute('aria-selected'),
      'true',
    );
    assert.equal(
      await page.evaluate(() => (window as any).__mic.active),
      false,
      'Main menu stops capture before showing navigation',
    );
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    await page.getByRole('heading', { name: 'Good to see you, Test.' }).waitFor();
    await page.getByRole('link', { name: "Let's talk", exact: true }).click();
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await page.getByRole('heading', { name: 'Good to see you, Test.' }).waitFor();
    assert.equal(
      await page.evaluate(() => (window as any).__mic.active),
      false,
      'Visible Home stops capture',
    );
    assert.deepEqual(errors, []);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    results.push({
      width,
      height,
      reducedMotion: reduced,
      openingQuestion: 'fixed browser speech',
      faceFillsViewport: true,
      visibleHomeAndMenuControls: true,
      keyboardAndFocusTrap: true,
      greetingCancelAndErrorRecovery: true,
      aiCallsMocked: aiCalls,
      providerCalls,
      nonApiWritesBlocked: forbiddenWrites,
      errors,
    });
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(
  `${output}/report.json`,
  JSON.stringify({ origin, allApiRequestsMocked: true, realProviderCalls: 0, results }, null, 2),
);
console.log(JSON.stringify(results, null, 2));
