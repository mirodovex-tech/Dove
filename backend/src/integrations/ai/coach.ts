import { and, asc, eq, isNull } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { habits } from '../../db/schema.js';
import { addDays, todayInTimezone } from '../../lib/dates.js';
import { describeSchedule } from '../../lib/schedules.js';
import { buildStats, getCheckinDatesByHabit, toSchedule } from '../../services/habits.js';
import type { AuthUser } from '../../types.js';
import { COACH_PROMPT } from './prompts.js';
import { coachReviewSchema } from './proposals.js';
import type { AiClient } from './types.js';

/**
 * What the coach is shown. It is deliberately limited to what a coach needs:
 * habit names and numbers, with no notes, no email and no account details.
 */
export type CoachInput = {
  period: { from: string; to: string };
  habits: Array<{
    name: string;
    schedule: string;
    completedToday: boolean;
    currentStreak: number;
    streakUnit: string;
    longestStreak: number;
    checkinsInPeriod: number;
    completionRate: number;
  }>;
};

export type CoachReview = {
  headline: string;
  wins: string[];
  watchOuts: string[];
  nextSteps: string[];
  focusHabit: string | null;
};

/** Gathers the user's active habits and stats, or null if they have none. */
export async function buildCoachInput(
  db: AppDatabase,
  user: AuthUser,
  days: number,
): Promise<CoachInput | null> {
  const today = todayInTimezone(user.timezone);

  const rows = await db
    .select()
    .from(habits)
    .where(and(eq(habits.userId, user.id), isNull(habits.archivedAt)))
    .orderBy(asc(habits.createdAt));
  if (rows.length === 0) return null;

  const datesByHabit = await getCheckinDatesByHabit(db, user.id);

  return {
    period: { from: addDays(today, -(days - 1)), to: today },
    habits: rows.map((row) => {
      const stats = buildStats(row, datesByHabit.get(row.id) ?? [], today, user, days);
      return {
        name: row.name,
        schedule: describeSchedule(toSchedule(row)),
        completedToday: stats.completedToday,
        currentStreak: stats.currentStreak,
        streakUnit: stats.streakUnit,
        longestStreak: stats.longestStreak,
        checkinsInPeriod: stats.range.completed,
        completionRate: stats.range.rate,
      };
    }),
  };
}

export async function generateCoachReview(
  ai: AiClient,
  input: CoachInput,
  options?: { tier?: AuthUser['subscriptionTier']; userId?: string },
): Promise<CoachReview> {
  const result = await ai.generateObject({
    name: 'coach_review',
    schema: coachReviewSchema,
    maxTokens: 700,
    meta: {
      task: 'coach_review',
      activity: 'coach_review',
      complexity: options?.tier === 'free' ? 'low' : 'medium',
      tier: options?.tier ?? 'mid',
      userId: options?.userId,
    },
    messages: [
      { role: 'system', content: COACH_PROMPT },
      { role: 'user', content: JSON.stringify(input) },
    ],
  });

  // Only accept a focus habit that actually exists.
  const names = input.habits.map((habit) => habit.name.toLowerCase());
  const focusHabit =
    result.focusHabit && names.includes(result.focusHabit.trim().toLowerCase())
      ? result.focusHabit.trim()
      : null;

  return {
    headline: result.headline,
    wins: result.wins,
    watchOuts: result.watchOuts,
    nextSteps: result.nextSteps,
    focusHabit,
  };
}
