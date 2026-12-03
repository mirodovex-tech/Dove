import { z } from '@hono/zod-openapi';
import { dateStringSchema } from './common.js';
import { habitSchema } from './habits.js';

/** A habit as it appears on the daily screen, with its status for that day. */
export const todayHabitSchema = habitSchema
  .omit({ archived: true, createdAt: true, updatedAt: true })
  .extend({
    completed: z.boolean(),
    note: z.string().nullable(),
  })
  .openapi('TodayHabit');

export const todayResponseSchema = z
  .object({
    date: dateStringSchema,
    timezone: z.string(),
    habits: z.array(todayHabitSchema),
    summary: z.object({
      total: z.number().int(),
      completed: z.number().int(),
      remaining: z.number().int(),
    }),
  })
  .openapi('TodayResponse');

export const todayQuerySchema = z.object({
  date: dateStringSchema.optional().openapi({
    description: 'Defaults to today in the user\'s timezone.',
  }),
});
