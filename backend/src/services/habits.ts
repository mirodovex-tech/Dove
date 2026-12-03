import { and, eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { checkins, habits, type HabitRow } from '../db/schema.js';
import { addDays } from '../lib/dates.js';
import { notFound } from '../lib/errors.js';
import { calculateStreaks, summarizeRange, type Schedule } from '../lib/streaks.js';
import type { AuthUser } from '../types.js';

/** Splits a schedule into the columns it is stored in. */
export function toScheduleColumns(schedule: Schedule) {
  return {
    scheduleType: schedule.type,
    daysOfWeek:
      schedule.type === 'specific_days' ? [...schedule.daysOfWeek].sort((a, b) => a - b) : [],
    targetPerWeek: schedule.type === 'times_per_week' ? schedule.targetPerWeek : null,
  };
}

export function toSchedule(row: HabitRow): Schedule {
  if (row.scheduleType === 'specific_days') {
    return { type: 'specific_days', daysOfWeek: row.daysOfWeek };
  }
  if (row.scheduleType === 'times_per_week') {
    return { type: 'times_per_week', targetPerWeek: row.targetPerWeek ?? 1 };
  }
  return { type: 'daily' };
}

/** The habit as the API returns it (database column names translated). */
export function toHabitResponse(row: HabitRow) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    color: row.color,
    icon: row.icon,
    schedule: toSchedule(row),
    reminderTime: row.reminderTime,
    archived: row.archivedAt !== null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Streaks and completion for a habit.
 *
 * @param completedDates every date the habit was checked in on
 * @param today the user's current date
 * @param windowDays length of the completion-rate window, ending today
 */
export function buildStats(
  row: HabitRow,
  completedDates: string[],
  today: string,
  user: AuthUser,
  windowDays = 30,
) {
  const schedule = toSchedule(row);
  const streaks = calculateStreaks(schedule, completedDates, today, user.weekStartsOn);
  const range = summarizeRange(schedule, completedDates, addDays(today, -(windowDays - 1)), today);

  return {
    completedToday: completedDates.includes(today),
    currentStreak: streaks.currentStreak,
    longestStreak: streaks.longestStreak,
    streakUnit: streaks.streakUnit,
    totalCheckins: completedDates.length,
    range: { days: windowDays, ...range },
  };
}

/** Every check-in date for one habit. */
export function getCheckinDates(db: AppDatabase, userId: string, habitId: string): string[] {
  return db
    .select({ date: checkins.date })
    .from(checkins)
    .where(and(eq(checkins.userId, userId), eq(checkins.habitId, habitId)))
    .all()
    .map((row) => row.date);
}

/** Check-in dates for all of a user's habits, grouped by habit id. */
export function getCheckinDatesByHabit(db: AppDatabase, userId: string): Map<string, string[]> {
  const rows = db
    .select({ habitId: checkins.habitId, date: checkins.date })
    .from(checkins)
    .where(eq(checkins.userId, userId))
    .all();

  const byHabit = new Map<string, string[]>();
  for (const row of rows) {
    const dates = byHabit.get(row.habitId);
    if (dates) {
      dates.push(row.date);
    } else {
      byHabit.set(row.habitId, [row.date]);
    }
  }
  return byHabit;
}

/**
 * Fetches a habit that belongs to the user. A habit owned by someone else is
 * reported as "not found" so the API does not reveal that it exists.
 */
export function getOwnedHabit(db: AppDatabase, userId: string, habitId: string): HabitRow {
  const habit = db
    .select()
    .from(habits)
    .where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
    .get();

  if (!habit) {
    throw notFound('Habit not found', 'HABIT_NOT_FOUND');
  }
  return habit;
}
