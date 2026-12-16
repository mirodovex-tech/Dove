import { describe, it, expect } from 'vitest';
import { DOVE_ORIGIN_INTRO, DOVE_ORIGIN_SEED } from '../src/integrations/ai/story-seed.js';
import { DOVE_CHARACTER } from '../src/integrations/ai/persona.js';
import { buildDovePrompt, modelDoveReplySchema } from '../src/integrations/ai/dove.js';
import { whoMadeYouReply } from '../src/integrations/ai/canned-replies.js';

describe('user-approved origin seed', () => {
  it('uses the creator and phone-world seed consistently without a fabricated group identity', () => {
    const reply = whoMadeYouReply();
    expect(modelDoveReplySchema.safeParse(reply).success).toBe(true);
    expect(reply.cards[0].body).toBe(DOVE_ORIGIN_INTRO);
    expect(reply.cards[0].body).toContain('My creator');
    expect(reply.cards[0].body).toContain('In my story');
    expect(reply.cards[0].body).toContain('Play Store');
    expect(reply.cards[0].body).not.toContain('group of friends');
  });
  it('includes the origin in every role but does not grant unimplemented actions or spoiler knowledge', () => {
    expect(DOVE_CHARACTER).toContain(DOVE_ORIGIN_SEED);
    for (const primaryMode of ['chat', 'coach', 'business', 'secretary']) {
      const prompt = buildDovePrompt({
        today: '2026-12-03',
        weekday: 4,
        weekStartsOn: 1,
        firstName: null,
        hasHabits: false,
        primaryMode,
      });
      expect(prompt).toContain(DOVE_ORIGIN_SEED);
      expect(prompt).not.toContain('made by a group of friends');
      expect(prompt).toContain('No chapter state is supplied here');
      expect(prompt).toContain('not a claim of sentience');
    }
  });
});
