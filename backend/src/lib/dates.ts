/**
 * Helpers for calendar dates, represented as "YYYY-MM-DD" strings.
 *
 * Habit data is stored as plain calendar dates rather than timestamps: a habit
 * done "on Monday" means Monday in the user's own timezone, not a UTC instant.
 * All arithmetic is done in UTC so daylight-saving shifts never move a day.
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

function toUtcDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** True for real calendar dates in YYYY-MM-DD form (rejects e.g. 2026-02-30). */
export function isValidDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/** Moves a date forward (or backward, with a negative count) by whole days. */
export function addDays(date: string, days: number): string {
  const result = toUtcDate(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** Day of the week for a date: 0 = Sunday ... 6 = Saturday. */
export function dayOfWeek(date: string): number {
  return toUtcDate(date).getUTCDay();
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcDate(to).getTime() - toUtcDate(from).getTime()) / MS_PER_DAY);
}

/** First day of the week containing `date`. `weekStartsOn`: 0 = Sunday, 1 = Monday. */
export function startOfWeek(date: string, weekStartsOn: number): string {
  const offset = (dayOfWeek(date) - weekStartsOn + 7) % 7;
  return addDays(date, -offset);
}

/** The calendar date that "now" falls on in the given IANA timezone. */
export function todayInTimezone(timezone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((candidate) => candidate.type === type)?.value ?? '';

  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** True for IANA timezone names the runtime recognises, e.g. "Africa/Lusaka". */
export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}
