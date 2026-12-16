import { and, asc, eq, isNull, or } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import {
  calendarBusyBlocks,
  checkins,
  habitOverrides,
  habits,
  type CalendarBusyBlockRow,
  type HabitOverrideRow,
  type HabitRow,
  type WorkWindow,
} from '../db/schema.js';
import { addDays, dayOfWeek, minutesToTime, timeToMinutes, todayInTimezone } from '../lib/dates.js';
import { isOnVacation, isScheduledOn } from '../lib/streaks.js';
import type { AuthUser } from '../types.js';
import { toSchedule } from './habits.js';

export type TimeSection = 'morning' | 'afternoon' | 'evening' | 'anytime';
export type EnergyLevel = 'low' | 'medium' | 'deep';

export type ScheduleConflict = {
  habitId: string;
  habitName: string;
  type: 'habit_overlap' | 'busy_conflict' | 'work_conflict' | 'outside_awake';
  message: string;
  withTitle?: string;
  startTime: string;
  endTime: string;
};

export type MissedSuggestion = {
  habitId: string;
  habitName: string;
  icon: string | null;
  color: string | null;
  originalDate: string;
  suggestedStartTime: string | null;
  durationMinutes: number;
  reason: string;
};

export type BusyInterval = {
  startMin: number;
  endMin: number;
  title: string;
};

export function resolveEffectiveSection(
  explicit: string | null | undefined,
  startTime: string | null | undefined,
): TimeSection {
  if (
    explicit === 'morning' ||
    explicit === 'afternoon' ||
    explicit === 'evening' ||
    explicit === 'anytime'
  ) {
    return explicit;
  }
  if (startTime) {
    const mins = timeToMinutes(startTime);
    if (mins < 12 * 60) return 'morning';
    if (mins < 17 * 60) return 'afternoon';
    return 'evening';
  }
  return 'anytime';
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function mergeIntervals(
  intervals: Array<{ start: number; end: number }>,
): Array<{ start: number; end: number }> {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function sumClippedMinutes(
  intervals: Array<{ start: number; end: number }>,
  winStart: number,
  winEnd: number,
): number {
  const clipped = intervals
    .map((i) => ({ start: Math.max(winStart, i.start), end: Math.min(winEnd, i.end) }))
    .filter((i) => i.end > i.start);
  return mergeIntervals(clipped).reduce((sum, i) => sum + (i.end - i.start), 0);
}

export function getWorkWindowsForDate(workHoursJson: WorkWindow[], date: string): BusyInterval[] {
  const dow = dayOfWeek(date);
  return workHoursJson
    .filter((w) => w.days.includes(dow))
    .map((w) => ({
      startMin: timeToMinutes(w.start),
      endMin: timeToMinutes(w.end),
      title: w.label?.trim() || 'Work hours',
    }))
    .filter((w) => w.endMin > w.startMin);
}

export function findFreeSlot(options: {
  wakeTime: string;
  sleepTime: string;
  blocked: Array<{ start: number; end: number }>;
  durationMinutes: number;
  preferredSection?: TimeSection;
}): string | null {
  const wakeMin = timeToMinutes(options.wakeTime);
  const sleepMin = timeToMinutes(options.sleepTime);
  if (sleepMin <= wakeMin) return null;

  const merged = mergeIntervals(
    options.blocked
      .map((b) => ({ start: Math.max(wakeMin, b.start), end: Math.min(sleepMin, b.end) }))
      .filter((b) => b.end > b.start),
  );

  const gaps: Array<{ start: number; end: number }> = [];
  let cursor = wakeMin;
  for (const block of merged) {
    if (block.start > cursor) gaps.push({ start: cursor, end: block.start });
    cursor = Math.max(cursor, block.end);
  }
  if (cursor < sleepMin) gaps.push({ start: cursor, end: sleepMin });

  const candidates = gaps.filter((g) => g.end - g.start >= options.durationMinutes);
  if (candidates.length === 0) return null;

  if (options.preferredSection === 'afternoon') {
    const afternoon = candidates.find((g) => g.end - options.durationMinutes >= 12 * 60);
    if (afternoon) return minutesToTime(Math.max(afternoon.start, 12 * 60));
  } else if (options.preferredSection === 'evening') {
    const evening = candidates.find((g) => g.end - options.durationMinutes >= 17 * 60);
    if (evening) return minutesToTime(Math.max(evening.start, 17 * 60));
  }

  return minutesToTime(candidates[0].start);
}

const SECTION_RANK: Record<TimeSection, number> = {
  morning: 0,
  afternoon: 1,
  evening: 2,
  anytime: 3,
};

export async function buildDaySchedule(db: AppDatabase, user: AuthUser, date: string) {
  const today = todayInTimezone(user.timezone);

  const activeHabits = await db
    .select()
    .from(habits)
    .where(and(eq(habits.userId, user.id), isNull(habits.archivedAt)))
    .orderBy(asc(habits.createdAt));

  const habitById = new Map(activeHabits.map((h) => [h.id, h]));

  const dayCheckins = await db
    .select()
    .from(checkins)
    .where(and(eq(checkins.userId, user.id), eq(checkins.date, date)));
  const checkinByHabit = new Map(dayCheckins.map((c) => [c.habitId, c]));

  const overridesForDate = await db
    .select()
    .from(habitOverrides)
    .where(
      and(
        eq(habitOverrides.userId, user.id),
        or(eq(habitOverrides.originalDate, date), eq(habitOverrides.movedToDate, date)),
      ),
    );

  const movedAwayHabitIds = new Set<string>();
  const movedIntoDate = new Map<string, HabitOverrideRow>();
  for (const ov of overridesForDate) {
    if (ov.originalDate === date && ov.movedToDate !== date) {
      movedAwayHabitIds.add(ov.habitId);
    }
    if (ov.movedToDate === date) {
      movedIntoDate.set(ov.habitId, ov);
    }
  }

  const busyRows = await db
    .select()
    .from(calendarBusyBlocks)
    .where(and(eq(calendarBusyBlocks.userId, user.id), eq(calendarBusyBlocks.date, date)))
    .orderBy(asc(calendarBusyBlocks.startTime));

  const workWindows = getWorkWindowsForDate(user.workHoursJson, date);

  // Determine which habits appear on `date`.
  type ScheduledEntry = {
    habit: HabitRow;
    effectiveStartTime: string | null;
    isRescheduled: boolean;
    originalDate: string | null;
  };

  const entries: ScheduledEntry[] = [];
  for (const habit of activeHabits) {
    const movedIn = movedIntoDate.get(habit.id);
    if (movedIn) {
      entries.push({
        habit,
        effectiveStartTime: movedIn.startTime ?? habit.startTime ?? null,
        isRescheduled: movedIn.originalDate !== date,
        originalDate: movedIn.originalDate,
      });
      continue;
    }

    if (movedAwayHabitIds.has(habit.id)) continue;

    const scheduledNormally = isScheduledOn(toSchedule(habit), date, {
      startDate: habit.startDate,
      endDate: habit.endDate,
      anchorDate: habit.startDate ?? habit.createdAt.slice(0, 10),
    });
    if (!scheduledNormally) continue;

    entries.push({
      habit,
      effectiveStartTime: habit.startTime ?? null,
      isRescheduled: false,
      originalDate: null,
    });
  }

  // Conflict detection across timed habits, work windows, calendar busy blocks, and sleep window.
  const wakeMin = timeToMinutes(user.wakeTime);
  const sleepMin = timeToMinutes(user.sleepTime);
  const conflicts: ScheduleConflict[] = [];
  const conflictMessagesByHabit = new Map<string, string[]>();

  const addConflict = (conflict: ScheduleConflict) => {
    conflicts.push(conflict);
    const list = conflictMessagesByHabit.get(conflict.habitId);
    if (list) list.push(conflict.message);
    else conflictMessagesByHabit.set(conflict.habitId, [conflict.message]);
  };

  const timedEntries = entries
    .filter((e) => Boolean(e.effectiveStartTime))
    .map((e) => {
      const startMin = timeToMinutes(e.effectiveStartTime!);
      const dur = e.habit.durationMinutes ?? 30;
      const endMin = startMin + dur;
      return {
        habitId: e.habit.id,
        habitName: e.habit.name,
        startTime: e.effectiveStartTime!,
        endTime: minutesToTime(endMin),
        startMin,
        endMin,
      };
    });

  for (let i = 0; i < timedEntries.length; i += 1) {
    const a = timedEntries[i];

    if (sleepMin > wakeMin && (a.startMin < wakeMin || a.endMin > sleepMin)) {
      addConflict({
        habitId: a.habitId,
        habitName: a.habitName,
        type: 'outside_awake',
        message: `Outside awake hours (${user.wakeTime}–${user.sleepTime})`,
        startTime: a.startTime,
        endTime: a.endTime,
      });
    }

    for (const busy of busyRows) {
      const bStart = timeToMinutes(busy.startTime);
      const bEnd = timeToMinutes(busy.endTime);
      if (intervalsOverlap(a.startMin, a.endMin, bStart, bEnd)) {
        addConflict({
          habitId: a.habitId,
          habitName: a.habitName,
          type: 'busy_conflict',
          withTitle: busy.title,
          message: `Overlaps calendar event "${busy.title}" (${busy.startTime}–${busy.endTime})`,
          startTime: a.startTime,
          endTime: a.endTime,
        });
      }
    }

    for (const work of workWindows) {
      if (intervalsOverlap(a.startMin, a.endMin, work.startMin, work.endMin)) {
        addConflict({
          habitId: a.habitId,
          habitName: a.habitName,
          type: 'work_conflict',
          withTitle: work.title,
          message: `Overlaps ${work.title} (${minutesToTime(work.startMin)}–${minutesToTime(work.endMin)})`,
          startTime: a.startTime,
          endTime: a.endTime,
        });
      }
    }

    for (let j = i + 1; j < timedEntries.length; j += 1) {
      const b = timedEntries[j];
      if (intervalsOverlap(a.startMin, a.endMin, b.startMin, b.endMin)) {
        addConflict({
          habitId: a.habitId,
          habitName: a.habitName,
          type: 'habit_overlap',
          withTitle: b.habitName,
          message: `Overlaps "${b.habitName}" (${b.startTime}–${b.endTime})`,
          startTime: a.startTime,
          endTime: a.endTime,
        });
        addConflict({
          habitId: b.habitId,
          habitName: b.habitName,
          type: 'habit_overlap',
          withTitle: a.habitName,
          message: `Overlaps "${a.habitName}" (${a.startTime}–${a.endTime})`,
          startTime: b.startTime,
          endTime: b.endTime,
        });
      }
    }
  }

  // Sort entries by section -> startTime -> createdAt, keeping stacked habits immediately after their anchor.
  const baseItems = entries.map((entry) => {
    const h = entry.habit;
    const checkin = checkinByHabit.get(h.id);
    const rawStatus = checkin?.status;
    const status: 'pending' | 'completed' | 'partial' | 'frozen' =
      rawStatus === 'completed' || rawStatus === 'partial' || rawStatus === 'frozen'
        ? rawStatus
        : 'pending';
    const section = resolveEffectiveSection(h.timeOfDay, entry.effectiveStartTime);
    const anchor = h.stackedAfterHabitId ? habitById.get(h.stackedAfterHabitId) : undefined;
    return {
      id: h.id,
      name: h.name,
      description: h.description,
      color: h.color,
      icon: h.icon,
      schedule: toSchedule(h),
      startDate: h.startDate ?? null,
      endDate: h.endDate ?? null,
      startTime: entry.effectiveStartTime,
      durationMinutes: h.durationMinutes ?? null,
      timeOfDay: (h.timeOfDay as TimeSection | null) ?? null,
      effectiveSection: section,
      energyLevel: (h.energyLevel as EnergyLevel | null) ?? null,
      stackedAfterHabitId: h.stackedAfterHabitId ?? null,
      stackedAfterHabitName: anchor?.name ?? null,
      targetValue: h.targetValue ?? null,
      targetUnit: h.targetUnit ?? null,
      minimumLabel: h.minimumLabel ?? null,
      reminderTime: h.reminderTime,
      completed: status === 'completed',
      status,
      progressValue: checkin?.progressValue ?? null,
      isMinimum: Boolean(checkin?.isMinimum),
      note: checkin?.note ?? null,
      isRescheduled: entry.isRescheduled,
      originalDate: entry.originalDate,
      conflicts: conflictMessagesByHabit.get(h.id) ?? [],
    };
  });

  baseItems.sort((a, b) => {
    const secDiff = SECTION_RANK[a.effectiveSection] - SECTION_RANK[b.effectiveSection];
    if (secDiff !== 0) return secDiff;
    if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
    if (a.startTime) return -1;
    if (b.startTime) return 1;
    return 0;
  });

  // Re-order stacked items immediately after their anchor when both are present today.
  const ordered: typeof baseItems = [];
  const childrenByAnchor = new Map<string, typeof baseItems>();
  const itemIdsToday = new Set(baseItems.map((i) => i.id));
  for (const item of baseItems) {
    if (item.stackedAfterHabitId && itemIdsToday.has(item.stackedAfterHabitId)) {
      const list = childrenByAnchor.get(item.stackedAfterHabitId) ?? [];
      list.push(item);
      childrenByAnchor.set(item.stackedAfterHabitId, list);
    }
  }
  const placed = new Set<string>();
  const appendWithStack = (item: (typeof baseItems)[number]) => {
    if (placed.has(item.id)) return;
    placed.add(item.id);
    ordered.push(item);
    for (const child of childrenByAnchor.get(item.id) ?? []) {
      appendWithStack(child);
    }
  };
  for (const item of baseItems) {
    if (!item.stackedAfterHabitId || !itemIdsToday.has(item.stackedAfterHabitId)) {
      appendWithStack(item);
    }
  }
  for (const item of baseItems) {
    appendWithStack(item);
  }

  // Capacity summary.
  const awakeMinutes = sleepMin > wakeMin ? sleepMin - wakeMin : 16 * 60;
  const blockedIntervals = [
    ...workWindows.map((w) => ({ start: w.startMin, end: w.endMin })),
    ...busyRows.map((b) => ({ start: timeToMinutes(b.startTime), end: timeToMinutes(b.endTime) })),
  ];
  const busyPlusWorkMinutes =
    sleepMin > wakeMin ? sumClippedMinutes(blockedIntervals, wakeMin, sleepMin) : 0;
  const totalAvailableMinutes = Math.max(0, awakeMinutes - busyPlusWorkMinutes);
  const busyMinutes =
    sleepMin > wakeMin
      ? sumClippedMinutes(
          busyRows.map((b) => ({
            start: timeToMinutes(b.startTime),
            end: timeToMinutes(b.endTime),
          })),
          wakeMin,
          sleepMin,
        )
      : 0;
  const plannedMinutes = ordered
    .filter((item) => item.status === 'pending' || item.status === 'partial')
    .reduce((sum, item) => sum + (item.durationMinutes ?? 30), 0);
  const freeMinutes = Math.max(0, totalAvailableMinutes - plannedMinutes);
  const overbooked = totalAvailableMinutes > 0 && plannedMinutes > totalAvailableMinutes;

  // Missed-habit reschedule suggestions (from yesterday onto today).
  const missedSuggestions: MissedSuggestion[] = [];
  if (date === today) {
    const yesterday = addDays(today, -1);
    if (!isOnVacation(yesterday, user.vacationStart, user.vacationEnd)) {
      const yCheckins = await db
        .select({ habitId: checkins.habitId, status: checkins.status })
        .from(checkins)
        .where(and(eq(checkins.userId, user.id), eq(checkins.date, yesterday)));
      const yDone = new Set(
        yCheckins
          .filter((c) => c.status === 'completed' || c.status === 'frozen')
          .map((c) => c.habitId),
      );
      const yOverrides = await db
        .select({ habitId: habitOverrides.habitId })
        .from(habitOverrides)
        .where(and(eq(habitOverrides.userId, user.id), eq(habitOverrides.originalDate, yesterday)));
      const yMoved = new Set(yOverrides.map((o) => o.habitId));

      const occupiedForToday = [
        ...blockedIntervals,
        ...timedEntries.map((t) => ({ start: t.startMin, end: t.endMin })),
      ];

      for (const h of activeHabits) {
        const sched = toSchedule(h);
        if (sched.type === 'times_per_week') continue;
        if (yDone.has(h.id) || yMoved.has(h.id)) continue;
        const dueYesterday = isScheduledOn(sched, yesterday, {
          startDate: h.startDate,
          endDate: h.endDate,
          anchorDate: h.startDate ?? h.createdAt.slice(0, 10),
        });
        if (!dueYesterday) continue;
        // Skip if already present today as a daily habit (so we don't duplicate today's daily task).
        if (itemIdsToday.has(h.id)) continue;

        const duration = h.durationMinutes ?? 30;
        const suggestedStart = findFreeSlot({
          wakeTime: user.wakeTime,
          sleepTime: user.sleepTime,
          blocked: occupiedForToday,
          durationMinutes: duration,
          preferredSection: resolveEffectiveSection(h.timeOfDay, h.startTime),
        });
        if (suggestedStart) {
          const sMin = timeToMinutes(suggestedStart);
          occupiedForToday.push({ start: sMin, end: sMin + duration });
        }

        missedSuggestions.push({
          habitId: h.id,
          habitName: h.name,
          icon: h.icon,
          color: h.color,
          originalDate: yesterday,
          suggestedStartTime: suggestedStart,
          durationMinutes: duration,
          reason: `Missed on ${yesterday}; open ${duration}-min slot available today`,
        });
      }
    }
  }

  const completed = ordered.filter((i) => i.status === 'completed').length;
  const partial = ordered.filter((i) => i.status === 'partial').length;
  const frozen = ordered.filter((i) => i.status === 'frozen').length;
  const remaining = ordered.filter((i) => i.status === 'pending' || i.status === 'partial').length;

  return {
    date,
    timezone: user.timezone,
    isVacation: isOnVacation(date, user.vacationStart, user.vacationEnd),
    vacationStart: user.vacationStart,
    vacationEnd: user.vacationEnd,
    availability: {
      wakeTime: user.wakeTime,
      sleepTime: user.sleepTime,
      workHoursJson: user.workHoursJson,
      totalAvailableMinutes,
      plannedMinutes,
      busyMinutes,
      freeMinutes,
      overbooked,
    },
    habits: ordered,
    conflicts,
    busyBlocks: busyRows.map((b) => ({
      id: b.id,
      title: b.title,
      date: b.date,
      startTime: b.startTime,
      endTime: b.endTime,
      source: b.source,
    })),
    missedSuggestions,
    summary: {
      total: ordered.length,
      completed,
      partial,
      frozen,
      remaining,
    },
  };
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function sanitizeIcsParam(value: string): string {
  return value.replace(/[\r\n;:"]/g, '');
}

function formatIcsDateTime(date: string, hhmm: string): string {
  const ymd = date.replace(/-/g, '');
  const hm = hhmm.replace(':', '');
  return `${ymd}T${hm}00`;
}

/** Generates a valid RFC 5545 `.ics` calendar feed for the next 30 days of scheduled habits. */
export function generateUserIcsFeed(
  user: {
    id: string;
    name: string;
    timezone: string;
    vacationStart: string | null;
    vacationEnd: string | null;
  },
  habitRows: HabitRow[],
  overrides: HabitOverrideRow[],
  today: string,
): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Dove Habit Tracker//Schedule Feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`${user.name}'s Dove Schedule`)}`,
    `X-WR-TIMEZONE:${escapeIcsText(user.timezone)}`,
  ];

  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z');
  const movedAway = new Set(overrides.map((o) => `${o.habitId}:${o.originalDate}`));
  const movedInto = new Map<string, HabitOverrideRow[]>();
  for (const ov of overrides) {
    const list = movedInto.get(ov.movedToDate) ?? [];
    list.push(ov);
    movedInto.set(ov.movedToDate, list);
  }
  const habitMap = new Map(habitRows.map((h) => [h.id, h]));

  for (let offset = 0; offset < 30; offset += 1) {
    const date = addDays(today, offset);
    if (isOnVacation(date, user.vacationStart, user.vacationEnd)) continue;

    const dayItems: Array<{ habit: HabitRow; startTime: string | null }> = [];
    for (const ov of movedInto.get(date) ?? []) {
      const h = habitMap.get(ov.habitId);
      if (h) dayItems.push({ habit: h, startTime: ov.startTime ?? h.startTime });
    }
    for (const h of habitRows) {
      if (movedAway.has(`${h.id}:${date}`)) continue;
      if (movedInto.get(date)?.some((o) => o.habitId === h.id)) continue;
      const sched = toSchedule(h);
      if (sched.type === 'times_per_week') continue;
      if (
        !isScheduledOn(sched, date, {
          startDate: h.startDate,
          endDate: h.endDate,
          anchorDate: h.startDate ?? h.createdAt.slice(0, 10),
        })
      ) {
        continue;
      }
      dayItems.push({ habit: h, startTime: h.startTime });
    }

    for (const { habit, startTime } of dayItems) {
      const uid = `${habit.id}-${date}@dove.app`;
      const summary = `${habit.icon ? `${habit.icon} ` : ''}${habit.name}`;
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${uid}`);
      lines.push(`DTSTAMP:${stamp}`);
      if (startTime) {
        const dur = habit.durationMinutes ?? 30;
        const end = minutesToTime(timeToMinutes(startTime) + dur);
        const safeTz = sanitizeIcsParam(user.timezone);
        lines.push(`DTSTART;TZID=${safeTz}:${formatIcsDateTime(date, startTime)}`);
        lines.push(`DTEND;TZID=${safeTz}:${formatIcsDateTime(date, end)}`);
      } else {
        const ymd = date.replace(/-/g, '');
        const nextYmd = addDays(date, 1).replace(/-/g, '');
        lines.push(`DTSTART;VALUE=DATE:${ymd}`);
        lines.push(`DTEND;VALUE=DATE:${nextYmd}`);
      }
      lines.push(`SUMMARY:${escapeIcsText(summary)}`);
      if (habit.description) {
        lines.push(`DESCRIPTION:${escapeIcsText(habit.description)}`);
      }
      lines.push('END:VEVENT');
    }
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

function toZonedDateAndTime(dateObj: Date, timezone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dateObj);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hour}:${get('minute')}`,
  };
}

function parseIcsTimestamp(
  raw: string,
  timezone: string,
): { date: string; time: string | null } | null {
  const clean = raw.trim();
  if (/^\d{8}$/.test(clean)) {
    return {
      date: `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`,
      time: null,
    };
  }
  const dtMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i.exec(clean);
  if (!dtMatch) return null;
  const [, y, m, d, hh, mm, ss = '00', zulu] = dtMatch;
  if (zulu) {
    const utc = new Date(
      Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss)),
    );
    return toZonedDateAndTime(utc, timezone);
  }
  return {
    date: `${y}-${m}-${d}`,
    time: `${hh}:${mm}`,
  };
}

export type ParsedIcsBusyBlock = {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  externalUid: string | null;
};

/** Parses VEVENT items from an RFC 5545 `.ics` feed inside `[fromDate, toDate]`. */
export function parseIcsEvents(
  icsText: string,
  fromDate: string,
  toDate: string,
  timezone: string,
): ParsedIcsBusyBlock[] {
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const rawLines = unfolded.split(/\r?\n/);

  const blocks: ParsedIcsBusyBlock[] = [];
  let inEvent = false;
  let props: Record<string, string> = {};

  const flushEvent = () => {
    const rawStart = props.DTSTART;
    if (!rawStart) return;
    const startParsed = parseIcsTimestamp(rawStart, timezone);
    if (!startParsed || !startParsed.time) return; // skip all-day banners as non-blocking

    const rawEnd = props.DTEND;
    const endParsed = rawEnd ? parseIcsTimestamp(rawEnd, timezone) : null;
    const startTime = startParsed.time;
    const endTime =
      endParsed?.time && endParsed.time > startTime
        ? endParsed.time
        : minutesToTime(timeToMinutes(startTime) + 60);

    const title = (props.SUMMARY ?? 'Busy event')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\n/g, ' ')
      .trim()
      .slice(0, 120);
    const uid = props.UID?.trim() || null;
    const rrule = props.RRULE ?? '';

    if (rrule.includes('FREQ=DAILY')) {
      for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
        if (d >= startParsed.date) {
          blocks.push({ title, date: d, startTime, endTime, externalUid: uid });
        }
      }
      return;
    }

    if (rrule.includes('FREQ=WEEKLY')) {
      const targetDow = dayOfWeek(startParsed.date);
      for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
        if (d >= startParsed.date && dayOfWeek(d) === targetDow) {
          blocks.push({ title, date: d, startTime, endTime, externalUid: uid });
        }
      }
      return;
    }

    if (startParsed.date >= fromDate && startParsed.date <= toDate) {
      blocks.push({
        title,
        date: startParsed.date,
        startTime,
        endTime,
        externalUid: uid,
      });
    }
  };

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT') {
      inEvent = true;
      props = {};
      continue;
    }
    if (trimmed === 'END:VEVENT') {
      if (inEvent) flushEvent();
      inEvent = false;
      props = {};
      continue;
    }
    if (!inEvent) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) continue;
    const keyPart = trimmed.slice(0, colonIdx).split(';')[0].toUpperCase();
    const valPart = trimmed.slice(colonIdx + 1);
    props[keyPart] = valPart;
  }

  return blocks;
}

export async function getBusyBlocksInRange(
  db: AppDatabase,
  userId: string,
  fromDate: string,
  toDate: string,
): Promise<CalendarBusyBlockRow[]> {
  const rows = await db
    .select()
    .from(calendarBusyBlocks)
    .where(eq(calendarBusyBlocks.userId, userId))
    .orderBy(asc(calendarBusyBlocks.date), asc(calendarBusyBlocks.startTime));
  return rows.filter((b) => b.date >= fromDate && b.date <= toDate);
}
