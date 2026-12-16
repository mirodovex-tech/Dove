import draft from '../data/doveStoryDraft.json';

/** Creator-preview arithmetic only. Production eligibility must come from verified server ledger state. */
export function storyDraftProgress(earnedInput: number, communityInput = 0, readThrough = -1) {
  const earned = Number.isFinite(earnedInput) ? Math.max(0, Math.floor(earnedInput)) : 0;
  const community = Number.isFinite(communityInput) ? Math.max(0, Math.floor(communityInput)) : 0;
  const rank = [...draft.ranks].reverse().find((r) => earned >= r.tokens) ?? draft.ranks[0];
  const unlocked = draft.chapters.filter((c) => earned >= c.tokens).map((c) => c.id);
  const next = draft.chapters.find((c) => earned < c.tokens) ?? null;
  return {
    earned,
    community,
    rank,
    unlocked,
    next,
    communityAvailable: draft.community
      .filter((c) => community >= c.contributions && readThrough >= c.afterChapter)
      .map((c) => c.id),
    fullyUnlocked: unlocked.length === draft.chapters.length,
  };
}
