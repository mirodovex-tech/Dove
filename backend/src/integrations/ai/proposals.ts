import { z } from 'zod';
import type { Schedule } from '../../lib/streaks.js';

/**
 * Shapes the model must answer with.
 *
 * Structured outputs handle flat objects with every field present far better
 * than nested unions or optional fields, so the model sees a flat schedule
 * with nullable parts, and these schemas are converted to the app's own shapes
 * afterwards.
 */

export const modelScheduleSchema = z
  .object({
    type: z.enum(['daily', 'specific_days', 'times_per_week', 'every_n_days', 'monthly']),
    daysOfWeek: z
      .array(z.number().int().min(0).max(6))
      .nullable()
      .describe(
        'For specific_days: the days of the week, 0 = Sunday ... 6 = Saturday. Null for other types.',
      ),
    targetPerWeek: z
      .number()
      .int()
      .min(1)
      .max(7)
      .nullable()
      .describe('For times_per_week: how many days per week. Null for other types.'),
    intervalDays: z
      .number()
      .int()
      .min(2)
      .max(365)
      .nullable()
      .optional()
      .describe('For every_n_days: repeat every N days. Null for other types.'),
    dayOfMonth: z
      .number()
      .int()
      .min(1)
      .max(31)
      .nullable()
      .optional()
      .describe('For monthly: day of month 1..31. Null for other types.'),
  })
  .superRefine((value, ctx) => {
    if (value.type === 'specific_days' && (!value.daysOfWeek || value.daysOfWeek.length === 0)) {
      ctx.addIssue({
        code: 'custom',
        message: 'specific_days needs at least one day of the week',
        path: ['daysOfWeek'],
      });
    }
    if (value.type === 'times_per_week' && value.targetPerWeek === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'times_per_week needs targetPerWeek',
        path: ['targetPerWeek'],
      });
    }
    if (
      value.type === 'every_n_days' &&
      (value.intervalDays === null || value.intervalDays === undefined)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'every_n_days needs intervalDays',
        path: ['intervalDays'],
      });
    }
    if (value.type === 'monthly' && (value.dayOfMonth === null || value.dayOfMonth === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'monthly needs dayOfMonth',
        path: ['dayOfMonth'],
      });
    }
  });

export const modelHabitSchema = z.object({
  name: z.string().trim().min(1).max(80).describe('Short, concrete, in the imperative.'),
  description: z
    .string()
    .trim()
    .max(1200)
    .nullable()
    .describe(
      'Actionable protocol: exact exercises/sets/reps/rest or concrete practice steps and progression rule, or null.',
    ),
  icon: z.string().max(16).nullable().describe('A single emoji that fits the habit, or null.'),
  color: z.string().max(20).nullable().describe('A hex colour such as #4F46E5, or null.'),
  schedule: modelScheduleSchema,
  startTime: z
    .string()
    .max(5)
    .nullable()
    .optional()
    .describe('Optional 24h HH:MM time block, e.g. 07:30, or null.'),
  durationMinutes: z
    .number()
    .int()
    .min(5)
    .max(480)
    .nullable()
    .optional()
    .describe('Optional duration in minutes, e.g. 20, or null.'),
  timeOfDay: z
    .enum(['morning', 'afternoon', 'evening', 'anytime'])
    .nullable()
    .optional()
    .describe('Optional day section, or null.'),
  energyLevel: z
    .enum(['low', 'medium', 'deep'])
    .nullable()
    .optional()
    .describe('Optional focus energy level, or null.'),
  targetValue: z.number().int().min(1).max(100_000).nullable().optional(),
  targetUnit: z.string().trim().max(24).nullable().optional(),
  minimumLabel: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .optional()
    .describe('Optional busy-day fallback e.g. "Walk 10 mins", or null.'),
  reason: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .describe('One short sentence explaining this habit or schedule, or null.'),
});

export const parsedHabitsSchema = z.object({
  notes: z
    .string()
    .max(500)
    .nullable()
    .describe(
      'A short remark for the user, for example why nothing could be created. Null if none.',
    ),
  habits: z.array(modelHabitSchema).max(10),
});

export const habitSuggestionsSchema = z.object({
  suggestions: z.array(modelHabitSchema).min(1).max(8),
});

export const coachReviewSchema = z.object({
  thinking: z
    .string()
    .max(1000)
    .describe('In one or two sentences, work out what the data shows before writing the review.'),
  headline: z.string().max(160),
  wins: z.array(z.string().max(160)).max(3),
  watchOuts: z.array(z.string().max(160)).max(3),
  nextSteps: z.array(z.string().max(160)).max(3),
  focusHabit: z.string().max(80).nullable().describe('The name of one existing habit, or null.'),
});

export type ModelSchedule = z.infer<typeof modelScheduleSchema>;
export type ModelHabit = z.infer<typeof modelHabitSchema>;

/** A habit the AI proposes, in the shape the habits API accepts. */
export type HabitProposal = {
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  schedule: Schedule;
  startTime: string | null;
  durationMinutes: number | null;
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'anytime' | null;
  energyLevel: 'low' | 'medium' | 'deep' | null;
  targetValue: number | null;
  targetUnit: string | null;
  minimumLabel: string | null;
  reason: string | null;
};

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function toSchedule(schedule: ModelSchedule): Schedule {
  if (schedule.type === 'specific_days') {
    return {
      type: 'specific_days',
      daysOfWeek: [...new Set(schedule.daysOfWeek ?? [])].sort((a, b) => a - b),
    };
  }
  if (schedule.type === 'times_per_week') {
    return { type: 'times_per_week', targetPerWeek: schedule.targetPerWeek ?? 3 };
  }
  if (schedule.type === 'every_n_days') {
    return { type: 'every_n_days', intervalDays: schedule.intervalDays ?? 2 };
  }
  if (schedule.type === 'monthly') {
    return { type: 'monthly', dayOfMonth: schedule.dayOfMonth ?? 1 };
  }
  return { type: 'daily' };
}

/**
 * Converts a model's habit into something the habits API accepts.
 */
export function toHabitProposal(habit: ModelHabit): HabitProposal {
  const icon = habit.icon?.trim() ?? '';
  const color = habit.color?.trim() ?? '';
  const description = habit.description?.trim() ?? '';
  const reason = habit.reason?.trim() ?? '';
  const startTime = habit.startTime?.trim() ?? '';
  const targetUnit = habit.targetUnit?.trim() ?? '';
  const minimumLabel = habit.minimumLabel?.trim() ?? '';

  return {
    name: habit.name,
    description: description === '' ? null : description,
    icon: icon === '' || icon.length > 16 ? null : icon,
    color: HEX_COLOR.test(color) ? color : null,
    schedule: toSchedule(habit.schedule),
    startTime: TIME_RE.test(startTime) ? startTime : null,
    durationMinutes:
      habit.durationMinutes && habit.durationMinutes >= 5 && habit.durationMinutes <= 480
        ? habit.durationMinutes
        : null,
    timeOfDay: habit.timeOfDay ?? null,
    energyLevel: habit.energyLevel ?? null,
    targetValue: habit.targetValue && habit.targetValue >= 1 ? habit.targetValue : null,
    targetUnit: targetUnit === '' ? null : targetUnit.slice(0, 24),
    minimumLabel: minimumLabel === '' ? null : minimumLabel.slice(0, 80),
    reason: reason === '' ? null : reason,
  };
}
