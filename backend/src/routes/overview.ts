import { and, asc, eq, isNull } from 'drizzle-orm';
import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { checkins, habits } from '../db/schema.js';
import { todayInTimezone } from '../lib/dates.js';
import { badRequest } from '../lib/errors.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import { todayQuerySchema, todayResponseSchema } from '../schemas/overview.js';
import { toSchedule } from '../services/habits.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Overview'];

const todayRoute = createRoute({
  method: 'get',
  path: '/',
  tags: TAGS,
  summary: 'The daily screen',
  description:
    "Every active habit with whether it was completed on the given date (today by default, in the user's timezone).",
  security: [{ bearerAuth: [] }],
  request: { query: todayQuerySchema },
  responses: {
    200: { description: "The day's habits", ...jsonContent(todayResponseSchema) },
    ...commonErrors,
  },
});

export function createOverviewRoutes(db: AppDatabase) {
  const app = new OpenAPIHono<AppBindings>();
  app.use('*', createRequireAuth(db));

  app.openapi(todayRoute, (c) => {
    const user = c.get('user');
    const today = todayInTimezone(user.timezone);
    const date = c.req.valid('query').date ?? today;

    if (date > today) {
      throw badRequest('`date` cannot be in the future', 'FUTURE_DATE');
    }

    const activeHabits = db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, user.id), isNull(habits.archivedAt)))
      .orderBy(asc(habits.createdAt))
      .all();

    const dayCheckins = db
      .select({ habitId: checkins.habitId, note: checkins.note })
      .from(checkins)
      .where(and(eq(checkins.userId, user.id), eq(checkins.date, date)))
      .all();
    const noteByHabit = new Map(dayCheckins.map((row) => [row.habitId, row.note]));

    const items = activeHabits.map((habit) => ({
      id: habit.id,
      name: habit.name,
      description: habit.description,
      color: habit.color,
      icon: habit.icon,
      schedule: toSchedule(habit),
      reminderTime: habit.reminderTime,
      completed: noteByHabit.has(habit.id),
      note: noteByHabit.get(habit.id) ?? null,
    }));
    const completed = items.filter((item) => item.completed).length;

    return c.json(
      {
        date,
        timezone: user.timezone,
        habits: items,
        summary: { total: items.length, completed, remaining: items.length - completed },
      },
      200,
    );
  });

  return app;
}
