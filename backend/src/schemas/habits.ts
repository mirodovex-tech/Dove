import { z } from '@hono/zod-openapi';
import { isValidDateString } from '../lib/dates.js';
import { sanitizeText } from '../lib/sanitize.js';

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour such as #4F46E5');

const iconSchema = z.string().trim().min(1).max(16);

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time such as 07:30');

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine(isValidDateString, 'Not a real calendar date');

export const TIME_OF_DAY_VALUES = ['morning', 'afternoon', 'evening', 'anytime'] as const;
export const ENERGY_LEVEL_VALUES = ['low', 'medium', 'deep'] as const;

/**
 * When a habit is meant to be done. Supports daily, specific weekdays,
 * times per week, every N days, and monthly on day 1..31.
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
    z.strictObject({
      type: z.literal('every_n_days'),
      intervalDays: z.number().int().min(2).max(365),
    }),
    z.strictObject({
      type: z.literal('monthly'),
      dayOfMonth: z.number().int().min(1).max(31),
    }),
  ])
  .openapi('Schedule');

export const createHabitSchema = z
  .object({
    name: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(1, 'Name is required').max(80)),
    description: z.string().trim().transform(sanitizeText).pipe(z.string().max(1200)).optional(),
    color: colorSchema.optional(),
    icon: iconSchema.optional(),
    schedule: scheduleSchema,
    startDate: dateSchema.optional(),
    endDate: dateSchema.optional(),
    startTime: timeSchema.optional(),
    durationMinutes: z.number().int().min(5).max(480).optional(),
    timeOfDay: z.enum(TIME_OF_DAY_VALUES).optional(),
    energyLevel: z.enum(ENERGY_LEVEL_VALUES).optional(),
    stackedAfterHabitId: z.string().min(1).optional(),
    targetValue: z.number().int().min(1).max(100_000).optional(),
    targetUnit: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(1).max(24))
      .optional(),
    minimumLabel: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(1).max(80))
      .optional(),
    reminderTime: timeSchema.optional(),
  })
  .openapi('CreateHabitRequest');

/**
 * Every field is optional; only what is sent gets changed. Nullable fields can
 * be set to null to clear them.
 */
export const updateHabitSchema = z
  .object({
    name: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(1, 'Name is required').max(80))
      .optional(),
    description: z
      .union([z.string().trim().transform(sanitizeText).pipe(z.string().max(1200)), z.null()])
      .optional(),
    color: colorSchema.nullable().optional(),
    icon: iconSchema.nullable().optional(),
    schedule: scheduleSchema.optional(),
    startDate: dateSchema.nullable().optional(),
    endDate: dateSchema.nullable().optional(),
    startTime: timeSchema.nullable().optional(),
    durationMinutes: z.number().int().min(5).max(480).nullable().optional(),
    timeOfDay: z.enum(TIME_OF_DAY_VALUES).nullable().optional(),
    energyLevel: z.enum(ENERGY_LEVEL_VALUES).nullable().optional(),
    stackedAfterHabitId: z.string().min(1).nullable().optional(),
    targetValue: z.number().int().min(1).max(100_000).nullable().optional(),
    targetUnit: z
      .union([z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(24)), z.null()])
      .optional(),
    minimumLabel: z
      .union([z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(80)), z.null()])
      .optional(),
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
    startDate: z.string().nullable(),
    endDate: z.string().nullable(),
    startTime: z.string().nullable(),
    durationMinutes: z.number().int().nullable(),
    timeOfDay: z.enum(TIME_OF_DAY_VALUES).nullable(),
    energyLevel: z.enum(ENERGY_LEVEL_VALUES).nullable(),
    stackedAfterHabitId: z.string().nullable(),
    targetValue: z.number().int().nullable(),
    targetUnit: z.string().nullable(),
    minimumLabel: z.string().nullable(),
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
