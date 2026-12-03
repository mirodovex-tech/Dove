import {
  addDays,
  dayOfMonth,
  dayOfWeek,
  daysBetween,
  daysInMonthForDate,
  startOfWeek,
} from './dates.js';

/**
 * Pure functions for streaks and completion rates. Nothing here touches the
 * database, which keeps the rules easy to read and to test.
 */

export type Schedule =
  | { type: 'daily' }
  | { type: 'specific_days'; daysOfWeek: number[] }
  | { type: 'times_per_week'; targetPerWeek: number }
  | { type: 'every_n_days'; intervalDays: number }
  | { type: 'monthly'; dayOfMonth: number };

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

export type ScheduleOptions = {
  startDate?: string | null;
  endDate?: string | null;
  /** Anchor date for `every_n_days` when `startDate` is not set (e.g. habit creation date). */
  anchorDate?: string | null;
  /** Optional vacation window that excuses scheduled days without breaking streaks. */
  vacationStart?: string | null;
  vacationEnd?: string | null;
  /** Dates explicitly marked frozen (Streak Freeze). */
  frozenDates?: Set<string>;
};

export function isOnVacation(
  date: string,
  vacationStart?: string | null,
  vacationEnd?: string | null,
): boolean {
  if (!vacationStart && !vacationEnd) return false;
  if (vacationStart && vacationEnd) {
    return date >= vacationStart && date <= vacationEnd;
  }
  if (vacationStart) return date >= vacationStart;
  return Boolean(vacationEnd && date <= vacationEnd);
}

/** Whether the habit is meant to be done on `date`. */
export function isScheduledOn(
  schedule: Schedule,
  date: string,
  options?: Pick<ScheduleOptions, 'startDate' | 'endDate' | 'anchorDate'>,
): boolean {
  if (options?.startDate && date < options.startDate) return false;
  if (options?.endDate && date > options.endDate) return false;

  if (schedule.type === 'daily') return true;
  if (schedule.type === 'specific_days') return schedule.daysOfWeek.includes(dayOfWeek(date));
  if (schedule.type === 'every_n_days') {
    const interval = Math.max(1, schedule.intervalDays);
    const anchor = options?.startDate ?? options?.anchorDate ?? date;
    const diff = daysBetween(anchor, date);
    return diff >= 0 && diff % interval === 0;
  }
  if (schedule.type === 'monthly') {
    const targetDay = Math.min(Math.max(1, schedule.dayOfMonth), daysInMonthForDate(date));
    return dayOfMonth(date) === targetDay;
  }
  // With a "N times per week" goal any day can count.
  return true;
}

/**
 * Streaks for habits tied to particular days.
 *
 * A streak is a run of consecutive *scheduled* days that were all completed;
 * days the habit is not scheduled on, vacation days, and frozen days are
 * skipped without breaking the streak. Today is a grace day: if it is
 * scheduled but not done yet, it does not break the streak.
 */
function dailyStreaks(
  schedule: Schedule,
  completed: Set<string>,
  earliest: string,
  today: string,
  options?: ScheduleOptions,
): StreakInfo {
  const isProtected = (date: string) =>
    Boolean(options?.frozenDates?.has(date)) ||
    isOnVacation(date, options?.vacationStart, options?.vacationEnd);

  let longestStreak = 0;
  let run = 0;
  for (let date = earliest; date <= today; date = addDays(date, 1)) {
    if (!isScheduledOn(schedule, date, options)) continue;
    if (completed.has(date)) {
      run += 1;
      longestStreak = Math.max(longestStreak, run);
    } else if (!isProtected(date)) {
      run = 0;
    }
  }

  let currentStreak = 0;
  for (let date = today; date >= earliest; date = addDays(date, -1)) {
    if (!isScheduledOn(schedule, date, options)) continue;
    if (completed.has(date)) {
      currentStreak += 1;
    } else if (isProtected(date)) {
      continue;
    } else if (date !== today) {
      break;
    }
  }

  return { currentStreak, longestStreak, streakUnit: 'days' };
}

/**
 * Streaks for "N times per week" habits, counted in weeks.
 */
function weeklyStreaks(
  targetPerWeek: number,
  completed: Set<string>,
  earliest: string,
  today: string,
  weekStartsOn: number,
  options?: ScheduleOptions,
): StreakInfo {
  const perWeek = new Map<string, number>();
  for (const date of completed) {
    if (date > today) continue;
    const week = startOfWeek(date, weekStartsOn);
    perWeek.set(week, (perWeek.get(week) ?? 0) + 1);
  }
  const meetsTarget = (week: string) => (perWeek.get(week) ?? 0) >= targetPerWeek;
  const isProtectedWeek = (week: string) => {
    for (let i = 0; i < 7; i += 1) {
      const d = addDays(week, i);
      if (
        options?.frozenDates?.has(d) ||
        isOnVacation(d, options?.vacationStart, options?.vacationEnd)
      ) {
        return true;
      }
    }
    return false;
  };

  const currentWeek = startOfWeek(today, weekStartsOn);
  const firstWeek = startOfWeek(earliest, weekStartsOn);

  let longestStreak = 0;
  let run = 0;
  for (let week = firstWeek; week <= currentWeek; week = addDays(week, 7)) {
    if (meetsTarget(week)) {
      run += 1;
      longestStreak = Math.max(longestStreak, run);
    } else if (!isProtectedWeek(week)) {
      run = 0;
    }
  }

  let currentStreak = 0;
  for (let week = currentWeek; week >= firstWeek; week = addDays(week, -7)) {
    if (meetsTarget(week)) {
      currentStreak += 1;
    } else if (isProtectedWeek(week)) {
      continue;
    } else if (week !== currentWeek) {
      break;
    }
  }

  return { currentStreak, longestStreak, streakUnit: 'weeks' };
}

/**
 * Current and longest streak for a habit.
 */
export function calculateStreaks(
  schedule: Schedule,
  completedDates: string[],
  today: string,
  weekStartsOn = 1,
  options?: ScheduleOptions,
): StreakInfo {
  const unit: StreakUnit = schedule.type === 'times_per_week' ? 'weeks' : 'days';
  if (completedDates.length === 0) {
    return { currentStreak: 0, longestStreak: 0, streakUnit: unit };
  }

  const completed = new Set(completedDates);
  const earliest = completedDates.reduce((min, date) => (date < min ? date : min));

  if (schedule.type === 'times_per_week') {
    return weeklyStreaks(schedule.targetPerWeek, completed, earliest, today, weekStartsOn, options);
  }
  return dailyStreaks(schedule, completed, earliest, today, options);
}

/**
 * How much of what was scheduled between `from` and `to` (inclusive) got done.
 */
export function summarizeRange(
  schedule: Schedule,
  completedDates: string[],
  from: string,
  to: string,
  options?: ScheduleOptions,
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
    if (!isScheduledOn(schedule, date, options)) continue;
    if (
      options?.frozenDates?.has(date) ||
      isOnVacation(date, options?.vacationStart, options?.vacationEnd)
    ) {
      continue;
    }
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
