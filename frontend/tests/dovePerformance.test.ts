import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import data from '../src/data/doveBrainRehearsal.json';
import { bindPlanToAlignedAudio, parseResponsePlan } from '../src/lib/dovePerformance';
import { compileSpeechTimeline } from '../src/lib/doveSpeech';

test('all 12 rehearsal takes bind the same semantic plans to their own aligned audio', () => {
  for (const scene of data)
    for (const take of Object.values(scene.variants)) {
      const timeline = bindPlanToAlignedAudio(scene.plan, take.timeline, take.phrases);
      assert.equal(timeline.text, scene.plan.utterances.map((p) => p.text).join(' '));
      assert.ok(timeline.visemes.length > 20);
      assert.equal(
        timeline.expressions.at(-1)?.expression,
        scene.plan.utterances.at(-1)?.expression,
      );
      // The legacy six-scene view shares the current library's audio, not duplicate WAV blobs.
      const bytes = readFileSync(path.join(import.meta.dirname, '../public', take.audio));
      assert.equal(bytes.subarray(0, 4).toString(), 'OggS');
      const sampled = compileSpeechTimeline(timeline);
      const cue = timeline.visemes.find((c) => c.shape === 'AA' || c.shape === 'E')!;
      assert.equal(sampled.sample((cue.startMs + cue.endMs) / 2, false).viseme, 'rest');
      assert.equal(sampled.sample(timeline.durationMs + 100).viseme, 'rest');
      for (let i = 1; i < timeline.visemes.length; i++) {
        const a = timeline.visemes[i - 1],
          b = timeline.visemes[i];
        if (b.startMs - a.endMs > 30)
          assert.equal(sampled.sample((a.endMs + b.startMs) / 2).viseme, 'rest');
      }
    }
});
test('the amused scene reuses a nonverbal lead-in and cannot invent its timing from text', () => {
  const scene = data.find((s) => s.id === 'amused')!;
  assert.equal(scene.plan.voice.laugh, 'amused');
  for (const take of Object.values(scene.variants)) {
    assert.ok(take.phrases[0].startMs > 1000);
    assert.ok(take.timeline.visemes.some((c) => c.startMs < take.phrases[0].startMs));
  }
});
test('rejects bad identities, expressions, repeated IDs, words, phrase times and order', () => {
  const scene = data[0];
  const take = scene.variants.M5;
  assert.throws(() => parseResponsePlan({ ...scene.plan, expression: '__proto__' }));
  assert.throws(() => parseResponsePlan({ ...scene.plan, characterVersion: 'untrusted' }));
  assert.throws(() =>
    parseResponsePlan({
      ...scene.plan,
      utterances: [scene.plan.utterances[0], scene.plan.utterances[0]],
    }),
  );
  assert.throws(() =>
    bindPlanToAlignedAudio(scene.plan, { ...take.timeline, text: 'other words' }, take.phrases),
  );
  assert.throws(() =>
    bindPlanToAlignedAudio(scene.plan, take.timeline, [...take.phrases].reverse()),
  );
  assert.throws(() =>
    bindPlanToAlignedAudio(
      scene.plan,
      take.timeline,
      take.phrases.map((p, i) => (i ? p : { ...p, startMs: NaN })),
    ),
  );
  assert.throws(() => bindPlanToAlignedAudio(scene.plan, take.timeline, take.phrases.slice(1)));
});
test('aligner moods cannot override semantic expression choices', () => {
  const scene = data[0];
  const take = scene.variants.M5;
  const timeline = bindPlanToAlignedAudio(
    scene.plan,
    { ...take.timeline, expressions: [{ atMs: 0, expression: 'disappointed', transitionMs: 0 }] },
    take.phrases,
  );
  assert.equal(timeline.expressions[0].expression, 'happy');
});

test('the current backend semantic plan is accepted without weakening schema checks', async () => {
  const { createResponsePlan } = await import('../../backend/src/integrations/ai/persona');
  const plan = createResponsePlan({
    bubble_mood: 'focused',
    cards: [
      {
        type: 'dove_message',
        title: 'Test',
        body: 'An isolated compatibility check.',
        items: null,
        video_query: null,
        action_label: null,
      },
    ],
  });
  assert.equal(plan.characterVersion, 'dove-3');
  assert.equal(parseResponsePlan(plan).utterances[0].text, 'An isolated compatibility check.');
  assert.throws(() => parseResponsePlan({ ...plan, version: 2 }));
  assert.throws(() => parseResponsePlan({ ...plan, characterVersion: 'dove-999' }));
});
