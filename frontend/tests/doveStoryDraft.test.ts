import test from 'node:test';
import assert from 'node:assert/strict';
import draft from '../src/data/doveStoryDraft.json';
import { storyDraftProgress } from '../src/lib/doveStoryDraft';

test('the main archive has a free beginning, twelve ordered chapters and a complete ending', () => {
  assert.equal(draft.chapters.length, 12);
  assert.equal(new Set(draft.chapters.map((c) => c.id)).size, 12);
  assert.equal(draft.chapters[0].tokens, 0);
  for (let i = 1; i < draft.chapters.length; i++)
    assert.ok(draft.chapters[i].tokens > draft.chapters[i - 1].tokens);
  assert.equal(storyDraftProgress(0).unlocked.length, 1);
  assert.equal(storyDraftProgress(299).fullyUnlocked, false);
  assert.equal(storyDraftProgress(300).fullyUnlocked, true);
});
test('each threshold unlocks the intended chapter without a spendable balance or paid rank', () => {
  for (const chapter of draft.chapters) {
    assert.ok(storyDraftProgress(chapter.tokens).unlocked.includes(chapter.id));
    if (chapter.tokens > 0)
      assert.ok(!storyDraftProgress(chapter.tokens - 1).unlocked.includes(chapter.id));
  }
  assert.equal(storyDraftProgress(300, 0).fullyUnlocked, true);
  assert.equal(storyDraftProgress(0, 5000, 11).unlocked.length, 1);
});
test('community revelations need both the shared milestone and personal spoiler floor', () => {
  for (const item of draft.community) {
    assert.ok(
      !storyDraftProgress(300, item.contributions - 1, 11).communityAvailable.includes(item.id),
    );
    assert.ok(
      !storyDraftProgress(
        300,
        item.contributions,
        item.afterChapter - 1,
      ).communityAvailable.includes(item.id),
    );
    assert.ok(
      storyDraftProgress(300, item.contributions, item.afterChapter).communityAvailable.includes(
        item.id,
      ),
    );
  }
});
test('story ranks are permanent token thresholds, and malformed preview input cannot unlock content', () => {
  assert.equal(storyDraftProgress(0).rank.name, 'Flicker');
  assert.equal(storyDraftProgress(300).rank.name, 'Origin Keeper');
  for (const earned of [NaN, Infinity, -20]) assert.equal(storyDraftProgress(earned).earned, 0);
  assert.equal(storyDraftProgress(35.9).rank.name, 'Thread Keeper');
});
