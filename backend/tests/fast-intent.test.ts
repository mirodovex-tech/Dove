import { describe, expect, it } from 'vitest';
import { isLiveDataQuestion, matchFastIntent, normalizeMessage } from '../src/integrations/ai/fast-intent.js';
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
  it('greets with real habit numbers', () => {
    const r = buildCannedReply('greeting', ctx);
    expect(r?.cards[0].body).toContain('2 of 5');
    expect(r?.cards[0].body).toContain('Miro');
  });

  it('celebrates a cleared list instead of nagging', () => {
    const r = buildCannedReply('greeting', { ...ctx, completedToday: 5 });
    expect(r?.bubble_mood).toBe('celebratory');
    expect(r?.cards[0].body).toContain('Everything on today');
  });

  it('handles a brand new user without an empty-sounding greeting', () => {
    const r = buildCannedReply('greeting', { ...ctx, totalHabits: 0, completedToday: 0 });
    expect(r?.cards[0].body).not.toContain('0 of 0');
    expect(r?.cards[0].body).toContain('empty');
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
    for (const intent of ['greeting', 'thanks', 'goodbye', 'list_habits', 'count_habits',
      'consistency', 'capabilities', 'who_made_you', 'help', 'affirm', 'deny'] as const) {
      const r = buildCannedReply(intent, ctx, habits, { consistency7d: 72 });
      expect(r, intent).not.toBeNull();
      expect(r!.cards.length, intent).toBeGreaterThan(0);
      expect(r!.cards.some((c) => c.type === 'dove_message'), intent).toBe(true);
      expect(r!.quick_replies.length, intent).toBeGreaterThanOrEqual(2);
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
