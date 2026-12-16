import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import scripts from '../src/data/doveMoments.json';
const plan = {
  ...scripts[0].plan,
  utterances: Array.from({ length: 20 }, (_, i) => ({
    ...scripts[0].plan.utterances[1],
    id: `phrase-${i}`,
  })),
};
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
await mkdir('/home/user/.cache/dove-live-smoke', { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const results: unknown[] = [];
for (const width of [374, 390, 768, 1280]) {
  const context = await browser.newContext({
    viewport: { width, height: 850 },
    hasTouch: width < 500,
    isMobile: width < 500,
  });
  const page = await context.newPage();
  const menuAction = async (name: string) => {
    const open = page.getByRole('button', { name: 'Open Dove menu', exact: true });
    if (await open.count()) await open.click();
    await page.getByRole('tab', { name: 'Talk', exact: true }).click();
    await page.getByRole('button', { name, exact: true }).click();
  };
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let firstThinkingMode = '',
    firstVoiceCharacters = 0;
  let voiceCalls = 0,
    chatCalls = 0,
    voiceDelay = 0,
    failVoice = false,
    failChat = false,
    holdChat = false;
  let releaseChat: (() => void) | undefined;
  let notifyHeld: (() => void) | undefined;
  await page.addInitScript('window.__name = (target) => target;');
  await page.addInitScript(() => {
    localStorage.setItem('dove.token', 'isolated-test');
    localStorage.setItem('dove.questions.v1', '1');
    localStorage.setItem('dove.welcome.v2', '1');
    const w = window as any;
    let greetingTimer = 0;
    w.SpeechSynthesisUtterance = class {};
    Object.defineProperty(w, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [],
        cancel: () => clearTimeout(greetingTimer),
        speak: (u: any) => {
          queueMicrotask(() => u.onstart?.());
          greetingTimer = window.setTimeout(() => u.onend?.(), 20);
        },
      },
    });
    w.__mic = { starts: 0, stops: 0, active: false, deny: false, engine: null };
    w.__speed = { finalAt: 0, requestAt: 0 };
    const originalFetch = window.fetch.bind(window);
    window.fetch = (...args: Parameters<typeof fetch>) => {
      if (String(args[0]).endsWith('/api/v1/ai/chat') && !w.__speed.requestAt)
        w.__speed.requestAt = performance.now();
      return originalFetch(...args);
    };
    w.SpeechRecognition = class {
      lang = '';
      continuous = false;
      interimResults = false;
      onstart: any;
      onresult: any;
      onerror: any;
      onend: any;
      start() {
        w.__mic.starts++;
        w.__mic.engine = this;
        if (w.__mic.deny) {
          queueMicrotask(() => {
            this.onerror?.({ error: 'not-allowed' });
            this.onend?.();
          });
          return;
        }
        w.__mic.active = true;
        queueMicrotask(() => this.onstart?.());
      }
      abort() {
        w.__mic.stops++;
        w.__mic.active = false;
      }
      stop() {
        w.__mic.stops++;
        w.__mic.active = false;
        this.onend?.();
      }
    };
    w.__say = (text: string) => {
      if (!w.__speed.finalAt) w.__speed.finalAt = performance.now();
      const r = w.__mic.engine;
      r.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
      w.__mic.active = false;
    };
  });
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me'))
      return route.fulfill({
        json: { user: { id: 'test', name: 'Test', email: 'test@example.com' } },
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
      if (chatCalls === 1) firstThinkingMode = route.request().postDataJSON().thinkingMode;
      if (failChat)
        return route.fulfill({
          status: 503,
          json: { error: { message: 'Chat temporarily unavailable' } },
        });
      const held = holdChat;
      if (held) {
        notifyHeld?.();
        await new Promise<void>((resolve) => {
          releaseChat = resolve;
        });
      }
      return route
        .fulfill({
          json: {
            response_plan: plan,
            cards: [
              {
                body: held
                  ? 'A late reply that must not appear.'
                  : 'A complete browser test reply.',
                items: null,
              },
            ],
            history: [],
            quick_replies: ['Another thought'],
            actions: [],
          },
        })
        .catch(() => {});
    }
    if (path.endsWith('/voice/speak')) {
      voiceCalls++;
      if (voiceCalls === 1) firstVoiceCharacters = route.request().postDataJSON().text.length;
      if (voiceDelay) await new Promise((r) => setTimeout(r, voiceDelay));
      return route
        .fulfill(
          failVoice
            ? { status: 503, json: { error: { message: 'Unavailable' } } }
            : { contentType: 'audio/wav', body: wav },
        )
        .catch(() => {});
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('http://127.0.0.1:5173/today');
  await page.getByTestId('floating-dove').waitFor();
  assert.equal(
    await page.evaluate(() => (window as any).__mic.starts),
    0,
    'No microphone before opening Dove',
  );
  assert.equal(await page.getByText(/test voice/i).count(), 0);
  const handle = page.getByRole('button', { name: 'Move Dove. Drag or use arrow keys.' });
  await handle.focus();
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Open Dove', exact: true }).click();
  await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => (window as any).__mic.starts),
    1,
    'Opening tap starts exactly one listening session',
  );
  await menuAction('Speak to Dove');
  await menuAction('Speak to Dove');
  assert.equal(
    await page.evaluate(() => (window as any).__mic.active),
    true,
    'Tapping Speak while auto-listening must not dismiss it',
  );
  assert.equal(
    await page.evaluate(() => (window as any).__mic.starts),
    1,
    'No duplicate listening sessions from repeated taps',
  );
  const full = await page.getByTestId('dove-fullscreen').boundingBox();
  assert.ok(full && full.width === width && full.height === 850);
  assert.equal(await page.getByTestId('floating-dove').count(), 0);
  assert.equal(
    await page.getByRole('navigation', { name: 'Main navigation' }).count(),
    0,
    'App navigation hidden in full screen',
  );
  // Final recognized speech uses the same chat path and real media-clock face.
  await page.evaluate(() => (window as any).__say('Hi Dove, a spoken message.'));
  await page.waitForFunction(() => {
    const a = document.querySelector('[data-testid="dove-live-audio"]') as HTMLAudioElement;
    return a && !a.paused && a.src.startsWith('blob:');
  });
  const finalToRequestMs = await page.evaluate(
    () => (window as any).__speed.requestAt - (window as any).__speed.finalAt,
  );
  assert.ok(
    finalToRequestMs >= 0 && finalToRequestMs < 100,
    'Final text dispatches without waiting for onend',
  );
  assert.equal(firstThinkingMode, 'fast', 'Short spoken turns use the fast lane');
  assert.ok(firstVoiceCharacters <= 220, 'First checked speech request is small');
  const audio = await page.evaluate(async () => {
    const a = document.querySelector('[data-testid="dove-live-audio"]') as HTMLAudioElement,
      f = document.querySelector('[data-testid="fullscreen-dove-face"]')!;
    let open = 0,
      voiced = 0,
      closed = 0,
      silent = 0;
    const start = performance.now();
    while (performance.now() - start < 2300) {
      const t = a.currentTime,
        m = Number(f.getAttribute('data-mouth'));
      if ((t > 0.3 && t < 0.6) || (t > 1.1 && t < 1.4) || (t > 1.9 && t < 2.3)) {
        voiced++;
        if (m > 0.05) open++;
      }
      if ((t > 0.8 && t < 0.9) || (t > 1.6 && t < 1.7)) {
        silent++;
        if (m === 0) closed++;
      }
      await new Promise(requestAnimationFrame);
    }
    return { open, voiced, closed, silent };
  });
  assert.ok(audio.open > 0 && audio.silent > 0 && audio.closed / audio.silent > 0.8);
  assert.equal(
    voiceCalls,
    2,
    'Exactly one next clip is prefetched during playback, not the entire reply',
  );
  assert.equal(
    await page.evaluate(() => (window as any).__mic.active),
    false,
    'Microphone is not listening to Dove',
  );
  if (width === 374)
    await page.screenshot({ path: '/home/user/.cache/dove-live-smoke/fullscreen-voice.png' });
  await menuAction('Type instead');
  await page.getByRole('textbox', { name: 'Message Dove' }).fill('I prefer to type.');
  const clips = voiceCalls;
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await page
    .getByRole('article')
    .last()
    .getByText('A complete browser test reply.', { exact: true })
    .waitFor();
  assert.equal(voiceCalls, clips, 'Text replies do not start speech');
  assert.equal(await page.evaluate(() => (window as any).__mic.active), false);
  // Failed turns are editable, never automatically resent, and retain uncertainty about writes.
  failChat = true;
  const failedCount = chatCalls;
  await page
    .getByRole('textbox', { name: 'Message Dove' })
    .fill('Keep this failed message editable.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Chat temporarily unavailable' }).waitFor();
  assert.equal(
    await page.getByRole('textbox', { name: 'Message Dove' }).inputValue(),
    'Keep this failed message editable.',
  );
  assert.equal(chatCalls, failedCount + 1, 'No automatic retry');
  await page.getByText(/a lost reply does not prove the action failed/).waitFor();
  failChat = false;
  holdChat = true;
  const heldStarted = new Promise<void>((resolve) => {
    notifyHeld = resolve;
  });
  await page
    .getByRole('textbox', { name: 'Message Dove' })
    .fill('Hold this reply until I interrupt.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await heldStarted;
  await page.getByRole('button', { name: 'Stop reply', exact: true }).click();
  await page
    .getByRole('status')
    .filter({ hasText: 'A server action already started may still finish' })
    .waitFor();
  holdChat = false;
  releaseChat?.();
  // A new send cannot be overwritten by a cancelled late response.
  await page.getByRole('textbox', { name: 'Message Dove' }).fill('A fresh turn after stopping.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('button', { name: 'Use microphone', exact: true }).waitFor();
  assert.equal(
    await page.getByText('A late reply that must not appear.', { exact: true }).count(),
    0,
  );
  assert.equal(
    await page.getByText(/A server action already started/).count(),
    0,
    'New send clears the notice',
  );
  if (width === 374)
    await page.screenshot({ path: '/home/user/.cache/dove-live-smoke/fullscreen-text.png' });
  await menuAction('Close Dove');
  await page.getByRole('button', { name: 'Open Dove', exact: true }).waitFor();
  // User-selected immersive opening now always greets and then listens, even after text.
  const starts = await page.evaluate(() => (window as any).__mic.starts);
  await page.getByRole('button', { name: 'Open Dove', exact: true }).click();
  await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => (window as any).__mic.starts), starts + 1);
  // Permission failure is handled once, with no prompt loop and a text escape.
  await menuAction('Type instead');
  await page.evaluate(() => ((window as any).__mic.deny = true));
  await page.getByRole('button', { name: 'Back to Dove', exact: true }).click();
  await page.getByText(/Microphone access is off/).waitFor();
  assert.equal(await page.evaluate(() => (window as any).__mic.active), false);
  await page.evaluate(() => ((window as any).__mic.deny = false));
  await page.getByRole('button', { name: 'Speak to Dove', exact: true }).click();
  await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
  // Close cancels capture; cached late callbacks must never submit a message.
  const before = chatCalls;
  await page.evaluate(() => {
    const w = window as any;
    w.__lateResult = w.__mic.engine.onresult;
    w.__lateEnd = w.__mic.engine.onend;
  });
  await menuAction('Close Dove');
  await page.evaluate(() => {
    const w = window as any;
    w.__lateResult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: 'Must not send' } }],
    });
    w.__lateEnd?.();
  });
  assert.equal(chatCalls, before);
  assert.equal(await page.evaluate(() => (window as any).__mic.active), false);
  await page.getByRole('button', { name: 'Open Dove', exact: true }).click();
  await page.getByRole('heading', { name: "I'm listening.", exact: true }).waitFor();
  // A failed spoken reply offers a normal Listen action, not diagnostics.
  failVoice = true;
  await page.evaluate(() => (window as any).__say('Voice service failure case.'));
  await page.getByRole('button', { name: 'Listen', exact: true }).waitFor();
  failVoice = false;
  assert.equal(
    await page.getByText(/test voice|audio-reactive|phoneme/i).count(),
    0,
    'No developer audition labels',
  );
  const openSettings = page.getByRole('button', { name: 'Open Dove menu', exact: true });
  if (await openSettings.count()) await openSettings.click();
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Female voice', exact: true }).click();
  await page.getByRole('button', { name: 'Close Dove menu', exact: true }).click();
  const size = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  assert.equal(size.width, size.scroll);
  assert.deepEqual(errors, []);
  results.push({
    width,
    audio,
    chatCalls,
    voiceCalls,
    firstThinkingMode,
    firstVoiceCharacters,
    finalToRequestMs,
    errors,
  });
  await context.close();
}
await browser.close();
await writeFile(
  '/home/user/.cache/dove-fullscreen-release/audio-browser-report.json',
  JSON.stringify(
    { mockRecognition: true, mockApi: true, realAudioDecodeAndPlayback: true, results },
    null,
    2,
  ),
);
console.log(JSON.stringify(results, null, 2));
