import { randomUUID } from 'node:crypto';
import { and, count, desc, eq, gte, lte } from 'drizzle-orm';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { checkins, type CheckinRow } from '../db/schema.js';
import { todayInTimezone } from '../lib/dates.js';
import { badRequest, notFound } from '../lib/errors.js';
import { assertCanUseStreakFreeze } from '../lib/subscriptions.js';
import { awardHabitCompletionRewards } from '../lib/dove-tokens.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import {
  checkinParamsSchema,
  checkinSchema,
  listCheckinsQuerySchema,
  upsertCheckinSchema,
} from '../schemas/checkins.js';
import { habitIdParamSchema } from '../schemas/habits.js';
import { getOwnedHabit } from '../services/habits.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Check-ins'];

const listCheckinsRoute = createRoute({
  method: 'get',
  path: '/{habitId}/checkins',
  tags: TAGS,
  summary: 'List check-ins for a habit',
  description: 'Returns check-ins newest first, optionally limited to a date range.',
  security: [{ bearerAuth: [] }],
  request: { params: habitIdParamSchema, query: listCheckinsQuerySchema },
  responses: {
    200: {
      description: 'A page of check-ins',
      ...jsonContent(
        z.object({
          checkins: z.array(checkinSchema),
          total: z.number().int().openapi({ description: 'Matches before paging is applied.' }),
          limit: z.number().int(),
          offset: z.number().int(),
        }),
      ),
    },
    ...commonErrors,
  },
});

const upsertCheckinRoute = createRoute({
  method: 'put',
  path: '/{habitId}/checkins/{date}',
  tags: TAGS,
  summary: 'Mark a habit done, partial, minimum, or frozen on a date',
  description:
    'Creates the check-in, or updates its note/progress/status if it already exists. The date cannot be in the future.',
  security: [{ bearerAuth: [] }],
  request: {
    params: checkinParamsSchema,
    body: { required: false, ...jsonContent(upsertCheckinSchema) },
  },
  responses: {
    200: { description: 'Existing check-in updated', ...jsonContent(checkinSchema) },
    201: { description: 'Check-in created', ...jsonContent(checkinSchema) },
    ...commonErrors,
  },
});

const deleteCheckinRoute = createRoute({
  method: 'delete',
  path: '/{habitId}/checkins/{date}',
  tags: TAGS,
  summary: 'Remove a check-in',
  security: [{ bearerAuth: [] }],
  request: { params: checkinParamsSchema },
  responses: {
    204: { description: 'Check-in removed' },
    ...commonErrors,
  },
});

function toCheckinResponse(row: CheckinRow) {
  return {
    id: row.id,
    habitId: row.habitId,
    date: row.date,
    note: row.note,
    progressValue: row.progressValue ?? null,
    isMinimum: Boolean(row.isMinimum),
    status: (row.status as 'completed' | 'partial' | 'frozen') ?? 'completed',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createCheckinRoutes(db: AppDatabase) {
  const app = new OpenAPIHono<AppBindings>();
  app.use('*', createRequireAuth(db));

  app.openapi(listCheckinsRoute, async (c) => {
    const user = c.get('user');
    const { habitId } = c.req.valid('param');
    const { from, to, limit, offset } = c.req.valid('query');

    await getOwnedHabit(db, user.id, habitId);

    if (from && to && from > to) {
      throw badRequest('`from` must not be after `to`', 'INVALID_DATE_RANGE');
    }

    const filters = [
      eq(checkins.userId, user.id),
      eq(checkins.habitId, habitId),
      from ? gte(checkins.date, from) : undefined,
      to ? lte(checkins.date, to) : undefined,
    ];

    const rows = await db
      .select()
      .from(checkins)
      .where(and(...filters))
      .orderBy(desc(checkins.date))
      .limit(limit)
      .offset(offset);

    const [{ total }] = await db
      .select({ total: count() })
      .from(checkins)
      .where(and(...filters));

    return c.json(
      { checkins: rows.map(toCheckinResponse), total: Number(total), limit, offset },
      200,
    );
  });

  app.openapi(upsertCheckinRoute, async (c) => {
    const user = c.get('user');
    const { habitId, date } = c.req.valid('param');
    const body = c.req.valid('json') ?? {};
    const { note, progressValue, isMinimum, status } = body;

    const habit = await getOwnedHabit(db, user.id, habitId);

    if (date > todayInTimezone(user.timezone)) {
      throw badRequest('Cannot check in for a future date', 'FUTURE_DATE');
    }

    let resolvedStatus: 'completed' | 'partial' | 'frozen' = status ?? 'completed';
    if (!status && isMinimum) {
      resolvedStatus = 'completed';
    } else if (
      !status &&
      progressValue !== undefined &&
      progressValue !== null &&
      habit.targetValue
    ) {
      resolvedStatus = progressValue >= habit.targetValue ? 'completed' : 'partial';
    }

    const now = new Date().toISOString();
    const [existing] = await db
      .select()
      .from(checkins)
      .where(and(eq(checkins.habitId, habit.id), eq(checkins.date, date)))
      .limit(1);

    if (resolvedStatus === 'frozen' && (!existing || existing.status !== 'frozen')) {
      await assertCanUseStreakFreeze(db, user, date);
    }

    if (existing) {
      const [updated] = await db
        .update(checkins)
        .set({
          note: note === undefined ? existing.note : note,
          progressValue: progressValue === undefined ? existing.progressValue : progressValue,
          isMinimum: isMinimum === undefined ? existing.isMinimum : isMinimum,
          status:
            status === undefined && progressValue === undefined && isMinimum === undefined
              ? existing.status
              : resolvedStatus,
          updatedAt: now,
        })
        .where(eq(checkins.id, existing.id))
        .returning();
      const tokenReward =
        updated.status === 'completed'
          ? await awardHabitCompletionRewards(db, user, habit, date)
          : undefined;
      return c.json(
        { ...toCheckinResponse(updated), ...(tokenReward ? { tokenReward } : {}) },
        200,
      );
    }

    const created: CheckinRow = {
      id: randomUUID(),
      habitId: habit.id,
      userId: user.id,
      date,
      note: note ?? null,
      progressValue:
        progressValue !== undefined
          ? progressValue
          : habit.targetValue && resolvedStatus === 'completed' && !isMinimum
            ? habit.targetValue
            : null,
      isMinimum: Boolean(isMinimum),
      status: resolvedStatus,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(checkins).values(created);
    const tokenReward =
      created.status === 'completed'
        ? await awardHabitCompletionRewards(db, user, habit, date)
        : undefined;

    return c.json({ ...toCheckinResponse(created), ...(tokenReward ? { tokenReward } : {}) }, 201);
  });

  app.openapi(deleteCheckinRoute, async (c) => {
    const user = c.get('user');
    const { habitId, date } = c.req.valid('param');

    await getOwnedHabit(db, user.id, habitId);

    const deleted = await db
      .delete(checkins)
      .where(
        and(eq(checkins.habitId, habitId), eq(checkins.userId, user.id), eq(checkins.date, date)),
      )
      .returning({ id: checkins.id });
    if (deleted.length === 0) {
      throw notFound('No check-in for that date', 'CHECKIN_NOT_FOUND');
    }

    return c.body(null, 204);
  });

  return app;
}
