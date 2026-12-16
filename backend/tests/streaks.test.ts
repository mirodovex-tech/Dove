import { describe, expect, it } from 'vitest';
import { calculateStreaks, summarizeRange, type Schedule } from '../src/lib/streaks.js';

const daily: Schedule = { type: 'daily' };
const monWedFri: Schedule = { type: 'specific_days', daysOfWeek: [1, 3, 5] };
const twiceAWeek: Schedule = { type: 'times_per_week', targetPerWeek: 2 };

describe('calculateStreaks for daily habits', () => {
  const today = '2026-12-03';

  it('counts consecutive days up to and including today', () => {
    const dates = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];
    expect(calculateStreaks(daily, dates, today)).toEqual({
      currentStreak: 4,
      longestStreak: 4,
      streakUnit: 'days',
    });
  });

  it('does not break the streak until today is over', () => {
    const dates = ['2026-11-30', '2026-12-01', '2026-12-02'];
    expect(calculateStreaks(daily, dates, today).currentStreak).toBe(3);
  });

  it('breaks the streak on a missed day', () => {
    const dates = ['2026-11-28', '2026-11-29', '2026-12-01', '2026-12-02'];
    expect(calculateStreaks(daily, dates, today)).toEqual({
      currentStreak: 2,
      longestStreak: 2,
      streakUnit: 'days',
    });
  });

  it('remembers a longer streak from the past', () => {
    const dates = [
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-12-02',
    ];
    expect(calculateStreaks(daily, dates, today)).toEqual({
      currentStreak: 1,
      longestStreak: 5,
      streakUnit: 'days',
    });
  });

  it('returns zero for a habit with no check-ins', () => {
    expect(calculateStreaks(daily, [], today)).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      streakUnit: 'days',
    });
  });

  it('ignores check-ins after today', () => {
    const dates = ['2026-12-02', '2026-12-03', '2026-12-04'];
    expect(calculateStreaks(daily, dates, today).currentStreak).toBe(2);
  });
});

describe('calculateStreaks for specific-day habits', () => {
  // 2026-12-04 is a Friday; the previous scheduled days are Mon 11-30 and Wed 12-02.
  const today = '2026-12-04';

  it('skips days the habit is not scheduled on', () => {
    const dates = ['2026-11-30', '2026-12-02', '2026-12-04'];
    expect(calculateStreaks(monWedFri, dates, today)).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      streakUnit: 'days',
    });
  });

  it('treats today as a grace day', () => {
    const dates = ['2026-11-30', '2026-12-02'];
    expect(calculateStreaks(monWedFri, dates, today).currentStreak).toBe(2);
  });

  it('breaks when a scheduled day is missed', () => {
    // Monday 11-30 was done, but Wednesday 12-02 was missed, so the run of
    // two before it no longer counts towards the current streak.
    const dates = ['2026-11-23', '2026-11-25', '2026-11-30'];
    expect(calculateStreaks(monWedFri, dates, today)).toEqual({
      currentStreak: 0,
      longestStreak: 2,
      streakUnit: 'days',
    });
  });

  it('does not break on days the habit is not scheduled on', () => {
    // Thursday 12-03 is not a scheduled day, so it does not matter that it is missing.
    const dates = ['2026-11-30', '2026-12-02', '2026-12-04'];
    expect(calculateStreaks(monWedFri, dates, '2026-12-05').currentStreak).toBe(3);
  });
});

describe('calculateStreaks for times-per-week habits', () => {
  // 2026-12-03 is a Thursday. Weeks start on Monday.
  const today = '2026-12-03';

  it('counts consecutive weeks that met the target', () => {
    const dates = [
      '2026-11-17',
      '2026-11-19', // week of 11-16: 2 (met)
      '2026-11-24',
      '2026-11-26', // week of 11-23: 2 (met)
      '2026-11-30',
      '2026-12-02', // week of 11-30: 2 (met)
    ];
    expect(calculateStreaks(twiceAWeek, dates, today, 1)).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      streakUnit: 'weeks',
    });
  });

  it('gives the current week until it ends to reach the target', () => {
    const dates = [
      '2026-11-17',
      '2026-11-19',
      '2026-11-24',
      '2026-11-26',
      '2026-11-30', // only 1 so far this week
    ];
    expect(calculateStreaks(twiceAWeek, dates, today, 1).currentStreak).toBe(2);
  });

  it('breaks on a past week that missed the target', () => {
    const dates = [
      '2026-11-17',
      '2026-11-19',
      '2026-11-24', // week of 11-23: only 1 (missed)
      '2026-11-30',
      '2026-12-02',
    ];
    expect(calculateStreaks(twiceAWeek, dates, today, 1)).toEqual({
      currentStreak: 1,
      longestStreak: 1,
      streakUnit: 'weeks',
    });
  });

  it('respects a Sunday week start', () => {
    // With weeks starting Sunday, 11-29 (Sun) and 11-30 (Mon) share a week.
    const dates = ['2026-11-29', '2026-11-30'];
    expect(calculateStreaks(twiceAWeek, dates, today, 0).currentStreak).toBe(1);
    expect(calculateStreaks(twiceAWeek, dates, today, 1).currentStreak).toBe(0);
  });
});

describe('summarizeRange', () => {
  it('measures daily completion over the range', () => {
    const dates = ['2026-11-29', '2026-12-01', '2026-12-02'];
    expect(summarizeRange(daily, dates, '2026-11-29', '2026-12-03')).toEqual({
      completed: 3,
      scheduled: 5,
      rate: 0.6,
    });
  });

  it('only counts scheduled days for specific-day habits', () => {
    // 11-30 (Mon), 12-02 (Wed), 12-04 (Fri) are scheduled.
    const dates = ['2026-11-30', '2026-12-02'];
    expect(summarizeRange(monWedFri, dates, '2026-11-30', '2026-12-04')).toEqual({
      completed: 2,
      scheduled: 3,
      rate: 0.667,
    });
  });

  it('compares against the weekly target for times-per-week habits', () => {
    const dates = ['2026-11-30', '2026-12-02', '2026-12-03'];
    // 7 days at 2 per week = 2 expected; 3 completed is capped at a rate of 1.
    expect(summarizeRange(twiceAWeek, dates, '2026-11-30', '2026-12-06')).toEqual({
      completed: 3,
      scheduled: 2,
      rate: 1,
    });
  });

  it('ignores check-ins outside the range', () => {
    const dates = ['2026-11-01', '2026-12-02'];
    expect(summarizeRange(daily, dates, '2026-12-01', '2026-12-03')).toEqual({
      completed: 1,
      scheduled: 3,
      rate: 0.333,
    });
  });
});
