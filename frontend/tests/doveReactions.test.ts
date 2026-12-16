import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOVE_REACTIONS,
  parseReaction,
  reactionGeometry,
  sampleReaction,
} from '../src/lib/doveReactions';
import { parseResponsePlan } from '../src/lib/dovePerformance';
import scenes from '../src/data/doveMoments.json';
test('reaction cues accept only the explicit vocabulary and missing cues remain backward compatible', () => {
  for (const id of DOVE_REACTIONS) assert.equal(parseReaction(id), id);
  assert.equal(parseReaction(undefined), 'none');
  for (const bad of ['__proto__', 'javascript:alert(1)', {}, null, 3])
    assert.throws(() => parseReaction(bad));
  assert.throws(() => parseResponsePlan({ ...scenes[0].plan, reaction: 'random' }));
  assert.equal(parseResponsePlan({ ...scenes[0].plan, reaction: 'boss' }).reaction, 'boss');
});
test('one media clock produces deterministic entrance, hold and exit without floating transforms', () => {
  for (const id of DOVE_REACTIONS) {
    for (const ms of [0, 100, 420, 700, 1500, 3000, 6500])
      assert.deepEqual(sampleReaction(id, ms), sampleReaction(id, ms));
    assert.equal(sampleReaction(id, 7000).opacity, 0);
  }
  assert.equal(sampleReaction('smart_glasses', 0).opacity, 0);
  assert.equal(sampleReaction('smart_glasses', 500).opacity, 1);
  assert.equal(sampleReaction('confetti', 2700).opacity, 0);
  assert.equal(sampleReaction('boss', 900, 6200, true).nod, 0);
  assert.equal(sampleReaction('boss', 900, 6200, true).glint, 0);
  assert.equal(sampleReaction('boss', NaN).opacity, 0);
  assert.equal(sampleReaction('boss', 200, 0).opacity, 0);
});
test('accessory transform exactly matches scene geometry across viewport, tilt and head scale', () => {
  for (const [w, h] of [
    [320, 850],
    [390, 480],
    [1440, 850],
    [600, 600],
  ])
    for (const f of [0.94, 1.25, 1.5])
      for (const scale of [0.9, 1, 1.1]) {
        const u = (Math.min(w, h) / 1080) * 1.1,
          g = reactionGeometry(w, h, f, scale, 7);
        assert.equal(g.x, w / 2);
        assert.equal(g.y, h / 2 - 20 * u);
        assert.equal(g.scale, 2.6 * u * f * scale);
        assert.equal(g.tilt, 7);
      }
});

test('banter changes acting dials but never invents mouth or speech timing', async () => {
  const { reactionActing, fullScreenReactionSize } = await import('../src/lib/doveReactions');
  const wink = reactionActing('knowing_wink', 950, 6200, false);
  assert.ok(wink.wink > 0.9);
  assert.equal(wink.brow, 0);
  assert.equal(Object.hasOwn(wink, 'mouth'), false);
  assert.equal(reactionActing('knowing_wink', 950, 6200, true).wink, 0);
  assert.ok(reactionActing('raised_brow', 950, 6200, false).brow > 10);
  assert.ok(reactionActing('playful_challenge', 950, 6200, false).tilt < 0);
  for (const [w, h] of [
    [320, 850],
    [390, 480],
    [1280, 850],
    [850, 390],
  ]) {
    const size = fullScreenReactionSize(w, h),
      g = reactionGeometry(w, h, size, 1, 0);
    assert.ok(g.x - 145 * g.scale >= 13);
    assert.ok(g.x + 145 * g.scale <= w - 13);
    assert.ok(g.y - 205 * g.scale >= 13);
    assert.ok(g.y + 205 * g.scale <= h - 13);
  }
});

test('frontend and backend reaction vocabularies cannot silently drift', async () => {
  const { DOVE_REACTIONS: server } = await import('../../backend/src/integrations/ai/persona');
  assert.deepEqual([...DOVE_REACTIONS], [...server]);
});
