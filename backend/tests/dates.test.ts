import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayOfWeek,
  daysBetween,
  isValidDateString,
  isValidTimezone,
  startOfWeek,
  todayInTimezone,
} from '../src/lib/dates.js';

describe('isValidDateString', () => {
  it('accepts real calendar dates', () => {
    expect(isValidDateString('2026-12-03')).toBe(true);
    expect(isValidDateString('2028-02-29')).toBe(true);
  });

  it('rejects impossible dates and other formats', () => {
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('2026-13-01')).toBe(false);
    expect(isValidDateString('2026-2-3')).toBe(false);
    expect(isValidDateString('03/12/2026')).toBe(false);
  });
});

describe('addDays', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('is unaffected by daylight-saving changes', () => {
    // Late March is when many timezones spring forward.
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
  });
});

describe('dayOfWeek', () => {
  it('returns 0 for Sunday through 6 for Saturday', () => {
    expect(dayOfWeek('2026-12-06')).toBe(0);
    expect(dayOfWeek('2026-12-03')).toBe(4);
  });
});

describe('daysBetween', () => {
  it('counts whole days in both directions', () => {
    expect(daysBetween('2026-12-01', '2026-12-03')).toBe(2);
    expect(daysBetween('2026-12-03', '2026-12-01')).toBe(-2);
    expect(daysBetween('2026-12-03', '2026-12-03')).toBe(0);
  });
});

describe('startOfWeek', () => {
  it('honours the first day of the week', () => {
    // 2026-12-03 is a Thursday.
    expect(startOfWeek('2026-12-03', 1)).toBe('2026-11-30');
    expect(startOfWeek('2026-12-03', 0)).toBe('2026-11-29');
  });
});

describe('todayInTimezone', () => {
  const instant = new Date('2026-12-03T23:30:00Z');

  it('uses the date in the given timezone', () => {
    expect(todayInTimezone('UTC', instant)).toBe('2026-12-03');
    expect(todayInTimezone('Africa/Lusaka', instant)).toBe('2026-12-04');
    expect(todayInTimezone('America/Los_Angeles', instant)).toBe('2026-12-03');
  });
});

describe('isValidTimezone', () => {
  it('recognises IANA names', () => {
    expect(isValidTimezone('Africa/Lusaka')).toBe(true);
    expect(isValidTimezone('UTC')).toBe(true);
    expect(isValidTimezone('Mars/Olympus')).toBe(false);
  });
});
