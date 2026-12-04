import { and, eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { checkins, habits, type HabitRow } from '../db/schema.js';
import { addDays } from '../lib/dates.js';
import { notFound } from '../lib/errors.js';
import { calculateStreaks, summarizeRange, type Schedule } from '../lib/streaks.js';
import type { AuthUser } from '../types.js';

export type CheckinBucket = {
  completedDates: string[];
  frozenDates: Set<string>;
};

/** Splits a schedule into the columns it is stored in. */
export function toScheduleColumns(schedule: Schedule) {
  return {
    scheduleType: schedule.type,
    daysOfWeek:
      schedule.type === 'specific_days' ? [...schedule.daysOfWeek].sort((a, b) => a - b) : [],
    targetPerWeek: schedule.type === 'times_per_week' ? schedule.targetPerWeek : null,
    intervalDays: schedule.type === 'every_n_days' ? schedule.intervalDays : null,
    dayOfMonth: schedule.type === 'monthly' ? schedule.dayOfMonth : null,
  };
}

export function toSchedule(row: HabitRow): Schedule {
  if (row.scheduleType === 'specific_days') {
    return { type: 'specific_days', daysOfWeek: row.daysOfWeek };
  }
  if (row.scheduleType === 'times_per_week') {
    return { type: 'times_per_week', targetPerWeek: row.targetPerWeek ?? 1 };
  }
  if (row.scheduleType === 'every_n_days') {
    return { type: 'every_n_days', intervalDays: row.intervalDays ?? 2 };
  }
  if (row.scheduleType === 'monthly') {
    return { type: 'monthly', dayOfMonth: row.dayOfMonth ?? 1 };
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
    startDate: row.startDate ?? null,
    endDate: row.endDate ?? null,
    startTime: row.startTime ?? null,
    durationMinutes: row.durationMinutes ?? null,
    timeOfDay: (row.timeOfDay as 'morning' | 'afternoon' | 'evening' | 'anytime' | null) ?? null,
    energyLevel: (row.energyLevel as 'low' | 'medium' | 'deep' | null) ?? null,
    stackedAfterHabitId: row.stackedAfterHabitId ?? null,
    targetValue: row.targetValue ?? null,
    targetUnit: row.targetUnit ?? null,
    minimumLabel: row.minimumLabel ?? null,
    reminderTime: row.reminderTime,
    archived: row.archivedAt !== null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Streaks and completion for a habit.
 */
export function buildStats(
  row: HabitRow,
  completedOrBucket: string[] | CheckinBucket,
  today: string,
  user: AuthUser,
  windowDays = 30,
) {
  const bucket: CheckinBucket = Array.isArray(completedOrBucket)
    ? { completedDates: completedOrBucket, frozenDates: new Set() }
    : completedOrBucket;

  const schedule = toSchedule(row);
  const scheduleOptions = {
    startDate: row.startDate,
    endDate: row.endDate,
    anchorDate: row.startDate ?? row.createdAt.slice(0, 10),
    vacationStart: user.vacationStart,
    vacationEnd: user.vacationEnd,
    frozenDates: bucket.frozenDates,
  };
  const streaks = calculateStreaks(
    schedule,
    bucket.completedDates,
    today,
    user.weekStartsOn,
    scheduleOptions,
  );
  const range = summarizeRange(
    schedule,
    bucket.completedDates,
    addDays(today, -(windowDays - 1)),
    today,
    scheduleOptions,
  );

  return {
    completedToday: bucket.completedDates.includes(today),
    currentStreak: streaks.currentStreak,
    longestStreak: streaks.longestStreak,
    streakUnit: streaks.streakUnit,
    totalCheckins: bucket.completedDates.length,
    range: { days: windowDays, ...range },
  };
}

/** Every check-in date for one habit (completed dates only, for backward-compatible callers). */
export async function getCheckinDates(
  db: AppDatabase,
  userId: string,
  habitId: string,
): Promise<string[]> {
  const rows = await db
    .select({ date: checkins.date, status: checkins.status })
    .from(checkins)
    .where(and(eq(checkins.userId, userId), eq(checkins.habitId, habitId)));
  return rows.filter((row) => row.status === 'completed').map((row) => row.date);
}

/** Completed + frozen check-in buckets for one habit. */
export async function getCheckinBucket(
  db: AppDatabase,
  userId: string,
  habitId: string,
): Promise<CheckinBucket> {
  const rows = await db
    .select({ date: checkins.date, status: checkins.status })
    .from(checkins)
    .where(and(eq(checkins.userId, userId), eq(checkins.habitId, habitId)));

  const completedDates: string[] = [];
  const frozenDates = new Set<string>();
  for (const row of rows) {
    if (row.status === 'frozen') {
      frozenDates.add(row.date);
    } else if (row.status === 'completed') {
      completedDates.push(row.date);
    }
  }
  return { completedDates, frozenDates };
}

/** Check-in dates for all of a user's habits, grouped by habit id. */
export async function getCheckinDatesByHabit(
  db: AppDatabase,
  userId: string,
): Promise<Map<string, string[]>> {
  const rows = await db
    .select({ habitId: checkins.habitId, date: checkins.date, status: checkins.status })
    .from(checkins)
    .where(eq(checkins.userId, userId));

  const byHabit = new Map<string, string[]>();
  for (const row of rows) {
    if (row.status !== 'completed') continue;
    const dates = byHabit.get(row.habitId);
    if (dates) {
      dates.push(row.date);
    } else {
      byHabit.set(row.habitId, [row.date]);
    }
  }
  return byHabit;
}

/** Completed + frozen buckets for all of a user's habits. */
export async function getCheckinBucketsByHabit(
  db: AppDatabase,
  userId: string,
): Promise<Map<string, CheckinBucket>> {
  const rows = await db
    .select({ habitId: checkins.habitId, date: checkins.date, status: checkins.status })
    .from(checkins)
    .where(eq(checkins.userId, userId));

  const byHabit = new Map<string, CheckinBucket>();
  for (const row of rows) {
    let bucket = byHabit.get(row.habitId);
    if (!bucket) {
      bucket = { completedDates: [], frozenDates: new Set() };
      byHabit.set(row.habitId, bucket);
    }
    if (row.status === 'frozen') {
      bucket.frozenDates.add(row.date);
    } else if (row.status === 'completed') {
      bucket.completedDates.push(row.date);
    }
  }
  return byHabit;
}

/**
 * Fetches a habit that belongs to the user. A habit owned by someone else is
 * reported as "not found" so the API does not reveal that it exists.
 */
export async function getOwnedHabit(
  db: AppDatabase,
  userId: string,
  habitId: string,
): Promise<HabitRow> {
  const [habit] = await db
    .select()
    .from(habits)
    .where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
    .limit(1);

  if (!habit) {
    throw notFound('Habit not found', 'HABIT_NOT_FOUND');
  }
  return habit;
}
