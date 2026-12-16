import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import data from '../src/data/doveMoments.json';
import { bindPlanToAlignedAudio } from '../src/lib/dovePerformance';
import { compileSpeechTimeline, parseSpeechTimeline } from '../src/lib/doveSpeech';
import { withUserGaze, NEUTRAL } from '../src/lib/doveFaceState';
import { EXPRESSION_DRAWINGS, EXPRESSION_IDS } from '../src/lib/doveExpressions';

test('60 distinct moments cover ten territories and all sixteen reactions', () => {
  assert.equal(data.length, 60);
  assert.equal(new Set(data.map((s) => s.id)).size, 60);
  assert.equal(new Set(data.map((s) => s.category)).size, 10);
  const reactions = new Set(data.flatMap((s) => s.delivery.phrase_expressions));
  for (const expression of EXPRESSION_IDS) assert.ok(reactions.has(expression), expression);
});
test('all 120 native-speed takes validate with real audio, phrase boundaries and strength', () => {
  for (const scene of data)
    for (const [voice, take] of Object.entries(scene.variants)) {
      const timeline = bindPlanToAlignedAudio(scene.plan, take.timeline, take.phrases, {
        expressionLeadMs: 70,
        transitionMs: 120,
      });
      assert.equal(timeline.text, scene.plan.utterances.map((p) => p.text).join(' '));
      assert.equal(take.pipeline, 'native-clean-v2');
      const file = path.join(import.meta.dirname, '../public', take.audio);
      assert.ok(existsSync(file), `${scene.id} ${voice}`);
      assert.equal(readFileSync(file).subarray(0, 4).toString(), 'OggS');
      assert.ok(timeline.visemes.length > 10);
      assert.ok(
        timeline.visemes.every(
          (c) => c.strength !== undefined && c.strength >= 0 && c.strength <= 1,
        ),
      );
      const sampler = compileSpeechTimeline(timeline);
      assert.equal(sampler.sample(timeline.durationMs + 1).mouth.openness, 0);
      assert.equal(sampler.sample(timeline.durationMs / 2, false).mouth.openness, 0);
      for (let i = 1; i < timeline.visemes.length; i++) {
        const a = timeline.visemes[i - 1],
          b = timeline.visemes[i];
        if (b.startMs - a.endMs >= 30)
          assert.equal(
            sampler.sample((a.endMs + b.startMs) / 2).mouth.openness,
            0,
            `${scene.id} ${voice} silence`,
          );
      }
    }
});
test('measured mouth strength changes openness, not expression, and rejects invalid strengths', () => {
  const base = {
    version: 1,
    text: 'test',
    durationMs: 1000,
    expressions: [{ atMs: 0, expression: 'happy', transitionMs: 0 }],
    visemes: [{ startMs: 0, endMs: 500, shape: 'AA', strength: 0.25 }],
  };
  const frame = compileSpeechTimeline(parseSpeechTimeline(base).timeline).sample(200);
  assert.equal(frame.mouth.openness, 0.25);
  assert.equal(frame.expression, 'happy');
  for (const strength of [-0.1, 1.1, NaN, '1', null])
    assert.throws(() =>
      parseSpeechTimeline({ ...base, visemes: [{ ...base.visemes[0], strength }] }),
    );
});
test('expression lead is bounded by the previous phrase, deterministic, and cannot move lips', () => {
  const scene = data[0],
    take = scene.variants.M5;
  const normal = bindPlanToAlignedAudio(scene.plan, take.timeline, take.phrases);
  const led = bindPlanToAlignedAudio(scene.plan, take.timeline, take.phrases, {
    expressionLeadMs: 70,
    transitionMs: 120,
  });
  assert.deepEqual(normal.visemes, led.visemes);
  for (let i = 1; i < led.expressions.length; i++)
    assert.ok(led.expressions[i].atMs > led.expressions[i - 1].atMs);
  assert.throws(() =>
    bindPlanToAlignedAudio(scene.plan, take.timeline, take.phrases, { expressionLeadMs: NaN }),
  );
});
test('care and sensitive scenes never request laughter; humor keeps the approved amused direction', () => {
  for (const scene of data.filter(
    (s) =>
      s.category === 'Care' ||
      s.category === 'Setbacks' ||
      s.category === 'Honesty' ||
      s.category === 'Boundaries',
  ))
    assert.equal(scene.plan.voice.laugh, 'none', scene.id);
  for (const scene of data.filter((s) => s.plan.voice.laugh !== 'none')) {
    assert.equal(scene.category, 'Humor');
    assert.equal(scene.plan.voice.laugh, 'amused');
    assert.ok(scene.variants.M5.phrases[0].startMs > 1000);
  }
});
test('fallbacks stay explicit, and two incomplete word alignments never masquerade as phonemes', () => {
  const takes = data.flatMap((s) => Object.values(s.variants));
  assert.equal(
    takes.filter((t) => t.alignmentMethods.includes('audio_energy_fallback')).length,
    22,
  );
  for (const t of takes.filter((t) => t.partialWordAlignment))
    assert.ok(t.alignmentMethods.includes('audio_energy_fallback'));
});

test('all sixteen expressions face the user without losing their emotional geometry', () => {
  for (const expression of EXPRESSION_IDS) {
    const authored = { ...NEUTRAL, ...EXPRESSION_DRAWINGS[expression] };
    const direct = withUserGaze(authored);
    assert.equal(direct.px, 0, expression);
    assert.equal(direct.py, 0, expression);
    assert.equal(direct.spread, 0, expression);
    for (const key of Object.keys(authored) as (keyof typeof authored)[]) {
      if (key !== 'px' && key !== 'py' && key !== 'spread')
        assert.equal(direct[key], authored[key], `${expression} ${key}`);
    }
    assert.deepEqual(authored, { ...NEUTRAL, ...EXPRESSION_DRAWINGS[expression] });
  }
});
test('the gaze policy also covers legacy poses and audio pauses, not just open-mouth speech', () => {
  assert.deepEqual(withUserGaze(), { px: 0, py: 0, spread: 0 });
  for (const scene of data)
    for (const take of Object.values(scene.variants)) {
      const sample = compileSpeechTimeline(
        bindPlanToAlignedAudio(scene.plan, take.timeline, take.phrases),
      );
      for (const time of [0, 200, take.timeline.durationMs / 2, take.timeline.durationMs])
        for (const playing of [false, true]) {
          const frame = sample.sample(time, playing);
          const direct = withUserGaze(frame.face);
          assert.deepEqual([direct.px, direct.py, direct.spread], [0, 0, 0]);
          assert.equal(direct.brow, frame.face.brow);
          assert.equal(direct.left, frame.face.left);
          assert.equal(direct.right, frame.face.right);
        }
    }
});
