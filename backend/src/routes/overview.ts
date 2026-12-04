import { randomUUID } from 'node:crypto';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { habitOverrides } from '../db/schema.js';
import { todayInTimezone } from '../lib/dates.js';
import { badRequest } from '../lib/errors.js';
import { assertCanReschedule } from '../lib/subscriptions.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import {
  rescheduleRequestSchema,
  todayQuerySchema,
  todayResponseSchema,
} from '../schemas/overview.js';
import { getOwnedHabit } from '../services/habits.js';
import { buildDaySchedule } from '../services/schedule.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Overview'];

const todayRoute = createRoute({
  method: 'get',
  path: '/',
  tags: TAGS,
  summary: 'The daily screen',
  description:
    "Active habits due on the given date (today by default), time-blocked sections, conflicts, capacity metrics, and missed-task reschedule suggestions.",
  security: [{ bearerAuth: [] }],
  request: { query: todayQuerySchema },
  responses: {
    200: { description: "The day's schedule", ...jsonContent(todayResponseSchema) },
    ...commonErrors,
  },
});

const rescheduleRoute = createRoute({
  method: 'post',
  path: '/reschedule',
  tags: TAGS,
  summary: 'Reschedule a habit or auto-reschedule missed habits',
  description:
    'Creates a one-day override (`habit_overrides`) moving a habit to a target date/time, or auto-places missed habits from yesterday into open slots today.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(rescheduleRequestSchema) } },
  responses: {
    200: {
      description: 'Updated day schedule after rescheduling',
      ...jsonContent(
        z.object({
          movedCount: z.number().int(),
          schedule: todayResponseSchema,
        }),
      ),
    },
    ...commonErrors,
  },
});

export function createOverviewRoutes(db: AppDatabase) {
  const app = new OpenAPIHono<AppBindings>();
  app.use('*', createRequireAuth(db));

  app.openapi(todayRoute, async (c) => {
    const user = c.get('user');
    const today = todayInTimezone(user.timezone);
    const date = c.req.valid('query').date ?? today;

    if (date > today) {
      throw badRequest('`date` cannot be in the future', 'FUTURE_DATE');
    }

    const day = await buildDaySchedule(db, user, date);
    return c.json(
      {
        date: day.date,
        timezone: day.timezone,
        isVacation: day.isVacation,
        vacationStart: day.vacationStart,
        vacationEnd: day.vacationEnd,
        availability: day.availability,
        habits: day.habits,
        conflicts: day.conflicts,
        busyBlocks: day.busyBlocks,
        missedSuggestions: day.missedSuggestions,
        statusCounts: {
          partial: day.summary.partial,
          frozen: day.summary.frozen,
        },
        summary: {
          total: day.summary.total,
          completed: day.summary.completed,
          remaining: day.summary.remaining,
        },
      },
      200,
    );
  });

  app.openapi(rescheduleRoute, async (c) => {
    const user = c.get('user');
    await assertCanReschedule(db, user);
    const today = todayInTimezone(user.timezone);
    const body = c.req.valid('json');
    const now = new Date().toISOString();
    let movedCount = 0;

    if (body.mode === 'auto_missed') {
      const day = await buildDaySchedule(db, user, today);
      await db.transaction(async (tx) => {
        for (const item of day.missedSuggestions) {
          await tx
            .insert(habitOverrides)
            .values({
              id: randomUUID(),
              habitId: item.habitId,
              userId: user.id,
              originalDate: item.originalDate,
              movedToDate: today,
              startTime: item.suggestedStartTime,
              createdAt: now,
            })
            .onConflictDoUpdate({
              target: [habitOverrides.habitId, habitOverrides.originalDate],
              set: {
                movedToDate: today,
                startTime: item.suggestedStartTime,
              },
            });
          movedCount += 1;
        }
      });
    } else {
      if (!body.habitId || !body.originalDate || !body.movedToDate) {
        throw badRequest(
          'Single reschedule requires `habitId`, `originalDate`, and `movedToDate`',
          'INVALID_RESCHEDULE',
        );
      }
      const habit = await getOwnedHabit(db, user.id, body.habitId);
      const startTime = body.startTime === undefined ? habit.startTime : body.startTime;

      await db
        .insert(habitOverrides)
        .values({
          id: randomUUID(),
          habitId: habit.id,
          userId: user.id,
          originalDate: body.originalDate,
          movedToDate: body.movedToDate,
          startTime: startTime ?? null,
          createdAt: now,
        })
        .onConflictDoUpdate({
          target: [habitOverrides.habitId, habitOverrides.originalDate],
          set: {
            movedToDate: body.movedToDate,
            startTime: startTime ?? null,
          },
        });
      movedCount = 1;
    }

    const updatedDay = await buildDaySchedule(db, user, today);
    return c.json(
      {
        movedCount,
        schedule: {
          date: updatedDay.date,
          timezone: updatedDay.timezone,
          isVacation: updatedDay.isVacation,
          vacationStart: updatedDay.vacationStart,
          vacationEnd: updatedDay.vacationEnd,
          availability: updatedDay.availability,
          habits: updatedDay.habits,
          conflicts: updatedDay.conflicts,
          busyBlocks: updatedDay.busyBlocks,
          missedSuggestions: updatedDay.missedSuggestions,
          statusCounts: {
            partial: updatedDay.summary.partial,
            frozen: updatedDay.summary.frozen,
          },
          summary: {
            total: updatedDay.summary.total,
            completed: updatedDay.summary.completed,
            remaining: updatedDay.summary.remaining,
          },
        },
      },
      200,
    );
  });

  return app;
}
