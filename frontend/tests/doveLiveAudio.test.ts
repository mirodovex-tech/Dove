import test from 'node:test';
import assert from 'node:assert/strict';
import { timelineFromPcm, splitLiveSpeech, clampCompanionPosition } from '../src/lib/doveLiveAudio';
import { compileSpeechTimeline } from '../src/lib/doveSpeech';

test('live mouth follows decoded sound, closes through silence, and never claims phonemes', () => {
  const sampleRate = 16000,
    pcm = new Float32Array(sampleRate * 2);
  for (let i = 4000; i < 12000; i++) pcm[i] = 0.3 * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
  for (let i = 16000; i < 24000; i++)
    pcm[i] = 0.06 * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
  const track = timelineFromPcm(
    [pcm],
    sampleRate,
    'A synthetic audio fixture, not real speech.',
    'concerned',
  );
  const sampler = compileSpeechTimeline(track);
  assert.equal(track.durationMs, 2000);
  assert.ok(track.visemes.every((v) => v.shape === 'AA'));
  assert.equal(sampler.sample(100, true).viseme, 'rest');
  assert.equal(sampler.sample(850, true).viseme, 'rest');
  assert.equal(sampler.sample(1750, true).viseme, 'rest');
  assert.ok(sampler.sample(400, true).mouth.openness > sampler.sample(1200, true).mouth.openness);
  assert.equal(sampler.sample(400, false).viseme, 'rest');
  assert.equal(sampler.sample(400, true).expression, 'concerned');
});
test('silent audio stays closed and invalid input is rejected', () => {
  assert.equal(
    timelineFromPcm([new Float32Array(8000)], 8000, 'Silence', 'neutral').visemes.length,
    0,
  );
  assert.throws(() => timelineFromPcm([], 16000, '', 'neutral'));
  assert.throws(() => timelineFromPcm([new Float32Array(12)], NaN, '', 'neutral'));
  assert.throws(() =>
    timelineFromPcm([new Float32Array(12), new Float32Array(13)], 16000, '', 'neutral'),
  );
});
test('long replies split without word loss, missing the ending, or over-limit requests', () => {
  const text = 'A useful sentence. Here is another one! '.repeat(130).trim();
  const chunks = splitLiveSpeech(text);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.length <= 1200));
  assert.equal(chunks.join(' '), text);
  assert.equal(
    splitLiveSpeech('x'.repeat(2401))
      .map((c) => c.length)
      .join(','),
    '1200,1200,1',
  );
  assert.deepEqual(splitLiveSpeech('  '), []);
  assert.throws(() => splitLiveSpeech('x', 0));
});
test('drag bounds fit phone and resized keyboard viewports', () => {
  assert.deepEqual(clampCompanionPosition(-10, 9999, 144, 238, 374, 812), { x: 8, y: 566 });
  assert.deepEqual(clampCompanionPosition(9999, 9999, 144, 238, 374, 400), { x: 222, y: 154 });
});
