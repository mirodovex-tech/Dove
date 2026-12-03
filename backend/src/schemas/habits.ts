import { z } from '@hono/zod-openapi';

const colorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour such as #4F46E5');

const iconSchema = z.string().trim().min(1).max(16);

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time such as 07:30');

/**
 * When a habit is meant to be done. Exactly one of the three shapes:
 * every day, on chosen days of the week, or any N days per week.
 *
 * The shapes are strict, so a payload such as `{ type: "daily", daysOfWeek: [1] }`
 * is rejected rather than silently ignoring the days.
 */
export const scheduleSchema = z
  .discriminatedUnion('type', [
    z.strictObject({ type: z.literal('daily') }),
    z.strictObject({
      type: z.literal('specific_days'),
      daysOfWeek: z
        .array(z.number().int().min(0).max(6))
        .min(1, 'Pick at least one day')
        .max(7)
        .refine((days) => new Set(days).size === days.length, 'Days must not repeat')
        .openapi({ description: '0 = Sunday, 1 = Monday, ... 6 = Saturday', example: [1, 3, 5] }),
    }),
    z.strictObject({
      type: z.literal('times_per_week'),
      targetPerWeek: z.number().int().min(1).max(7),
    }),
  ])
  .openapi('Schedule');

export const createHabitSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(80),
    description: z.string().trim().max(500).optional(),
    color: colorSchema.optional(),
    icon: iconSchema.optional(),
    schedule: scheduleSchema,
    reminderTime: timeSchema.optional(),
  })
  .openapi('CreateHabitRequest');

/**
 * Every field is optional; only what is sent gets changed. Nullable fields can
 * be set to null to clear them.
 */
export const updateHabitSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(80).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    color: colorSchema.nullable().optional(),
    icon: iconSchema.nullable().optional(),
    schedule: scheduleSchema.optional(),
    reminderTime: timeSchema.nullable().optional(),
    archived: z.boolean().optional(),
  })
  .openapi('UpdateHabitRequest');

export const habitSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    color: z.string().nullable(),
    icon: z.string().nullable(),
    schedule: scheduleSchema,
    reminderTime: z.string().nullable(),
    archived: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi('Habit');

export const habitStatsSchema = z
  .object({
    completedToday: z.boolean(),
    currentStreak: z.number().int().min(0),
    longestStreak: z.number().int().min(0),
    streakUnit: z.enum(['days', 'weeks']),
    totalCheckins: z.number().int().min(0),
    range: z.object({
      days: z.number().int().openapi({ description: 'Length of the window ending today.' }),
      completed: z.number().int(),
      scheduled: z.number().int(),
      rate: z.number().min(0).max(1),
    }),
  })
  .openapi('HabitStats');

export const habitWithStatsSchema = habitSchema
  .extend({ stats: habitStatsSchema })
  .openapi('HabitWithStats');

export const habitIdParamSchema = z.object({
  habitId: z.string().min(1).openapi({ description: 'Habit id' }),
});
