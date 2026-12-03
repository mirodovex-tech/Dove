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
  const [year, month, day] = date.split('-').map(Number);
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

/** Is the habit meant to be done on this date? */
export function isDue(schedule: Schedule, date: string): boolean {
  if (schedule.type === 'specific_days') return schedule.daysOfWeek.includes(dayOfWeek(date));
  // A weekly target can be met on any day, so every day is an option.
  return true;
}

export function describeSchedule(schedule: Schedule, weekStartsOn: number): string {
  if (schedule.type === 'daily') return 'Every day';
  if (schedule.type === 'times_per_week') {
    return `${schedule.targetPerWeek} ${schedule.targetPerWeek === 1 ? 'time' : 'times'} a week`;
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

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
