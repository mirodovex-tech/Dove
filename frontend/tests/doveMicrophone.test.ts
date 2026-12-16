import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startBrowserRecognition,
  microphoneError,
  type RecognitionLike,
} from '../src/lib/doveMicrophone';

class FakeRecognition implements RecognitionLike {
  static instances: FakeRecognition[] = [];
  lang = '';
  continuous = true;
  interimResults = false;
  onstart: RecognitionLike['onstart'] = null;
  onresult: RecognitionLike['onresult'] = null;
  onerror: RecognitionLike['onerror'] = null;
  onend: RecognitionLike['onend'] = null;
  aborted = false;
  stopped = false;
  constructor() {
    FakeRecognition.instances.push(this);
  }
  start() {
    this.onstart?.();
  }
  stop() {
    this.stopped = true;
    this.onend?.();
  }
  abort() {
    this.aborted = true;
  }
}
function setup() {
  Object.defineProperty(globalThis, 'window', {
    value: { SpeechRecognition: FakeRecognition, setTimeout, clearTimeout },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: { language: 'en-ZM' },
    configurable: true,
  });
  const events: string[] = [];
  const callbacks = {
    listening: () => events.push('listening'),
    interim: (s: string) => events.push('partial:' + s),
    transcript: (s: string) => events.push('sent:' + s),
    issue: (s: string) => events.push('error:' + s),
    idle: () => events.push('idle'),
  };
  return { events, callbacks };
}
test('native microphone commits final text immediately, without waiting for onend', () => {
  const { events, callbacks } = setup();
  const session = startBrowserRecognition(callbacks)!;
  const engine = FakeRecognition.instances.at(-1)!;
  assert.equal(engine.continuous, false);
  engine.onresult?.({
    resultIndex: 0,
    results: [{ isFinal: false, 0: { transcript: 'An unfinished thought' } }],
  });
  assert.ok(!events.some((e) => e.startsWith('sent:')));
  engine.onresult?.({
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript: 'A complete thought' } }],
  });
  assert.deepEqual(events.slice(-2), ['idle', 'sent:A complete thought']);
  engine.onend?.();
  session.finish();
  assert.equal(events.filter((e) => e.startsWith('sent:')).length, 1);
  session.cancel();
});
test('cancel aborts capture and late callbacks cannot send or update text', () => {
  const { events, callbacks } = setup();
  const session = startBrowserRecognition(callbacks)!;
  const engine = FakeRecognition.instances.at(-1)!;
  const onresult = engine.onresult,
    onend = engine.onend;
  session.cancel();
  onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'Never send me' } }] });
  onend?.();
  assert.equal(engine.aborted, true);
  assert.deepEqual(events, ['listening']);
});
test('denied permission is actionable and never falls into a prompt loop', () => {
  const { events, callbacks } = setup();
  const session = startBrowserRecognition(callbacks)!;
  const engine = FakeRecognition.instances.at(-1)!;
  engine.onerror?.({ error: 'not-allowed' });
  engine.onend?.();
  assert.equal(events.filter((e) => e.startsWith('error:')).length, 1);
  assert.match(events.find((e) => e.startsWith('error:'))!, /browser settings/);
  assert.ok(!events.some((e) => e.startsWith('sent:')));
  session.cancel();
});
test('unsupported native recognition does not start capture', () => {
  const { callbacks } = setup();
  Object.defineProperty(globalThis, 'window', {
    value: { setTimeout, clearTimeout },
    configurable: true,
  });
  assert.equal(startBrowserRecognition(callbacks), null);
  assert.match(microphoneError('NotAllowedError'), /type instead/);
});

test('recording fallback releases all tracks before handing any audio to transcription', async () => {
  const { recordMicrophone } = await import('../src/lib/doveMicrophone');
  let stops = 0,
    uploaded = false;
  const { callbacks } = setup();
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [
            {
              stop: () => {
                stops++;
              },
            },
          ],
        }),
      },
    },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'cancelAnimationFrame', {
    value: () => {},
    configurable: true,
  });
  class Recorder {
    static isTypeSupported() {
      return true;
    }
    state = 'inactive';
    mimeType = 'audio/webm';
    ondataavailable: any;
    onstop: any;
    onerror: any;
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob([new Uint8Array(64)]) });
      this.onstop?.();
    }
  }
  Object.defineProperty(globalThis, 'MediaRecorder', { value: Recorder, configurable: true });
  const session = await recordMicrophone(
    {
      ...callbacks,
      recording: (blob) => {
        assert.ok(stops > 0, 'Tracks must stop before upload');
        assert.equal(blob.size, 64);
        uploaded = true;
      },
    },
    new AbortController().signal,
  );
  session.finish();
  assert.equal(uploaded, true);
  assert.ok(stops > 0);
});
test('late microphone permission after closing stops tracks and cannot upload', async () => {
  const { recordMicrophone } = await import('../src/lib/doveMicrophone');
  const { callbacks } = setup();
  let resolve: any,
    stops = 0,
    uploaded = false;
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      mediaDevices: {
        getUserMedia: () =>
          new Promise((r) => {
            resolve = r;
          }),
      },
    },
    configurable: true,
  });
  const controller = new AbortController();
  const promise = recordMicrophone(
    {
      ...callbacks,
      recording: () => {
        uploaded = true;
      },
    },
    controller.signal,
  );
  controller.abort();
  resolve({
    getTracks: () => [
      {
        stop: () => {
          stops++;
        },
      },
    ],
  });
  await assert.rejects(promise, { name: 'AbortError' });
  assert.equal(stops, 1);
  assert.equal(uploaded, false);
});
test('cancelling an active recording does not upload its final data event', async () => {
  const { recordMicrophone } = await import('../src/lib/doveMicrophone');
  const { callbacks } = setup();
  let stops = 0,
    uploaded = false;
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [
            {
              stop: () => {
                stops++;
              },
            },
          ],
        }),
      },
    },
    configurable: true,
  });
  const session = await recordMicrophone(
    {
      ...callbacks,
      recording: () => {
        uploaded = true;
      },
    },
    new AbortController().signal,
  );
  session.cancel();
  assert.equal(uploaded, false);
  assert.ok(stops > 0);
});

test('final prefix plus unfinished trailing speech waits and never sends interim text', () => {
  const { events, callbacks } = setup();
  const session = startBrowserRecognition(callbacks)!;
  const engine = FakeRecognition.instances.at(-1)!;
  engine.onresult?.({
    resultIndex: 0,
    results: [
      { isFinal: true, 0: { transcript: 'First part' } },
      { isFinal: false, 0: { transcript: 'still speaking' } },
    ],
  });
  assert.equal(
    events.some((e) => e.startsWith('sent:')),
    false,
  );
  engine.onresult?.({
    resultIndex: 1,
    results: [
      { isFinal: true, 0: { transcript: 'First part' } },
      { isFinal: true, 0: { transcript: 'and the rest' } },
    ],
  });
  assert.equal(
    events.filter((e) => e.startsWith('sent:')).join(''),
    'sent:First part and the rest',
  );
  session.cancel();
});
