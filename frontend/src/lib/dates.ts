import type { Schedule } from './types';

/**
 * Dates are plain calendar days ("2026-12-03") in the user's timezone, the
 * same as the API. Nothing here converts through UTC, which would shift the
 * day for anyone west of Greenwich.
 */

/** Today, as the user sees it, in their timezone. */
export function todayIn(timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch {
    return toDateString(new Date());
  }
}

/** The browser's timezone, for new accounts. */
export function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function toDate(date: string): Date {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(date)) {
    return new Date();
  }
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return new Date();
  }
  return new Date(year, month - 1, day);
}

export function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(date: string, days: number): string {
  const value = toDate(date);
  value.setDate(value.getDate() + days);
  return toDateString(value);
}

/** 0 = Sunday ... 6 = Saturday. */
export function dayOfWeek(date: string): number {
  return toDate(date).getDay();
}

/** The first day of the week that contains `date`. */
export function startOfWeek(date: string, weekStartsOn: number): string {
  const offset = (dayOfWeek(date) - weekStartsOn + 7) % 7;
  return addDays(date, -offset);
}

export function formatLongDate(date: string): string {
  return toDate(date).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export function formatShortDate(date: string): string {
  return toDate(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "today", "yesterday", "3 days ago" or a date. */
export function formatRelativeDate(date: string, today: string): string {
  const days = Math.round((toDate(today).getTime() - toDate(date).getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return `${days} days ago`;
  return formatShortDate(date);
}

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function orderedWeekdays(weekStartsOn: number): number[] {
  return Array.from({ length: 7 }, (_, index) => (index + weekStartsOn) % 7);
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** Is the habit meant to be done on this date? */
export function isDue(schedule: Schedule, date: string): boolean {
  if (schedule.type === 'specific_days') return schedule.daysOfWeek.includes(dayOfWeek(date));
  if (schedule.type === 'monthly') {
    const d = toDate(date);
    const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return d.getDate() === Math.min(schedule.dayOfMonth, dim);
  }
  return true;
}

export function describeSchedule(schedule: Schedule, weekStartsOn: number): string {
  if (schedule.type === 'daily') return 'Every day';
  if (schedule.type === 'times_per_week') {
    return `${schedule.targetPerWeek} ${schedule.targetPerWeek === 1 ? 'time' : 'times'} a week`;
  }
  if (schedule.type === 'every_n_days') {
    return schedule.intervalDays === 1 ? 'Every day' : `Every ${schedule.intervalDays} days`;
  }
  if (schedule.type === 'monthly') {
    return `Monthly on the ${ordinal(schedule.dayOfMonth)}`;
  }
  return orderedWeekdays(weekStartsOn)
    .filter((day) => schedule.daysOfWeek.includes(day))
    .map((day) => WEEKDAYS[day])
    .join(', ');
}

export function describeStreak(count: number, unit: 'days' | 'weeks'): string {
  if (count === 0) return 'No streak yet';
  return countUnit(count, unit);
}

/** "1 day", "3 days", "2 weeks". */
export function countUnit(count: number, unit: 'days' | 'weeks'): string {
  const noun = unit === 'weeks' ? 'week' : 'day';
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function percent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

export function formatTimeBlock(startTime: string | null, durationMinutes: number | null): string | null {
  if (!startTime) return durationMinutes ? formatDuration(durationMinutes) : null;
  if (!durationMinutes) return startTime;
  const [hh, mm] = startTime.split(':').map(Number);
  const endTotal = Math.min(1439, hh * 60 + mm + durationMinutes);
  const eh = String(Math.floor(endTotal / 60)).padStart(2, '0');
  const em = String(endTotal % 60).padStart(2, '0');
  return `${startTime}–${eh}:${em}`;
}

export function googleCalendarUrl(params: {
  title: string;
  description?: string | null;
  date: string;
  startTime: string | null;
  durationMinutes: number | null;
}): string {
  const ymd = params.date.replace(/-/g, '');
  let datesParam: string;
  if (params.startTime) {
    const [hh, mm] = params.startTime.split(':').map(Number);
    const dur = params.durationMinutes ?? 30;
    const endTotal = Math.min(1439, hh * 60 + mm + dur);
    const eh = String(Math.floor(endTotal / 60)).padStart(2, '0');
    const em = String(endTotal % 60).padStart(2, '0');
    datesParam = `${ymd}T${params.startTime.replace(':', '')}00/${ymd}T${eh}${em}00`;
  } else {
    const nextYmd = addDays(params.date, 1).replace(/-/g, '');
    datesParam = `${ymd}/${nextYmd}`;
  }

  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: params.title,
    dates: datesParam,
    ...(params.description ? { details: params.description } : {}),
  });
  return `https://calendar.google.com/calendar/render?${query.toString()}`;
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/* ------------------------------------------------------------------ *
 * Local time — everything the user sees must read in THEIR clock.
 * ------------------------------------------------------------------ */

export type LocalTimeParts = {
  hour: number;
  minute: number;
  weekday: string;
  day: string;
  month: string;
  /** "07:42" */
  clock: string;
  /** "07:42:09" */
  clockSeconds: string;
  /** "morning" | "afternoon" | "evening" | "night" */
  part: 'morning' | 'afternoon' | 'evening' | 'night';
};

/** Read the current time in `timezone` without ever round-tripping through UTC dates. */
export function localTimeIn(timezone: string, at: Date = new Date()): LocalTimeParts {
  const tz = timezone || 'UTC';
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      hour12: false,
    }).formatToParts(at);
  } catch {
    return localTimeIn('UTC', at);
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  // Intl may hand back "24" at midnight in some ICU builds.
  const hour = Number(get('hour')) % 24;
  const minute = get('minute');
  const second = get('second');
  const hh = String(hour).padStart(2, '0');
  return {
    hour,
    minute: Number(minute),
    weekday: get('weekday'),
    day: get('day'),
    month: get('month'),
    clock: `${hh}:${minute}`,
    clockSeconds: `${hh}:${minute}:${second}`,
    part: hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night',
  };
}

/** "Africa/Lusaka" -> "Lusaka". Good enough for a greeting, no permission prompt. */
export function cityForTimezone(timezone: string): string {
  if (!timezone || timezone === 'UTC') return 'your city';
  const last = timezone.split('/').pop() ?? '';
  if (!last) return 'your city';
  return last.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** "07:42" for a message that was sent at `when`. */
export function messageTime(when: string | number | Date, timezone: string): string {
  const date = when instanceof Date ? when : new Date(when);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return '';
  }
}

/** Day label for grouping a chat thread: "Today", "Yesterday", or "3 December". */
export function messageDay(when: string | number | Date, timezone: string): string {
  const date = when instanceof Date ? when : new Date(when);
  if (Number.isNaN(date.getTime())) return '';
  const tz = timezone || 'UTC';
  const dayOf = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  const today = dayOf(new Date());
  const target = dayOf(date);
  if (target === today) return 'Today';
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (target === dayOf(y)) return 'Yesterday';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      day: 'numeric',
      month: 'long',
    }).format(date);
  } catch {
    return '';
  }
}
