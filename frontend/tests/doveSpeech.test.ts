import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileSpeechTimeline,
  parseSpeechTimeline,
  REST_MOUTH,
  SPEECH_VISEMES,
} from '../src/lib/doveSpeech';
import { TIMING_FIXTURE, createSilentWav } from '../src/lib/doveSpeechFixture';
import { EXPRESSION_IDS } from '../src/lib/doveExpressions';

const clone = () => JSON.parse(JSON.stringify(TIMING_FIXTURE));
const compiled = () => compileSpeechTimeline(parseSpeechTimeline(clone()).timeline);

test('parses fixture and fills empty expression track with neutral', () => {
  assert.equal(parseSpeechTimeline(clone()).warnings.length, 0);
  const input = clone();
  input.expressions = [];
  assert.equal(parseSpeechTimeline(input).timeline.expressions[0].expression, 'neutral');
});

test('unknown expressions, including prototype keys, fall back to neutral', () => {
  for (const name of ['angry-with-user', '__proto__', 'constructor', null]) {
    const input = clone();
    input.expressions[0].expression = name;
    const result = parseSpeechTimeline(input);
    assert.equal(result.timeline.expressions[0].expression, 'neutral');
    assert.equal(result.warnings.length, 1);
  }
});

test('rejects unsupported versions, malformed input, nonfinite and out-of-range times', () => {
  assert.throws(() => parseSpeechTimeline(null));
  const bad: unknown[] = [null, NaN, Infinity, '7000', 0, -1, 1_800_001];
  for (const value of bad) {
    const input = clone();
    input.durationMs = value;
    assert.throws(() => parseSpeechTimeline(input));
  }
  const input = clone();
  input.version = 2;
  assert.throws(() => parseSpeechTimeline(input));
});

test('rejects overlapping, reversed, zero-length, and out-of-bounds visemes', () => {
  for (const [startMs, endMs] of [
    [300, 300],
    [400, 300],
    [-1, 100],
    [6000, 7100],
  ]) {
    const input = clone();
    input.visemes = [{ startMs, endMs, shape: 'AA' }];
    assert.throws(() => parseSpeechTimeline(input));
  }
  const input = clone();
  input.visemes[1].startMs = 200;
  assert.throws(() => parseSpeechTimeline(input));
});

test('rejects unsupported visemes and unsorted expression cues', () => {
  const input = clone();
  input.visemes[0].shape = 'whatever';
  assert.throws(() => parseSpeechTimeline(input));
  const unordered = clone();
  unordered.expressions[1].atMs = 0;
  assert.throws(() => parseSpeechTimeline(unordered));
});

test('limits externally supplied cue counts and text size', () => {
  const input = clone();
  input.visemes = Array(30001).fill({});
  assert.throws(() => parseSpeechTimeline(input));
  input.visemes = [];
  input.text = 'x'.repeat(30001);
  assert.throws(() => parseSpeechTimeline(input));
  input.text = '';
  input.expressions = Array(1001).fill({});
  assert.throws(() => parseSpeechTimeline(input));
});

test('alignment gaps close the lips for comma and full-stop pauses', () => {
  const speech = compiled();
  for (const time of [0, 1300, 1450, 1599, 2500, 2800, 3199, 5800, 7000, 9000]) {
    assert.deepEqual(speech.sample(time).mouth, REST_MOUTH, `at ${time}`);
    assert.equal(speech.sample(time).viseme, 'rest');
  }
});

test('MBP closes completely and open vowels have distinct widths and roundness', () => {
  const input = clone();
  input.visemes = SPEECH_VISEMES.map((shape, i) => ({
    startMs: i * 200,
    endMs: (i + 1) * 200,
    shape,
  }));
  const speech = compileSpeechTimeline(parseSpeechTimeline(input).timeline);
  assert.equal(speech.sample(300).mouth.openness, 0);
  const o = speech.sample(1700).mouth;
  const aa = speech.sample(1900).mouth;
  assert.ok(o.width < aa.width);
  assert.ok(o.roundness > aa.roundness);
  assert.ok(aa.openness > o.openness);
});

test('paused or reduced-motion playback keeps mouth still while preserving expression', () => {
  const speech = compiled();
  assert.deepEqual(speech.sample(3400, false).mouth, REST_MOUTH);
  assert.deepEqual(speech.sample(3400, true, true).mouth, REST_MOUTH);
  assert.equal(speech.sample(3400, false).expression, 'encouraging');
});

test('seeking and repeated sampling cannot change the result for a timestamp', () => {
  const speech = compiled();
  const before = speech.sample(3300);
  speech.sample(6100);
  speech.sample(200);
  speech.sample(999999);
  assert.deepEqual(speech.sample(3300), before);
});

test('expression blends start from the current face, even when a transition is interrupted', () => {
  const input = clone();
  input.expressions = [
    { atMs: 0, expression: 'neutral', transitionMs: 0 },
    { atMs: 1000, expression: 'concerned', transitionMs: 1000 },
    { atMs: 1300, expression: 'happy', transitionMs: 500 },
  ];
  const speech = compileSpeechTimeline(parseSpeechTimeline(input).timeline);
  const a = speech.sample(1299.999).face;
  const b = speech.sample(1300).face;
  for (const key of Object.keys(a) as (keyof typeof a)[])
    assert.ok(Math.abs(a[key] - b[key]) < 0.001);
});

test('all sixteen expressions can speak and rest without changing their brows', () => {
  for (const expression of EXPRESSION_IDS) {
    const input = clone();
    input.expressions = [{ atMs: 0, expression, transitionMs: 0 }];
    const speech = compileSpeechTimeline(parseSpeechTimeline(input).timeline);
    const talking = speech.sample(1000),
      silent = speech.sample(1450);
    assert.ok(talking.mouth.openness > 0, expression);
    assert.equal(silent.mouth.openness, 0, expression);
    assert.equal(talking.face.pinch, silent.face.pinch, expression);
    assert.equal(talking.face.brow, silent.face.brow, expression);
  }
});

test('no alignment is explicitly warned about, not replaced with fabricated timings', () => {
  const input = clone();
  input.visemes = [];
  const { timeline, warnings } = parseSpeechTimeline(input);
  assert.equal(warnings.length, 1);
  assert.deepEqual(compileSpeechTimeline(timeline).sample(1000).mouth, REST_MOUTH);
});

test('silent fixture is a valid PCM WAV of the stated duration, not synthesized speech', async () => {
  const bytes = await createSilentWav(7000).arrayBuffer();
  const view = new DataView(bytes);
  assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), 'RIFF');
  assert.equal(view.getUint32(24, true), 8000);
  assert.equal(view.getUint32(40, true) / 16000, 7);
  assert.ok(new Uint8Array(bytes, 44).every((value) => value === 0));
});
