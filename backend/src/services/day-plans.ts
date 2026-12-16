import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { withRlsContext } from '../db/rls.js';
import { dayPlans, habits, users, type HabitRow } from '../db/schema.js';
import { todayInTimezone } from '../lib/dates.js';
import { conflict, notFound } from '../lib/errors.js';
import { assertCanCreateHabits, normalizeTier } from '../lib/subscriptions.js';
import { toScheduleColumns } from './habits.js';
import { reviewedDayPlanSchema, storedDayPlanSchema, type ReviewedDayPlan } from '../schemas/day-plans.js';
import type { AuthUser } from '../types.js';

type PlanRow = typeof dayPlans.$inferSelect;
export function toDayPlanResponse(row: PlanRow) {
  const payload = storedDayPlanSchema.parse(JSON.parse(row.payload));
  return {
    id: row.id, requestId: row.requestId, date: row.date, version: row.version,
    createdAt: row.createdAt, updatedAt: row.updatedAt,
    request: payload.request, items: payload.items,
  };
}

export async function readDayPlan(db: AppDatabase, userId: string, lookup: { date: string } | { requestId: string }) {
  return withRlsContext(db, userId, async (tx) => {
    const [row] = await tx.select().from(dayPlans).where(and(
      eq(dayPlans.userId, userId),
      'date' in lookup ? eq(dayPlans.date, lookup.date) : eq(dayPlans.requestId, lookup.requestId),
    )).limit(1);
    return row ? toDayPlanResponse(row) : null;
  });
}

/** Only the reviewed UI endpoint calls this. No model tool may commit a plan.
 * Account row lock + durable unique day/request keys serialize this save path.
 * Receipt, routines and one-off tasks commit or roll back together.
 */
export async function saveDayPlan(db: AppDatabase, user: AuthUser, requestId: string, rawPlan: ReviewedDayPlan) {
  const plan = reviewedDayPlanSchema.parse(rawPlan);
  return withRlsContext(db, user.id, async (tx) => {
    const [owner] = await tx.select().from(users).where(eq(users.id, user.id)).for('update');
    if (!owner) throw notFound('Account not found.');
    const [receipt] = await tx.select().from(dayPlans).where(and(
      eq(dayPlans.userId, user.id), eq(dayPlans.requestId, requestId),
    )).limit(1);
    if (receipt) {
      const previous = toDayPlanResponse(receipt);
      if (JSON.stringify(previous.request) !== JSON.stringify(plan))
        throw conflict('This save reference belongs to a different reviewed plan. Check the saved plan first.', 'PLAN_REQUEST_MISMATCH');
      // Return the original receipt even after midnight or if a routine was removed.
      // Replaying the request never recreates linked work.
      return previous;
    }
    if (plan.date !== todayInTimezone(owner.timezone))
      throw conflict('The day has changed. Refresh Today and review a plan for the current day.', 'PLAN_DATE_CHANGED');
    const [existing] = await tx.select({ id: dayPlans.id }).from(dayPlans).where(and(
      eq(dayPlans.userId, user.id), eq(dayPlans.date, plan.date),
    )).limit(1);
    if (existing)
      throw conflict('A focus plan is already saved for this day. Refresh Today to see it; nothing was added.', 'DAY_PLAN_EXISTS');
    const routineItems = plan.items.filter((item) => item.kind === 'habit');
    if (routineItems.length) {
      await assertCanCreateHabits(tx, {
        ...user, timezone: owner.timezone, subscriptionTier: normalizeTier(owner.subscriptionTier),
      }, routineItems.length);
      const current = await tx.select({ name: habits.name }).from(habits).where(and(
        eq(habits.userId, user.id), isNull(habits.archivedAt),
      ));
      if (routineItems.some((item) => current.some((h) => h.name.toLocaleLowerCase() === item.name.toLocaleLowerCase())))
        throw conflict('A routine with that name already exists. Use the existing routine rather than creating another.', 'ROUTINE_ALREADY_EXISTS');
    }
    const now = new Date().toISOString();
    const items = [];
    for (const item of plan.items) {
      const habitId = item.kind === 'habit' ? randomUUID() : null;
      if (item.kind === 'habit' && habitId) {
        const row: HabitRow = {
          id: habitId, userId: user.id, name: item.name,
          description: null, color: null, icon: null,
          ...toScheduleColumns(item.schedule),
          startDate: plan.date, endDate: null, startTime: item.startTime,
          durationMinutes: item.durationMinutes, timeOfDay: 'anytime', energyLevel: null,
          stackedAfterHabitId: null, targetValue: null, targetUnit: null, minimumLabel: null,
          reminderTime: null, archivedAt: null, createdAt: now, updatedAt: now,
        };
        await tx.insert(habits).values(row);
      }
      items.push({
        id: randomUUID(), kind: item.kind, name: item.name,
        startTime: item.startTime, durationMinutes: item.durationMinutes,
        schedule: item.kind === 'habit' ? item.schedule : null,
        habitId, completed: false,
      });
    }
    const [saved] = await tx.insert(dayPlans).values({
      id: randomUUID(), userId: user.id, date: plan.date, requestId,
      payload: JSON.stringify({ request: plan, items }), version: 1,
      createdAt: now, updatedAt: now,
    }).returning();
    return toDayPlanResponse(saved);
  });
}

export async function setDayTaskCompletion(
  db: AppDatabase, userId: string, planId: string, taskId: string,
  completed: boolean, expectedVersion: number,
) {
  return withRlsContext(db, userId, async (tx) => {
    const [row] = await tx.select().from(dayPlans).where(and(
      eq(dayPlans.id, planId), eq(dayPlans.userId, userId),
    )).for('update');
    if (!row) throw notFound('Plan not found.');
    const payload = storedDayPlanSchema.parse(JSON.parse(row.payload));
    const item = payload.items.find((candidate) => candidate.id === taskId && candidate.kind === 'task');
    if (!item) throw notFound('Today-only task not found. Manage routine progress in Your habits.');
    if (item.completed === completed) return toDayPlanResponse(row);
    if (row.version !== expectedVersion)
      throw conflict('This plan changed in another view. Refresh its status before making another change.', 'PLAN_VERSION_CHANGED');
    item.completed = completed;
    const [updated] = await tx.update(dayPlans).set({
      payload: JSON.stringify(payload), version: row.version + 1, updatedAt: new Date().toISOString(),
    }).where(and(eq(dayPlans.id, planId), eq(dayPlans.userId, userId))).returning();
    return toDayPlanResponse(updated);
  });
}
