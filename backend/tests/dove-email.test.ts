import { describe, expect, it } from 'vitest';
import {
  draftDoveEmail,
  emailDedupeKey,
  validateDraft,
  type EmailUserContext,
} from '../src/integrations/email/dove-email.js';

const ctx: EmailUserContext = {
  email: 'miro@example.org',
  firstName: 'Miro',
  timezone: 'Africa/Lusaka',
  habitNames: ['Morning run', 'Read 20 pages', 'Stretch'],
  completedToday: ['Morning run'],
  openToday: ['Read 20 pages', 'Stretch'],
  topStreak: { name: 'Morning run', streak: 12 },
  consistency7d: 78,
};

describe('draftDoveEmail', () => {
  it('names the specific habit when only one is open', () => {
    const d = draftDoveEmail('habit_reminder', { ...ctx, openToday: ['Read 20 pages'] })!;
    expect(d.subject).toContain('Read 20 pages');
    expect(d.text).toContain('Read 20 pages');
  });

  it('counts instead of listing when several are open, but still names them in the body', () => {
    const d = draftDoveEmail('habit_reminder', ctx)!;
    expect(d.subject).toBe('2 habits still open today');
    expect(d.text).toContain('Read 20 pages');
    expect(d.text).toContain('Stretch');
  });

  it('stays silent when there is nothing to remind about', () => {
    expect(draftDoveEmail('habit_reminder', { ...ctx, openToday: [] })).toBeNull();
  });

  it('protects a real streak but does not nag about a short one', () => {
    const strong = draftDoveEmail('streak_risk', ctx)!;
    expect(strong.subject).toContain('12 days');
    const weak = draftDoveEmail('streak_risk', {
      ...ctx,
      topStreak: { name: 'Stretch', streak: 2 },
    });
    expect(weak).toBeNull();
  });

  it('does not guilt someone who just missed a day', () => {
    expect(draftDoveEmail('comeback', { ...ctx, daysSinceLastCheckIn: 1 })).toBeNull();
    expect(draftDoveEmail('comeback', { ...ctx, daysSinceLastCheckIn: 5 })).not.toBeNull();
  });

  it('celebrates a clean sheet rather than reporting a ratio', () => {
    const d = draftDoveEmail('daily_summary', {
      ...ctx,
      completedToday: ['Morning run', 'Read 20 pages'],
      openToday: [],
    })!;
    expect(d.subject.toLowerCase()).toContain('clean sheet');
  });

  it('always produces a plain-text part', () => {
    for (const kind of ['habit_reminder', 'daily_summary', 'weekly_review'] as const) {
      const d = draftDoveEmail(kind, ctx);
      expect(d?.text.length, kind).toBeGreaterThan(40);
    }
  });

  it('passes its own safety validator for every kind', () => {
    for (const kind of [
      'habit_reminder',
      'streak_risk',
      'daily_summary',
      'weekly_review',
    ] as const) {
      const d = draftDoveEmail(kind, ctx);
      expect(d, kind).not.toBeNull();
      expect(validateDraft(d!), kind).toEqual([]);
    }
  });

  it('carries a one-click unsubscribe header and link', () => {
    const d = draftDoveEmail('habit_reminder', ctx)!;
    expect(d.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(d.html).toContain('Unsubscribe in one click');
    expect(d.text).toContain('Unsubscribe');
  });

  it('refuses to build a subject that could inject headers', () => {
    const d = draftDoveEmail('comeback', {
      ...ctx,
      firstName: 'Miro\r\nBcc: victim@example.com',
      daysSinceLastCheckIn: 9,
    })!;
    expect(d.subject).not.toContain('\r');
    expect(d.subject).not.toContain('\n');
    expect(validateDraft(d)).toEqual([]);
  });

  it('gives the same dedupe key for the same day, different for another kind', () => {
    const a = emailDedupeKey('habit_reminder', 'Miro@Example.org', '2026-12-11');
    const b = emailDedupeKey('habit_reminder', 'miro@example.org', '2026-12-11');
    const c = emailDedupeKey('daily_summary', 'miro@example.org', '2026-12-11');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
