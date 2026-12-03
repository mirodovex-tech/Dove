import { z } from '@hono/zod-openapi';
import { workWindowSchema } from './auth.js';
import { CHECKIN_STATUS_VALUES } from './checkins.js';
import { dateStringSchema } from './common.js';
import { ENERGY_LEVEL_VALUES, habitSchema, TIME_OF_DAY_VALUES } from './habits.js';

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time such as 07:30');

/** A habit as it appears on the daily screen, with its status and schedule context for that day. */
export const todayHabitSchema = habitSchema
  .omit({ archived: true, createdAt: true, updatedAt: true })
  .extend({
    effectiveSection: z.enum(TIME_OF_DAY_VALUES),
    stackedAfterHabitName: z.string().nullable(),
    completed: z.boolean(),
    status: z.enum(['pending', ...CHECKIN_STATUS_VALUES]),
    progressValue: z.number().int().nullable(),
    isMinimum: z.boolean(),
    note: z.string().nullable(),
    isRescheduled: z.boolean(),
    originalDate: z.string().nullable(),
    conflicts: z.array(z.string()),
    energyLevel: z.enum(ENERGY_LEVEL_VALUES).nullable(),
  })
  .openapi('TodayHabit');

export const scheduleConflictSchema = z
  .object({
    habitId: z.string(),
    habitName: z.string(),
    type: z.enum(['habit_overlap', 'busy_conflict', 'work_conflict', 'outside_awake']),
    message: z.string(),
    withTitle: z.string().optional(),
    startTime: z.string(),
    endTime: z.string(),
  })
  .openapi('ScheduleConflict');

export const missedSuggestionSchema = z
  .object({
    habitId: z.string(),
    habitName: z.string(),
    icon: z.string().nullable(),
    color: z.string().nullable(),
    originalDate: dateStringSchema,
    suggestedStartTime: z.string().nullable(),
    durationMinutes: z.number().int(),
    reason: z.string(),
  })
  .openapi('MissedSuggestion');

export const busyBlockSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    date: dateStringSchema,
    startTime: z.string(),
    endTime: z.string(),
    source: z.string(),
  })
  .openapi('BusyBlock');

export const todayResponseSchema = z
  .object({
    date: dateStringSchema,
    timezone: z.string(),
    isVacation: z.boolean(),
    vacationStart: z.string().nullable(),
    vacationEnd: z.string().nullable(),
    availability: z.object({
      wakeTime: z.string(),
      sleepTime: z.string(),
      workHoursJson: z.array(workWindowSchema),
      totalAvailableMinutes: z.number().int(),
      plannedMinutes: z.number().int(),
      busyMinutes: z.number().int(),
      freeMinutes: z.number().int(),
      overbooked: z.boolean(),
    }),
    habits: z.array(todayHabitSchema),
    conflicts: z.array(scheduleConflictSchema),
    busyBlocks: z.array(busyBlockSchema),
    missedSuggestions: z.array(missedSuggestionSchema),
    statusCounts: z.object({
      partial: z.number().int(),
      frozen: z.number().int(),
    }),
    summary: z.object({
      total: z.number().int(),
      completed: z.number().int(),
      remaining: z.number().int(),
    }),
  })
  .openapi('TodayResponse');

export const todayQuerySchema = z.object({
  date: dateStringSchema.optional().openapi({
    description: "Defaults to today in the user's timezone.",
  }),
});

export const rescheduleRequestSchema = z
  .object({
    mode: z.enum(['single', 'auto_missed']).default('single'),
    habitId: z.string().min(1).optional(),
    originalDate: dateStringSchema.optional(),
    movedToDate: dateStringSchema.optional(),
    startTime: timeSchema.nullable().optional(),
  })
  .openapi('RescheduleRequest');
