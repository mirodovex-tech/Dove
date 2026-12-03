import { addDays, dayOfWeek, daysBetween, startOfWeek } from './dates.js';

/**
 * Pure functions for streaks and completion rates. Nothing here touches the
 * database, which keeps the rules easy to read and to test.
 */

export type Schedule =
  | { type: 'daily' }
  | { type: 'specific_days'; daysOfWeek: number[] }
  | { type: 'times_per_week'; targetPerWeek: number };

export type StreakUnit = 'days' | 'weeks';

export type StreakInfo = {
  currentStreak: number;
  longestStreak: number;
  streakUnit: StreakUnit;
};

export type RangeSummary = {
  completed: number;
  scheduled: number;
  /** Share of scheduled opportunities that were completed, from 0 to 1. */
  rate: number;
};

/** Whether the habit is meant to be done on `date`. */
export function isScheduledOn(schedule: Schedule, date: string): boolean {
  if (schedule.type === 'daily') return true;
  if (schedule.type === 'specific_days') return schedule.daysOfWeek.includes(dayOfWeek(date));
  // With a "N times per week" goal any day can count.
  return true;
}

/**
 * Streaks for habits tied to particular days.
 *
 * A streak is a run of consecutive *scheduled* days that were all completed;
 * days the habit is not scheduled on are simply skipped. Today is a grace day:
 * if it is scheduled but not done yet, it does not break the streak.
 */
function dailyStreaks(
  schedule: Schedule,
  completed: Set<string>,
  earliest: string,
  today: string,
): StreakInfo {
  let longestStreak = 0;
  let run = 0;
  for (let date = earliest; date <= today; date = addDays(date, 1)) {
    if (!isScheduledOn(schedule, date)) continue;
    if (completed.has(date)) {
      run += 1;
      longestStreak = Math.max(longestStreak, run);
    } else {
      run = 0;
    }
  }

  let currentStreak = 0;
  for (let date = today; date >= earliest; date = addDays(date, -1)) {
    if (!isScheduledOn(schedule, date)) continue;
    if (completed.has(date)) {
      currentStreak += 1;
    } else if (date !== today) {
      break;
    }
  }

  return { currentStreak, longestStreak, streakUnit: 'days' };
}

/**
 * Streaks for "N times per week" habits, counted in weeks.
 *
 * A week counts towards the streak when it contains at least `targetPerWeek`
 * check-ins. The current week is a grace week: until it reaches the target it
 * neither adds to nor breaks the streak.
 */
function weeklyStreaks(
  targetPerWeek: number,
  completed: Set<string>,
  earliest: string,
  today: string,
  weekStartsOn: number,
): StreakInfo {
  const perWeek = new Map<string, number>();
  for (const date of completed) {
    if (date > today) continue;
    const week = startOfWeek(date, weekStartsOn);
    perWeek.set(week, (perWeek.get(week) ?? 0) + 1);
  }
  const meetsTarget = (week: string) => (perWeek.get(week) ?? 0) >= targetPerWeek;

  const currentWeek = startOfWeek(today, weekStartsOn);
  const firstWeek = startOfWeek(earliest, weekStartsOn);

  let longestStreak = 0;
  let run = 0;
  for (let week = firstWeek; week <= currentWeek; week = addDays(week, 7)) {
    if (meetsTarget(week)) {
      run += 1;
      longestStreak = Math.max(longestStreak, run);
    } else {
      run = 0;
    }
  }

  let currentStreak = 0;
  for (let week = currentWeek; week >= firstWeek; week = addDays(week, -7)) {
    if (meetsTarget(week)) {
      currentStreak += 1;
    } else if (week !== currentWeek) {
      break;
    }
  }

  return { currentStreak, longestStreak, streakUnit: 'weeks' };
}

/**
 * Current and longest streak for a habit.
 *
 * `completedDates` is every date the habit was checked in on (any order);
 * `today` is the user's current date. The unit is days for daily and
 * specific-day habits, and weeks for "N times per week" habits.
 */
export function calculateStreaks(
  schedule: Schedule,
  completedDates: string[],
  today: string,
  weekStartsOn = 1,
): StreakInfo {
  const unit: StreakUnit = schedule.type === 'times_per_week' ? 'weeks' : 'days';
  if (completedDates.length === 0) {
    return { currentStreak: 0, longestStreak: 0, streakUnit: unit };
  }

  const completed = new Set(completedDates);
  const earliest = completedDates.reduce((min, date) => (date < min ? date : min));

  if (schedule.type === 'times_per_week') {
    return weeklyStreaks(schedule.targetPerWeek, completed, earliest, today, weekStartsOn);
  }
  return dailyStreaks(schedule, completed, earliest, today);
}

/**
 * How much of what was scheduled between `from` and `to` (inclusive) got done.
 *
 * For "N times per week" habits there are no fixed days, so the expectation is
 * `targetPerWeek` per 7 days of the range, and the rate is capped at 1.
 */
export function summarizeRange(
  schedule: Schedule,
  completedDates: string[],
  from: string,
  to: string,
): RangeSummary {
  const completed = new Set(completedDates);
  let completedCount = 0;

  if (schedule.type === 'times_per_week') {
    for (const date of completed) {
      if (date >= from && date <= to) completedCount += 1;
    }
    const scheduled = Math.round((schedule.targetPerWeek * (daysBetween(from, to) + 1)) / 7);
    return {
      completed: completedCount,
      scheduled,
      rate: scheduled === 0 ? 0 : roundRate(Math.min(1, completedCount / scheduled)),
    };
  }

  let scheduled = 0;
  for (let date = from; date <= to; date = addDays(date, 1)) {
    if (!isScheduledOn(schedule, date)) continue;
    scheduled += 1;
    if (completed.has(date)) completedCount += 1;
  }

  return {
    completed: completedCount,
    scheduled,
    rate: scheduled === 0 ? 0 : roundRate(completedCount / scheduled),
  };
}

function roundRate(value: number): number {
  return Math.round(value * 1000) / 1000;
}
