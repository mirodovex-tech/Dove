import {
  checkTimeBlocks,
  timeBlocksSchema,
  convertUtcTime,
  utcTimeSchema,
} from './time-verification.js';
import { createConnectorTools } from '../connectors/tools.js';
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { checkins, habitOverrides, habits, type HabitRow } from '../../db/schema.js';
import { addDays, isValidDateString, todayInTimezone } from '../../lib/dates.js';
import { AppError } from '../../lib/errors.js';
import { describeSchedule } from '../../lib/schedules.js';
import { calculateStreaks, isScheduledOn } from '../../lib/streaks.js';
import { assertCanCreateHabits, assertCanReschedule } from '../../lib/subscriptions.js';
import { awardHabitCompletionRewards } from '../../lib/dove-tokens.js';
import { createHabitSchema } from '../../schemas/habits.js';
import {
  buildStats,
  getCheckinDatesByHabit,
  toSchedule,
  toScheduleColumns,
} from '../../services/habits.js';
import { buildDaySchedule } from '../../services/schedule.js';
import type { AuthUser } from '../../types.js';
import { toStrictJsonSchema } from './json-schema.js';
import {
  modelScheduleSchema,
  toHabitProposal,
  toSchedule as toModelSchedule,
} from './proposals.js';
import type { ToolDefinition } from './types.js';
import { BODY_PARTS_STUDY_GUIDE, WORKOUT_ENCYCLOPEDIA } from './workouts.js';

export type ToolOutcome = {
  /** What happened, in a sentence for the user. */
  summary: string;
  /** What is sent back to the model. */
  data: unknown;
};

/** A problem the model can fix, such as naming a habit that does not exist. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

type Tool = {
  name: string;
  description: string;
  parameters: z.ZodType;
  run(args: unknown): Promise<ToolOutcome> | ToolOutcome;
};

function defineTool<S extends z.ZodType>(tool: {
  name: string;
  description: string;
  parameters: S;
  run(args: z.output<S>): Promise<ToolOutcome> | ToolOutcome;
}): Tool {
  // `execute` validates arguments with `parameters` before calling `run`,
  // which is what makes this cast safe.
  return tool as unknown as Tool;
}

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.map(String).join('.') || 'arguments'}: ${issue.message}`)
    .join('; ');
}

const dateArg = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine(isValidDateString, 'Not a real calendar date');

const timeArg = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time HH:MM such as 09:00');

/**
 * The actions the chat assistant can take. Every tool works only on the
 * signed-in user's own data.
 */
export function createAssistantTools(db: AppDatabase, user: AuthUser) {
  const today = todayInTimezone(user.timezone);

  /** Finds a habit by id, or by exact name if the model used the name. */
  async function resolveHabit(idOrName: string): Promise<HabitRow> {
    const [byId] = await db
      .select()
      .from(habits)
      .where(and(eq(habits.id, idOrName), eq(habits.userId, user.id)))
      .limit(1);
    if (byId) return byId;

    const [byName] = await db
      .select()
      .from(habits)
      .where(
        and(eq(habits.userId, user.id), sql`lower(${habits.name}) = ${idOrName.toLowerCase()}`),
      )
      .limit(1);
    if (byName) return byName;

    throw new ToolError(
      `No habit has the id or name "${idOrName}". Call list_habits to see what exists.`,
    );
  }

  function resolveDate(value: string | null): string {
    const date = value ?? today;
    if (date > today) throw new ToolError(`That date is in the future. Today is ${today}.`);
    return date;
  }

  const tools: Tool[] = [
    ...createConnectorTools(db, user.id),
    defineTool({
      name: 'check_time_blocks',
      description:
        'Verify ordered non-overlapping same-day HH:MM blocks. Computes active/elapsed/gap minutes and compares expected elapsed duration. Read-only, never schedules anything. For overnight ranges use explicit dates instead of guessing.',
      parameters: timeBlocksSchema,
      run: (args) => ({
        summary: 'Calculated time-block durations; nothing saved.',
        data: checkTimeBlocks(args),
      }),
    }),
    defineTool({
      name: 'convert_utc_time',
      description:
        'Convert an explicit dated UTC instant (Z) to local date/time and offset in an IANA zone using the runtime timezone database. Read-only. Call for actual timezone/DST conversions; never guess an instant from ambiguous local wall time.',
      parameters: utcTimeSchema,
      run: (args) => ({
        summary: 'Calculated local time from UTC; nothing saved.',
        data: convertUtcTime(args),
      }),
    }),
    defineTool({
      name: 'list_habits',
      description:
        "List the user's habits with their schedule, whether they are done today and their current streak. Call this before acting on a habit to get its id.",
      parameters: z.object({
        includeArchived: z.boolean().describe('True to include archived habits as well.'),
      }),
      run: async ({ includeArchived }) => {
        const rows = await db
          .select()
          .from(habits)
          .where(
            and(
              eq(habits.userId, user.id),
              includeArchived ? undefined : isNull(habits.archivedAt),
            ),
          )
          .orderBy(asc(habits.createdAt));
        const datesByHabit = await getCheckinDatesByHabit(db, user.id);

        return {
          summary: `Listed ${rows.length} ${rows.length === 1 ? 'habit' : 'habits'}`,
          data: {
            today,
            habits: rows.map((row) => {
              const dates = datesByHabit.get(row.id) ?? [];
              const streaks = calculateStreaks(toSchedule(row), dates, today, user.weekStartsOn);
              return {
                id: row.id,
                name: row.name,
                schedule: describeSchedule(toSchedule(row)),
                startTime: row.startTime,
                durationMinutes: row.durationMinutes,
                timeOfDay: row.timeOfDay,
                archived: row.archivedAt !== null,
                completedToday: dates.includes(today),
                currentStreak: streaks.currentStreak,
                streakUnit: streaks.streakUnit,
              };
            }),
          },
        };
      },
    }),

    defineTool({
      name: 'create_habit',
      description: 'Create a new habit for the user.',
      parameters: z.object({
        name: z.string().min(1).max(80).describe('Short, concrete, in the imperative.'),
        description: z.string().max(500).nullable().describe('Optional detail, or null.'),
        icon: z.string().max(16).nullable().describe('A single emoji, or null.'),
        color: z.string().max(20).nullable().describe('A hex colour such as #4F46E5, or null.'),
        schedule: modelScheduleSchema,
        reminderTime: timeArg.nullable().describe('24-hour time HH:MM, or null.'),
      }),
      run: async (args) => {
        try {
          await assertCanCreateHabits(db, user, 1);
        } catch (error) {
          if (error instanceof AppError) {
            throw new ToolError(error.message);
          }
          throw error;
        }

        const proposal = toHabitProposal({ ...args, reason: null });
        const parsed = createHabitSchema.safeParse({
          name: proposal.name,
          description: proposal.description ?? undefined,
          icon: proposal.icon ?? undefined,
          color: proposal.color ?? undefined,
          schedule: proposal.schedule,
          reminderTime: args.reminderTime ?? undefined,
        });
        if (!parsed.success) {
          throw new ToolError(`That habit is not valid: ${formatIssues(parsed.error)}`);
        }

        const now = new Date().toISOString();
        const row: HabitRow = {
          id: randomUUID(),
          userId: user.id,
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          color: parsed.data.color ?? null,
          icon: parsed.data.icon ?? null,
          ...toScheduleColumns(parsed.data.schedule),
          startDate: parsed.data.startDate ?? null,
          endDate: parsed.data.endDate ?? null,
          startTime: parsed.data.startTime ?? proposal.startTime ?? null,
          durationMinutes: parsed.data.durationMinutes ?? proposal.durationMinutes ?? null,
          timeOfDay: parsed.data.timeOfDay ?? proposal.timeOfDay ?? null,
          energyLevel: parsed.data.energyLevel ?? proposal.energyLevel ?? null,
          stackedAfterHabitId: null,
          targetValue: parsed.data.targetValue ?? proposal.targetValue ?? null,
          targetUnit: parsed.data.targetUnit ?? proposal.targetUnit ?? null,
          minimumLabel: parsed.data.minimumLabel ?? proposal.minimumLabel ?? null,
          reminderTime: parsed.data.reminderTime ?? null,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        await db.insert(habits).values(row);

        const schedule = describeSchedule(parsed.data.schedule);
        return {
          summary: `Created habit "${row.name}" (${schedule})`,
          data: { id: row.id, name: row.name, schedule },
        };
      },
    }),

    defineTool({
      name: 'update_habit',
      description: 'Rename a habit, change its schedule, or archive or restore it.',
      parameters: z.object({
        habitId: z.string().describe("The habit's id from list_habits."),
        name: z
          .string()
          .min(1)
          .max(80)
          .nullable()
          .describe('A new name, or null to keep the current one.'),
        schedule: modelScheduleSchema
          .nullable()
          .describe('A new schedule, or null to keep the current one.'),
        archived: z
          .boolean()
          .nullable()
          .describe('true to archive, false to restore, null to leave unchanged.'),
      }),
      run: async ({ habitId, name, schedule, archived }) => {
        const habit = await resolveHabit(habitId);
        if (archived === false && habit.archivedAt !== null) {
          try {
            await assertCanCreateHabits(db, user, 1);
          } catch (err) {
            throw new ToolError(err instanceof Error ? err.message : 'Habit limit reached.');
          }
        }
        const now = new Date().toISOString();

        await db
          .update(habits)
          .set({
            ...(name !== null ? { name: name.trim() } : {}),
            ...(schedule !== null ? toScheduleColumns(toModelSchedule(schedule)) : {}),
            ...(archived !== null ? { archivedAt: archived ? now : null } : {}),
            updatedAt: now,
          })
          .where(eq(habits.id, habit.id));

        const [updatedRow] = await db.select().from(habits).where(eq(habits.id, habit.id)).limit(1);
        const updated = updatedRow ?? habit;
        const scheduleText = describeSchedule(toSchedule(updated));
        return {
          summary: `Updated habit "${updated.name}"`,
          data: {
            id: updated.id,
            name: updated.name,
            schedule: scheduleText,
            archived: updated.archivedAt !== null,
          },
        };
      },
    }),

    defineTool({
      name: 'delete_habit',
      description:
        'Permanently delete a habit and all of its check-ins. Only call this after the user has confirmed.',
      parameters: z.object({
        habitId: z.string().describe("The habit's id from list_habits."),
      }),
      run: async ({ habitId }) => {
        const habit = await resolveHabit(habitId);
        await db.delete(habits).where(eq(habits.id, habit.id));
        return { summary: `Deleted habit "${habit.name}"`, data: { id: habit.id, deleted: true } };
      },
    }),

    defineTool({
      name: 'log_checkin',
      description: 'Mark a habit as done on a date.',
      parameters: z.object({
        habitId: z.string().describe("The habit's id from list_habits."),
        date: dateArg.nullable().describe('The date, YYYY-MM-DD. Null means today.'),
      }),
      run: async ({ habitId, date }) => {
        const habit = await resolveHabit(habitId);
        const day = resolveDate(date);

        const [existing] = await db
          .select({ id: checkins.id })
          .from(checkins)
          .where(and(eq(checkins.habitId, habit.id), eq(checkins.date, day)))
          .limit(1);
        if (existing) {
          return {
            summary: `"${habit.name}" was already done on ${day}`,
            data: { habitId: habit.id, date: day, alreadyDone: true },
          };
        }

        const now = new Date().toISOString();
        await db.insert(checkins).values({
          id: randomUUID(),
          habitId: habit.id,
          userId: user.id,
          date: day,
          note: null,
          progressValue: habit.targetValue ?? null,
          isMinimum: false,
          status: 'completed',
          createdAt: now,
          updatedAt: now,
        });
        const reward = await awardHabitCompletionRewards(db, user, habit, day);

        return {
          summary: `Marked "${habit.name}" done on ${day}`,
          data: { habitId: habit.id, date: day, alreadyDone: false, tokenReward: reward },
        };
      },
    }),

    defineTool({
      name: 'reschedule_habit',
      description: 'Move one scheduled habit occurrence to another date or time slot.',
      parameters: z.object({
        habitId: z.string().describe("The habit's id from list_habits."),
        originalDate: dateArg.describe('Original date YYYY-MM-DD.'),
        movedToDate: dateArg.describe('Target date YYYY-MM-DD.'),
        startTime: timeArg.nullable().describe('Optional new HH:MM start time, or null.'),
      }),
      run: async ({ habitId, originalDate, movedToDate, startTime }) => {
        const habit = await resolveHabit(habitId);
        try {
          await assertCanReschedule(db, user);
        } catch (err) {
          throw new ToolError(err instanceof Error ? err.message : 'Reschedule limit reached.');
        }
        const now = new Date().toISOString();
        await db
          .insert(habitOverrides)
          .values({
            id: randomUUID(),
            habitId: habit.id,
            userId: user.id,
            originalDate,
            movedToDate,
            startTime: startTime ?? habit.startTime ?? null,
            createdAt: now,
          })
          .onConflictDoUpdate({
            target: [habitOverrides.habitId, habitOverrides.originalDate],
            set: { movedToDate, startTime: startTime ?? habit.startTime ?? null },
          });
        return {
          summary: `Moved "${habit.name}" from ${originalDate} to ${movedToDate}${startTime ? ` at ${startTime}` : ''}`,
          data: { habitId: habit.id, originalDate, movedToDate, startTime },
        };
      },
    }),

    defineTool({
      name: 'get_consistency_report',
      description:
        'Compute deep habit performance analytics: 7-day & 30-day Consistency Score, top streak, weakest/at-risk habit, today completion ratio, and schedule conflicts.',
      parameters: z.object({
        days: z
          .number()
          .int()
          .min(7)
          .max(90)
          .nullable()
          .describe('Window in days (default 30), or null.'),
      }),
      run: async ({ days }) => {
        const windowDays = days ?? 30;
        const rows = await db
          .select()
          .from(habits)
          .where(and(eq(habits.userId, user.id), isNull(habits.archivedAt)))
          .orderBy(asc(habits.createdAt));
        const datesByHabit = await getCheckinDatesByHabit(db, user.id);
        const daySchedule = await buildDaySchedule(db, user, today);

        if (rows.length === 0) {
          return {
            summary: 'No active habits yet for consistency analysis',
            data: { today, activeCount: 0, consistencyScore: 0, habits: [] },
          };
        }

        const habitMetrics = rows.map((row) => {
          const dates = datesByHabit.get(row.id) ?? [];
          const stats7 = buildStats(row, dates, today, user, 7);
          const statsWindow = buildStats(row, dates, today, user, windowDays);
          return {
            id: row.id,
            name: row.name,
            completedToday: stats7.completedToday,
            currentStreak: stats7.currentStreak,
            longestStreak: stats7.longestStreak,
            rate7d: Math.round(stats7.range.rate * 100),
            rateWindow: Math.round(statsWindow.range.rate * 100),
            timeOfDay: row.timeOfDay ?? 'anytime',
          };
        });

        const avg7 = Math.round(
          habitMetrics.reduce((acc, h) => acc + h.rate7d, 0) / habitMetrics.length,
        );
        const avgWindow = Math.round(
          habitMetrics.reduce((acc, h) => acc + h.rateWindow, 0) / habitMetrics.length,
        );
        const sortedByStreak = [...habitMetrics].sort((a, b) => b.currentStreak - a.currentStreak);
        const sortedByRisk = [...habitMetrics].sort((a, b) => a.rate7d - b.rate7d);

        return {
          summary: `Analyzed ${rows.length} habits (${avg7}% 7-day consistency)`,
          data: {
            today,
            activeCount: rows.length,
            consistencyScore7d: avg7,
            consistencyScoreWindow: avgWindow,
            windowDays,
            todayCompleted: daySchedule.summary.completed,
            todayTotal: daySchedule.summary.total,
            todayRemaining: daySchedule.summary.remaining,
            freeMinutesToday: daySchedule.availability.freeMinutes,
            conflictsToday: daySchedule.conflicts.map((c: { message: string }) => c.message),
            topHabit: sortedByStreak[0] ?? null,
            atRiskHabit: sortedByRisk[0] ?? null,
            habits: habitMetrics,
          },
        };
      },
    }),

    defineTool({
      name: 'batch_checkin',
      description:
        'Log check-ins for multiple habits at once (or all remaining pending habits today) in a single step.',
      parameters: z.object({
        habitIdsOrNames: z
          .array(z.string().min(1))
          .max(20)
          .nullable()
          .describe(
            'Specific habit IDs or names to mark done, or null to mark ALL remaining due habits today.',
          ),
        date: dateArg.nullable().describe('Target date YYYY-MM-DD, or null for today.'),
      }),
      run: async ({ habitIdsOrNames, date }) => {
        const day = resolveDate(date);
        const targetRows: HabitRow[] =
          habitIdsOrNames && habitIdsOrNames.length > 0
            ? await Promise.all(habitIdsOrNames.map((item) => resolveHabit(item)))
            : (
                await db
                  .select()
                  .from(habits)
                  .where(and(eq(habits.userId, user.id), isNull(habits.archivedAt)))
              ).filter((row) =>
                isScheduledOn(toSchedule(row), day, {
                  startDate: row.startDate,
                  endDate: row.endDate,
                  anchorDate: row.startDate ?? row.createdAt.slice(0, 10),
                }),
              );

        const now = new Date().toISOString();
        const completedNames: string[] = [];
        const completedRows: HabitRow[] = [];
        let alreadyDoneCount = 0;

        await db.transaction(async (tx) => {
          for (const habit of targetRows) {
            const [existing] = await tx
              .select({ id: checkins.id })
              .from(checkins)
              .where(and(eq(checkins.habitId, habit.id), eq(checkins.date, day)))
              .limit(1);
            if (existing) {
              alreadyDoneCount += 1;
              continue;
            }
            await tx.insert(checkins).values({
              id: randomUUID(),
              habitId: habit.id,
              userId: user.id,
              date: day,
              note: null,
              progressValue: habit.targetValue ?? null,
              isMinimum: false,
              status: 'completed',
              createdAt: now,
              updatedAt: now,
            });
            completedNames.push(habit.name);
            completedRows.push(habit);
          }
        });

        for (const h of completedRows) {
          await awardHabitCompletionRewards(db, user, h, day);
        }

        return {
          summary:
            completedNames.length > 0
              ? `Marked ${completedNames.length} ${completedNames.length === 1 ? 'habit' : 'habits'} done on ${day}`
              : `All ${alreadyDoneCount} matching habits were already completed on ${day}`,
          data: { date: day, completedNames, alreadyDoneCount },
        };
      },
    }),

    defineTool({
      name: 'suggest_free_slot',
      description:
        'Find open time slots in the user schedule between wake/sleep hours, work windows, calendar busy blocks, and already-timed habits.',
      parameters: z.object({
        date: dateArg.nullable().describe('Target date YYYY-MM-DD (default today), or null.'),
        durationMinutes: z
          .number()
          .int()
          .min(5)
          .max(240)
          .nullable()
          .describe('Desired duration in minutes (default 30).'),
      }),
      run: async ({ date, durationMinutes }) => {
        const targetDate = date ?? today;
        if (targetDate < addDays(today, -1)) {
          throw new ToolError(`Choose today (${today}) or an upcoming date.`);
        }
        const duration = durationMinutes ?? 30;
        const sched = await buildDaySchedule(db, user, targetDate);

        const parseMin = (hhmm: string) => {
          const [h, m] = hhmm.split(':').map(Number);
          return h * 60 + m;
        };
        const fmtMin = (mins: number) =>
          `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

        const wake = parseMin(user.wakeTime || '06:30');
        const sleep = parseMin(user.sleepTime || '22:30');
        const occupied: Array<{ start: number; end: number }> = [];

        for (const b of sched.busyBlocks) {
          occupied.push({ start: parseMin(b.startTime), end: parseMin(b.endTime) });
        }
        for (const h of sched.habits) {
          if (h.startTime) {
            const s = parseMin(h.startTime);
            occupied.push({ start: s, end: s + (h.durationMinutes ?? 30) });
          }
        }
        occupied.sort((a, b) => a.start - b.start);

        const slots: Array<{ startTime: string; endTime: string; minutesAvailable: number }> = [];
        let cursor = wake;
        for (const block of occupied) {
          if (block.start - cursor >= duration) {
            slots.push({
              startTime: fmtMin(cursor),
              endTime: fmtMin(block.start),
              minutesAvailable: block.start - cursor,
            });
          }
          cursor = Math.max(cursor, block.end);
        }
        if (sleep - cursor >= duration) {
          slots.push({
            startTime: fmtMin(cursor),
            endTime: fmtMin(sleep),
            minutesAvailable: sleep - cursor,
          });
        }

        return {
          summary: `Found ${slots.length} open slot(s) of at least ${duration} min on ${targetDate}`,
          data: {
            date: targetDate,
            requestedMinutes: duration,
            freeMinutesTotal: sched.availability.freeMinutes,
            conflicts: sched.conflicts.map((c: { message: string }) => c.message),
            openSlots: slots.slice(0, 6),
          },
        };
      },
    }),

    defineTool({
      name: 'get_habit_history',
      description:
        'Retrieve recent check-in history, notes, partial progress, and streak details for one habit.',
      parameters: z.object({
        habitIdOrName: z.string().min(1).describe("The habit's id or exact name."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(30)
          .nullable()
          .describe('How many recent check-ins to return (default 14).'),
      }),
      run: async ({ habitIdOrName, limit }) => {
        const habit = await resolveHabit(habitIdOrName);
        const rows = await db
          .select()
          .from(checkins)
          .where(and(eq(checkins.habitId, habit.id), eq(checkins.userId, user.id)))
          .orderBy(desc(checkins.date))
          .limit(limit ?? 14);
        const allDates = (await getCheckinDatesByHabit(db, user.id)).get(habit.id) ?? [];
        const streaks = calculateStreaks(toSchedule(habit), allDates, today, user.weekStartsOn);

        return {
          summary: `Retrieved ${rows.length} recent check-ins for "${habit.name}"`,
          data: {
            id: habit.id,
            name: habit.name,
            schedule: describeSchedule(toSchedule(habit)),
            currentStreak: streaks.currentStreak,
            longestStreak: streaks.longestStreak,
            recentCheckins: rows.map((r) => ({
              date: r.date,
              status: r.status,
              progressValue: r.progressValue,
              isMinimum: Boolean(r.isMinimum),
              note: r.note,
            })),
          },
        };
      },
    }),

    defineTool({
      name: 'undo_checkin',
      description: 'Remove a check-in, for example when the user says they marked it by mistake.',
      parameters: z.object({
        habitId: z.string().describe("The habit's id from list_habits."),
        date: dateArg.nullable().describe('The date, YYYY-MM-DD. Null means today.'),
      }),
      run: async ({ habitId, date }) => {
        const habit = await resolveHabit(habitId);
        const day = resolveDate(date);

        const deleted = await db
          .delete(checkins)
          .where(and(eq(checkins.habitId, habit.id), eq(checkins.date, day)))
          .returning({ id: checkins.id });
        if (deleted.length === 0) {
          throw new ToolError(`"${habit.name}" has no check-in on ${day}.`);
        }

        return {
          summary: `Removed the check-in for "${habit.name}" on ${day}`,
          data: { habitId: habit.id, date: day, removed: true },
        };
      },
    }),

    defineTool({
      name: 'study_workout_body_parts',
      description:
        'Look up exercises, the exact muscles and body parts they strengthen, how they help the body, and step-by-step instructions.',
      parameters: z.object({
        bodyRegion: z
          .enum(['all', 'chest', 'back', 'shoulders', 'arms', 'core', 'legs', 'cardio_mobility'])
          .nullable()
          .describe('Specific body region to study, or "all" / null for overview.'),
      }),
      run: ({ bodyRegion }) => {
        const region = bodyRegion && bodyRegion !== 'all' ? bodyRegion : null;
        const guides = region
          ? BODY_PARTS_STUDY_GUIDE.filter((g) => g.region === region)
          : BODY_PARTS_STUDY_GUIDE;
        const exercises = region
          ? WORKOUT_ENCYCLOPEDIA.filter((ex) => ex.bodyRegion === region)
          : WORKOUT_ENCYCLOPEDIA.slice(0, 14);
        return {
          summary: `Studied ${guides.length} body region(s) and ${exercises.length} exercise(s)`,
          data: {
            bodyParts: guides,
            exercises: exercises.map((e) => ({
              name: e.name,
              bodyPartLabel: e.bodyPartLabel,
              musclesTargeted: e.musclesTargeted,
              howItHelps: e.howItHelps,
              type: e.type,
              sets: e.sets,
              reps: e.reps,
              durationSeconds: e.durationSeconds,
              instructions: e.instructions,
            })),
          },
        };
      },
    }),
  ];

  return {
    definitions: tools.map(
      (tool): ToolDefinition => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description,
          parameters: toStrictJsonSchema(tool.parameters),
        },
      }),
    ),

    /** Validates the arguments and runs the tool. Throws ToolError on failure. */
    async execute(name: string, args: unknown): Promise<ToolOutcome> {
      const tool = tools.find((candidate) => candidate.name === name);
      if (!tool) throw new ToolError(`There is no tool called "${name}".`);

      let normalizedArgs = args;
      if (args && typeof args === 'object' && !Array.isArray(args)) {
        const record = { ...(args as Record<string, unknown>) };
        if (name === 'create_habit') {
          if (record.description === undefined) record.description = null;
          if (record.icon === undefined) record.icon = null;
          if (record.color === undefined) record.color = null;
          if (record.reminderTime === undefined) record.reminderTime = null;
        }
        if (
          (name === 'create_habit' || name === 'update_habit') &&
          record.schedule &&
          typeof record.schedule === 'object'
        ) {
          const sched = { ...(record.schedule as Record<string, unknown>) };
          if (sched.daysOfWeek === undefined) sched.daysOfWeek = null;
          if (sched.targetPerWeek === undefined) sched.targetPerWeek = null;
          record.schedule = sched;
        }
        normalizedArgs = record;
      }

      const parsed = tool.parameters.safeParse(normalizedArgs);
      if (!parsed.success) {
        throw new ToolError(`Invalid arguments for ${name}: ${formatIssues(parsed.error)}`);
      }
      return await tool.run(parsed.data);
    },
  };
}
