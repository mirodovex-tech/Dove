import { randomUUID } from 'node:crypto';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { habits, type HabitRow } from '../db/schema.js';
import { todayInTimezone } from '../lib/dates.js';
import { badRequest, notFound } from '../lib/errors.js';
import { assertCanCreateHabits } from '../lib/subscriptions.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import { booleanQuerySchema } from '../schemas/common.js';
import {
  createHabitSchema,
  habitIdParamSchema,
  habitWithStatsSchema,
  updateHabitSchema,
} from '../schemas/habits.js';
import {
  buildStats,
  getCheckinBucket,
  getCheckinBucketsByHabit,
  getOwnedHabit,
  toHabitResponse,
  toScheduleColumns,
} from '../services/habits.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Habits'];

const listHabitsRoute = createRoute({
  method: 'get',
  path: '/',
  tags: TAGS,
  summary: 'List habits',
  description: "Returns the signed-in user's habits, oldest first, each with streak stats.",
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      includeArchived: booleanQuerySchema
        .optional()
        .openapi({ description: 'Set to true to include archived habits.' }),
      limit: z.coerce.number().int().min(1).max(200).default(100),
      offset: z.coerce.number().int().min(0).default(0),
    }),
  },
  responses: {
    200: {
      description: 'The habits',
      ...jsonContent(
        z.object({
          habits: z.array(habitWithStatsSchema),
          total: z.number().int(),
          limit: z.number().int(),
          offset: z.number().int(),
        }),
      ),
    },
    ...commonErrors,
  },
});

const createHabitRoute = createRoute({
  method: 'post',
  path: '/',
  tags: TAGS,
  summary: 'Create a habit',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(createHabitSchema) } },
  responses: {
    201: { description: 'Habit created', ...jsonContent(habitWithStatsSchema) },
    ...commonErrors,
  },
});

const getHabitRoute = createRoute({
  method: 'get',
  path: '/{habitId}',
  tags: TAGS,
  summary: 'Get a habit',
  security: [{ bearerAuth: [] }],
  request: {
    params: habitIdParamSchema,
    query: z.object({
      days: z.coerce
        .number()
        .int()
        .min(1)
        .max(365)
        .default(30)
        .openapi({ description: 'Length of the completion-rate window, ending today.' }),
    }),
  },
  responses: {
    200: { description: 'The habit', ...jsonContent(habitWithStatsSchema) },
    ...commonErrors,
  },
});

const updateHabitRoute = createRoute({
  method: 'patch',
  path: '/{habitId}',
  tags: TAGS,
  summary: 'Update a habit',
  description:
    'Only the fields sent are changed. Set `archived` to true to archive or false to restore.',
  security: [{ bearerAuth: [] }],
  request: {
    params: habitIdParamSchema,
    body: { required: true, ...jsonContent(updateHabitSchema) },
  },
  responses: {
    200: { description: 'The updated habit', ...jsonContent(habitWithStatsSchema) },
    ...commonErrors,
  },
});

const deleteHabitRoute = createRoute({
  method: 'delete',
  path: '/{habitId}',
  tags: TAGS,
  summary: 'Delete a habit',
  description:
    'Permanently deletes the habit and all of its check-ins. Archive instead to keep the history.',
  security: [{ bearerAuth: [] }],
  request: { params: habitIdParamSchema },
  responses: {
    204: { description: 'Habit deleted' },
    ...commonErrors,
  },
});

export function createHabitRoutes(db: AppDatabase) {
  const app = new OpenAPIHono<AppBindings>();
  app.use('*', createRequireAuth(db));

  app.openapi(listHabitsRoute, async (c) => {
    const user = c.get('user');
    const { includeArchived = false, limit, offset } = c.req.valid('query');
    const today = todayInTimezone(user.timezone);

    const allRows = await db
      .select()
      .from(habits)
      .where(
        and(eq(habits.userId, user.id), includeArchived ? undefined : isNull(habits.archivedAt)),
      )
      .orderBy(asc(habits.createdAt));

    const total = allRows.length;
    const rows = allRows.slice(offset, offset + limit);
    const bucketsByHabit = await getCheckinBucketsByHabit(db, user.id);

    return c.json(
      {
        habits: rows.map((row) => ({
          ...toHabitResponse(row),
          stats: buildStats(
            row,
            bucketsByHabit.get(row.id) ?? { completedDates: [], frozenDates: new Set() },
            today,
            user,
          ),
        })),
        total,
        limit,
        offset,
      },
      200,
    );
  });

  app.openapi(createHabitRoute, async (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');
    await assertCanCreateHabits(db, user, 1);

    if (body.startDate && body.endDate && body.startDate > body.endDate) {
      throw badRequest('`startDate` must not be after `endDate`', 'INVALID_DATE_RANGE');
    }
    if (body.stackedAfterHabitId) {
      await getOwnedHabit(db, user.id, body.stackedAfterHabitId);
    }

    const now = new Date().toISOString();

    const row: HabitRow = {
      id: randomUUID(),
      userId: user.id,
      name: body.name,
      description: body.description ?? null,
      color: body.color ?? null,
      icon: body.icon ?? null,
      ...toScheduleColumns(body.schedule),
      startDate: body.startDate ?? null,
      endDate: body.endDate ?? null,
      startTime: body.startTime ?? null,
      durationMinutes: body.durationMinutes ?? null,
      timeOfDay: body.timeOfDay ?? null,
      energyLevel: body.energyLevel ?? null,
      stackedAfterHabitId: body.stackedAfterHabitId ?? null,
      targetValue: body.targetValue ?? null,
      targetUnit: body.targetUnit ?? null,
      minimumLabel: body.minimumLabel ?? null,
      reminderTime: body.reminderTime ?? null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(habits).values(row);

    return c.json(
      { ...toHabitResponse(row), stats: buildStats(row, [], todayInTimezone(user.timezone), user) },
      201,
    );
  });

  app.openapi(getHabitRoute, async (c) => {
    const user = c.get('user');
    const { habitId } = c.req.valid('param');
    const { days } = c.req.valid('query');

    const habit = await getOwnedHabit(db, user.id, habitId);
    const bucket = await getCheckinBucket(db, user.id, habitId);

    return c.json(
      {
        ...toHabitResponse(habit),
        stats: buildStats(habit, bucket, todayInTimezone(user.timezone), user, days),
      },
      200,
    );
  });

  app.openapi(updateHabitRoute, async (c) => {
    const user = c.get('user');
    const { habitId } = c.req.valid('param');
    const body = c.req.valid('json');
    const now = new Date().toISOString();

    const habit = await getOwnedHabit(db, user.id, habitId);
    if (body.archived === false && habit.archivedAt !== null) {
      await assertCanCreateHabits(db, user, 1);
    }

    const nextStart = body.startDate !== undefined ? body.startDate : habit.startDate;
    const nextEnd = body.endDate !== undefined ? body.endDate : habit.endDate;
    if (nextStart && nextEnd && nextStart > nextEnd) {
      throw badRequest('`startDate` must not be after `endDate`', 'INVALID_DATE_RANGE');
    }
    if (body.stackedAfterHabitId) {
      if (body.stackedAfterHabitId === habit.id) {
        throw badRequest('A habit cannot stack after itself', 'INVALID_STACK');
      }
      // Walk up the stack chain to prevent indirect cycles (A -> B -> A).
      const visited = new Set<string>([habit.id]);
      let cursorId: string | null = body.stackedAfterHabitId;
      while (cursorId) {
        if (visited.has(cursorId)) {
          throw badRequest('Habit stacking cannot form a cycle', 'INVALID_STACK');
        }
        visited.add(cursorId);
        const parent = await getOwnedHabit(db, user.id, cursorId);
        cursorId = parent.stackedAfterHabitId ?? null;
      }
    }

    const [updated] = await db
      .update(habits)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.color !== undefined ? { color: body.color } : {}),
        ...(body.icon !== undefined ? { icon: body.icon } : {}),
        ...(body.schedule !== undefined ? toScheduleColumns(body.schedule) : {}),
        ...(body.startDate !== undefined ? { startDate: body.startDate } : {}),
        ...(body.endDate !== undefined ? { endDate: body.endDate } : {}),
        ...(body.startTime !== undefined ? { startTime: body.startTime } : {}),
        ...(body.durationMinutes !== undefined ? { durationMinutes: body.durationMinutes } : {}),
        ...(body.timeOfDay !== undefined ? { timeOfDay: body.timeOfDay } : {}),
        ...(body.energyLevel !== undefined ? { energyLevel: body.energyLevel } : {}),
        ...(body.stackedAfterHabitId !== undefined
          ? { stackedAfterHabitId: body.stackedAfterHabitId }
          : {}),
        ...(body.targetValue !== undefined ? { targetValue: body.targetValue } : {}),
        ...(body.targetUnit !== undefined ? { targetUnit: body.targetUnit } : {}),
        ...(body.minimumLabel !== undefined ? { minimumLabel: body.minimumLabel } : {}),
        ...(body.reminderTime !== undefined ? { reminderTime: body.reminderTime } : {}),
        ...(body.archived !== undefined ? { archivedAt: body.archived ? now : null } : {}),
        updatedAt: now,
      })
      .where(eq(habits.id, habit.id))
      .returning();

    const bucket = await getCheckinBucket(db, user.id, habitId);

    return c.json(
      {
        ...toHabitResponse(updated),
        stats: buildStats(updated, bucket, todayInTimezone(user.timezone), user),
      },
      200,
    );
  });

  app.openapi(deleteHabitRoute, async (c) => {
    const user = c.get('user');
    const { habitId } = c.req.valid('param');

    const deleted = await db
      .delete(habits)
      .where(and(eq(habits.id, habitId), eq(habits.userId, user.id)))
      .returning({ id: habits.id });
    if (deleted.length === 0) {
      throw notFound('Habit not found', 'HABIT_NOT_FOUND');
    }

    return c.body(null, 204);
  });

  return app;
}
