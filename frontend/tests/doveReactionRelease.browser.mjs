import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseReplyEnvelope } from '../../backend/src/integrations/ai/reply-envelope.ts';
import { applyTurnJudgment } from '../../backend/src/integrations/ai/response-judgment.ts';
import { buildTurnGuide } from '../../backend/src/integrations/ai/turn-guide.ts';
import { createResponsePlan } from '../../backend/src/integrations/ai/persona.ts';
const origin = process.env.DOVE_REACTION_ORIGIN || 'http://127.0.0.1:5173',
  out = process.env.DOVE_REACTION_OUTPUT || '/home/user/.cache/dove-reaction-release';
await mkdir(out, { recursive: true });
const rate = 16000,
  wav = Buffer.alloc(44 + rate * 3 * 2);
wav.write('RIFF');
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24);
wav.writeUInt32LE(rate * 2, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(wav.length - 44, 40);
for (let i = 0; i < rate * 3; i++) {
  const t = i / rate;
  wav.writeInt16LE(
    (t > 0.2 && t < 0.7) || (t > 1 && t < 1.5) || (t > 1.8 && t < 2.6)
      ? Math.round(9500 * Math.sin(2 * Math.PI * 220 * t))
      : 0,
    44 + i * 2,
  );
}
const kinds = [
  'smart_glasses',
  'lightbulb',
  'detective',
  'confetti',
  'boss',
  'knowing_wink',
  'raised_brow',
  'playful_challenge',
];
let selected = kinds[0];
function routedPlan() {
  const expression =
    selected === 'confetti'
      ? 'celebrating'
      : selected === 'boss'
        ? 'focused'
        : ['knowing_wink', 'raised_brow', 'playful_challenge'].includes(selected)
          ? 'playful'
          : 'happy';
  const reply = parseReplyEnvelope({
    bubble_mood: expression === 'celebrating' ? 'celebratory' : 'encouraging',
    delivery: {
      mode: expression === 'focused' ? 'focused' : 'conversational',
      expression,
      laugh: 'none',
      phrase_expressions: [],
      reaction: selected,
    },
    cards: [
      {
        type: 'dove_message',
        title: 'Test',
        body: Array.from(
          { length: 16 },
          () =>
            'This is a checked synthetic response with enough speech to exercise queued clips without live services.',
        ).join(' '),
        items: null,
        video_query: null,
        action_label: null,
      },
    ],
    quick_replies: [],
  });
  return createResponsePlan(
    applyTurnJudgment(reply, buildTurnGuide('Let us play with a harmless joke.', [])),
  );
}
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const results = [];
try {
  for (const [width, height, reduced] of [
    [374, 850, false],
    [390, 480, false],
    [1280, 850, false],
    [390, 850, true],
  ]) {
    const context = await browser.newContext({
        viewport: { width, height },
        reducedMotion: reduced ? 'reduce' : 'no-preference',
      }),
      page = await context.newPage();
    const errors = [];
    let chats = 0,
      voices = 0,
      blocked = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem('dove.token', 'synthetic-reaction-release');
      localStorage.setItem('dove.questions.v1', '1');
      localStorage.setItem('dove.welcome.v2', '1');
      const w = window;
      w.SpeechSynthesisUtterance = class {};
      Object.defineProperty(w, 'speechSynthesis', {
        configurable: true,
        value: {
          getVoices: () => [],
          cancel: () => {},
          speak: (u) => {
            queueMicrotask(() => {
              u.onstart?.();
              u.onend?.();
            });
          },
        },
      });
      w.SpeechRecognition = class {
        start() {
          w.__mic = this;
          queueMicrotask(() => this.onstart?.());
        }
        abort() {}
        stop() {
          this.onend?.();
        }
      };
      w.__say = (text) =>
        w.__mic.onresult?.({
          resultIndex: 0,
          results: [{ isFinal: true, 0: { transcript: text } }],
        });
    });
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname;
      if (url.origin !== origin) return route.abort();
      if (!path.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(req.method())) {
          blocked++;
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
        chats++;
        return route.fulfill({
          json: {
            response_plan: routedPlan(),
            cards: [{ body: 'A checked synthetic response.', items: null }],
            history: [],
            quick_replies: [],
            actions: [],
          },
        });
      }
      if (path.endsWith('/voice/speak')) {
        voices++;
        return route.fulfill({ contentType: 'audio/wav', body: wav });
      }
      return route.fulfill({ json: path.endsWith('/connectors/actions') ? { actions: [] } : {} });
    });
    await page.goto(origin + '/today');
    await page.getByRole('button', { name: 'Open Dove', exact: true }).click();
    await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
    const openMenu = async () => {
      await page.getByRole('button', { name: 'Open Dove menu', exact: true }).click();
      await page.getByRole('tab', { name: 'Talk', exact: true }).click();
    };
    for (let i = 0; i < kinds.length; i++) {
      selected = kinds[i];
      if (i) {
        await openMenu();
        await page.getByRole('button', { name: 'Speak to Dove', exact: true }).click();
        await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
      }
      await page.evaluate(() => window.__say('A harmless synthetic test turn.'));
      await page.waitForFunction(
        (kind) =>
          document.querySelector('[data-testid="reaction-face"]')?.getAttribute('data-reaction') ===
          kind,
        selected,
      );
      await page.waitForFunction(() => {
        const a = document.querySelector('[data-testid="dove-live-audio"]');
        return a.currentTime > 0.8 && a.currentTime < 2.6 && !a.paused;
      });
      const state = await page.evaluate(() => {
        const root = document.querySelector('[data-testid="reaction-face"]'),
          a = root.querySelector('[data-testid="accessory-anchor"]'),
          f = root.querySelector('svg:not([data-testid])>g'),
          am = a.getScreenCTM(),
          fm = f.getScreenCTM();
        const align = ['a', 'b', 'c', 'd', 'e', 'f'].every((k) => Math.abs(am[k] - fm[k]) < 0.02);
        const props = [...a.querySelectorAll('[data-prop]')].map((g) => {
          const b = g.getBBox(),
            m = g.getScreenCTM(),
            pts = [
              [b.x, b.y],
              [b.x + b.width, b.y],
              [b.x, b.y + b.height],
              [b.x + b.width, b.y + b.height],
            ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
          return {
            kind: g.getAttribute('data-prop'),
            inside: pts.every(
              (p) => p.x >= -1 && p.x <= innerWidth + 1 && p.y >= -1 && p.y <= innerHeight + 1,
            ),
          };
        });
        return {
          align,
          props,
          wink: Number(root.getAttribute('data-acting-wink')),
          brow: Number(root.getAttribute('data-acting-brow')),
          size: Number(root.getAttribute('data-face-size')),
        };
      });
      assert.equal(state.align, true);
      assert.ok(
        state.props.every((p) => p.inside),
        'Props fit fullscreen ' + JSON.stringify({ selected, width, height, state }),
      );
      if (reduced) {
        assert.equal(state.wink, 0);
        assert.equal(state.brow, 0);
      } else if (selected === 'knowing_wink') assert.ok(state.wink > 0.2);
      else if (selected === 'raised_brow') assert.ok(state.brow > 3);
      if (!reduced && width === 374)
        await page.screenshot({ path: `${out}/fullscreen-${selected}.png` });
      if (selected === 'smart_glasses' && !reduced) {
        await page.waitForFunction(() => {
          const a = document.querySelector('[data-testid="dove-live-audio"]'),
            f = document.querySelector('[data-testid="reaction-face"]');
          return (
            a.currentTime > 0.2 &&
            a.currentTime < 1.5 &&
            Number(f.getAttribute('data-reaction-media-ms')) > 3200
          );
        });
        assert.ok(
          Number(await page.getByTestId('reaction-face').getAttribute('data-reaction-media-ms')) >
            3200,
          'Clip handoff accumulates audio time',
        );
        assert.equal(
          await page.getByTestId('reaction-face').getAttribute('data-reaction-opacity'),
          '1.000',
          'No replayed entrance on next clip',
        );
      }
    }
    await openMenu();
    await page.getByRole('button', { name: 'Stop listening and playback', exact: true }).click();
    assert.equal(await page.getByTestId('reaction-face').getAttribute('data-reaction'), 'none');
    await page.getByRole('button', { name: 'Close Dove', exact: true }).click();
    await page.getByRole('button', { name: 'Open Dove', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    results.push({
      width,
      height,
      reduced,
      reactions: kinds.length,
      actualTransformsMatch: true,
      fullscreenPropsFit: true,
      clipHandoff: !reduced,
      chatsMocked: chats,
      voiceCallsMocked: voices,
      realProviderCalls: 0,
      blockedNonApiWrites: blocked,
      errors,
    });
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(
  `${out}/report.json`,
  JSON.stringify({ origin, allApiRequestsMocked: true, results }, null, 2),
);
console.log(JSON.stringify(results, null, 2));
