import { describe, expect, it } from 'vitest';
import {
  isLiveDataQuestion,
  matchFastIntent,
  normalizeMessage,
} from '../src/integrations/ai/fast-intent.js';
import {
  ATTITUDE_PRESETS,
  attitudeLabel,
  attitudePromptFragment,
  blendAttitude,
  normalizeAttitude,
  validateAttitude,
} from '../src/integrations/ai/attitude.js';
import { buildCannedReply } from '../src/integrations/ai/canned-replies.js';

const ctx = {
  firstName: 'Miro',
  totalHabits: 5,
  completedToday: 2,
  attitude: ATTITUDE_PRESETS.default,
};

const habits = [
  { name: 'Morning run', completedToday: true, currentStreak: 4 },
  { name: 'Read 20 pages', completedToday: false, currentStreak: 0 },
];

describe('normalizeMessage', () => {
  it('strips politeness so the matcher sees the verb', () => {
    expect(normalizeMessage('Please could you show my habits')).toBe('show my habits');
  });

  it('fixes common misspellings', () => {
    expect(normalizeMessage('i need habbit help')).toContain('habit');
    expect(normalizeMessage('my consistancy score')).toContain('consistency');
  });

  it('lowercases and collapses whitespace', () => {
    expect(normalizeMessage('  SHOW   My   HABITS  ')).toBe('show my habits');
  });
});

describe('matchFastIntent', () => {
  const cases: Array<[string, string]> = [
    ['hi', 'greeting'],
    ['Hello Dove', 'greeting'],
    ['good morning', 'greeting'],
    ['how are you', 'greeting'],
    ['thanks', 'thanks'],
    ['thank you so much', 'thanks'],
    ['bye', 'goodbye'],
    ['show my habits', 'list_habits'],
    ['what are my habits', 'list_habits'],
    ['list habits', 'list_habits'],
    ['what should I do today', 'list_habits'],
    ['how many habits do I have', 'count_habits'],
    ['my consistency score', 'consistency'],
    ['how am i doing', 'consistency'],
    ['what can you do', 'capabilities'],
    ['who made you', 'who_made_you'],
    ['yes', 'affirm'],
    ['no', 'deny'],
  ];

  it.each(cases)('maps %j to %s', (message, expected) => {
    expect(matchFastIntent(message)?.intent).toBe(expected);
  });

  it('refuses to swallow questions that need live data', () => {
    for (const q of [
      'what is the weather like today',
      'bitcoin price',
      'who won the match',
      'show my habits for tomorrow',
      'what happened yesterday',
    ]) {
      expect(matchFastIntent(q), q).toBeNull();
      expect(isLiveDataQuestion(q), q).toBe(true);
    }
  });

  it('returns null for genuinely open questions', () => {
    for (const q of [
      'explain how compound interest works',
      'help me plan a trip to Lusaka',
      'why do I keep skipping my evening habit',
      'write an email to my landlord about the leak',
    ]) {
      expect(matchFastIntent(q), q).toBeNull();
    }
  });

  it('ignores very long messages', () => {
    expect(matchFastIntent('hi '.repeat(100))).toBeNull();
  });
});

describe('canned replies', () => {
  it('greets personally without an unsolicited habit audit', () => {
    const r = buildCannedReply('greeting', ctx);
    expect(r?.cards[0].title).toContain('Miro');
    expect(r?.cards[0].body).toContain('all welcome');
    expect(r?.cards[0].body).not.toContain('Miro');
    expect(r?.cards[0].body).not.toContain('2 of 5');
    expect(r?.delivery).toMatchObject({ mode: 'conversational', expression: 'happy' });
  });

  it('does not turn a social hello into an unsolicited completion report', () => {
    const r = buildCannedReply('greeting', { ...ctx, completedToday: 5 });
    expect(r?.bubble_mood).toBe('encouraging');
    expect(r?.cards[0].body).toBe(buildCannedReply('greeting', ctx)?.cards[0].body);
    // A requested habit list still celebrates completed work.
    expect(
      buildCannedReply(
        'list_habits',
        ctx,
        habits.map((h) => ({ ...h, completedToday: true })),
      )?.bubble_mood,
    ).toBe('celebratory');
  });

  it('welcomes a brand new user without inventing habits or pressuring setup', () => {
    const r = buildCannedReply('greeting', { ...ctx, totalHabits: 0, completedToday: 0 });
    expect(r?.cards[0].body).not.toContain('0 of 0');
    expect(r?.cards[0].body).toContain('What is on your mind?');
    expect(r?.quick_replies).toContain('Just chatting');
  });

  it('lists habits as items, done ones ticked', () => {
    const r = buildCannedReply('list_habits', ctx, habits);
    // The reply leads with a spoken line, then the checklist itself.
    const checklist = r?.cards.find((c) => c.type === 'task_checklist');
    expect(checklist?.items).toEqual(['✓ Morning run', '○ Read 20 pages']);
    expect(checklist?.body).toContain('1 of 2 done');
  });

  it('gives the habit list something to say out loud', () => {
    const r = buildCannedReply('list_habits', ctx, habits);
    const spoken = r?.cards.find((c) => c.type === 'dove_message');
    expect(spoken).toBeTruthy();
    expect(spoken?.body.length ?? 0).toBeGreaterThan(10);
  });

  it('never produces an empty reply shape', () => {
    for (const intent of [
      'greeting',
      'thanks',
      'goodbye',
      'list_habits',
      'count_habits',
      'consistency',
      'capabilities',
      'who_made_you',
      'help',
      'affirm',
      'deny',
    ] as const) {
      const r = buildCannedReply(intent, ctx, habits, { consistency7d: 72 });
      expect(r, intent).not.toBeNull();
      expect(r!.cards.length, intent).toBeGreaterThan(0);
      expect(
        r!.cards.some((c) => c.type === 'dove_message'),
        intent,
      ).toBe(true);
      if (intent === 'thanks' || intent === 'goodbye') expect(r!.quick_replies, intent).toEqual([]);
      else expect(r!.quick_replies.length, intent).toBeGreaterThanOrEqual(2);
    }
  });

  it('returns null for unsupported intent so the caller falls back to a model', () => {
    expect(buildCannedReply('unsupported', ctx)).toBeNull();
  });
});

describe('attitude', () => {
  it('fills missing traits from the default so partial input is safe', () => {
    const a = normalizeAttitude({ warmth: 100 });
    expect(a.warmth).toBe(100);
    expect(a.directness).toBe(ATTITUDE_PRESETS.default.directness);
  });

  it('clamps out-of-range values', () => {
    const a = normalizeAttitude({ warmth: -50, directness: 900 });
    expect(a.warmth).toBe(0);
    expect(a.directness).toBe(100);
  });

  it('names the presets the way a person would', () => {
    expect(attitudeLabel(ATTITUDE_PRESETS.no_nonsense)).toBe('No-nonsense');
    expect(attitudeLabel(ATTITUDE_PRESETS.executive)).toBe('Executive');
    expect(attitudeLabel(ATTITUDE_PRESETS.friend)).toBe('Friendly');
  });

  it('produces a short prompt fragment, not a paragraph', () => {
    const frag = attitudePromptFragment(ATTITUDE_PRESETS.coach);
    expect(frag.split('\n').length).toBeLessThanOrEqual(6);
    expect(frag).toContain('SPEAKING STYLE');
  });

  it('blends toward the override', () => {
    const a = ATTITUDE_PRESETS.executive;
    const b = ATTITUDE_PRESETS.friend;
    const mid = blendAttitude(a, b, 0.5);
    expect(mid.warmth).toBeGreaterThan(a.warmth);
    expect(mid.warmth).toBeLessThan(b.warmth);
  });

  it('blocks profiles that would make Dove unpleasant', () => {
    const bad = normalizeAttitude({ warmth: 0, directness: 100 });
    expect(validateAttitude(bad).length).toBeGreaterThan(0);
  });
});

describe('$0 lane reachability', () => {
  // Regression: the matcher was made a hard gate, so state-changing intents it
  // deliberately never matches (check-offs, undo, batch complete) fell through
  // to a paid model call. The matcher must stay advisory.
  const stubAi = (calls: { count: number }) => ({
    model: 'stub',
    async chat() {
      calls.count += 1;
      return {
        message: {
          role: 'assistant' as const,
          content:
            '{"bubble_mood":"focused","cards":[{"type":"dove_message","title":"x","body":"y","items":null,"video_query":null,"action_label":null}],"quick_replies":["a","b"]}',
          toolCalls: [],
        },
        usage: null,
      };
    },
    async generateObject(): Promise<never> {
      throw new Error('model should not be called for a $0 reply');
    },
  });

  it('still resolves check-offs locally after the matcher returns null', async () => {
    const { createTestApp, createTestHabit, registerTestUser, request } = await import(
      './helpers.js'
    );
    const calls = { count: 0 };
    const { app } = await createTestApp({ ai: stubAi(calls) as never });
    const { token } = await registerTestUser(app, { email: `checkoff-${Date.now()}@example.com` });
    await createTestHabit(app, token, { name: 'Deep Work' });

    const res = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'mark Deep Work done', history: [] },
    });
    expect(res.status).toBe(200);
    const body = res.body as { actions: Array<{ tool: string }> };
    expect(body.actions.some((a) => a.tool === 'log_checkin')).toBe(true);
    expect(calls.count).toBe(0);
  });

  it('sends a future-dated check-in to the model instead of guessing', async () => {
    const { mentionsFutureDate } = await import('../src/integrations/ai/fast-intent.js');
    expect(mentionsFutureDate('Log my reading for tomorrow')).toBe(true);
    expect(mentionsFutureDate('mark Deep Work done')).toBe(false);
    expect(mentionsFutureDate('I ran this morning')).toBe(false);
  });

  it('resolves a batch complete locally', async () => {
    const { createTestApp, createTestHabit, registerTestUser, request } = await import(
      './helpers.js'
    );
    const calls = { count: 0 };
    const { app } = await createTestApp({ ai: stubAi(calls) as never });
    const { token } = await registerTestUser(app, { email: `batch-${Date.now()}@example.com` });
    await createTestHabit(app, token, { name: 'Deep Work' });

    const res = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'complete all today', history: [] },
    });
    expect(res.status).toBe(200);
    const body = res.body as { bubble_mood: string; actions: Array<{ tool: string }> };
    expect(body.actions[0]?.tool).toBe('batch_checkin');
    expect(body.bubble_mood).toBe('celebratory');
    expect(calls.count).toBe(0);
  });
});
