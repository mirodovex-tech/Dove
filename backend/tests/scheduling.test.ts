import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, dayOfMonth, dayOfWeek, todayInTimezone } from '../src/lib/dates.js';
import { calculateStreaks, isScheduledOn } from '../src/lib/streaks.js';
import { createTestApp, registerTestUser, request, type TestApp } from './helpers.js';

describe('deep scheduling engine', () => {
  let app: TestApp;

  beforeEach(async () => {
    ({ app } = await createTestApp());
  });

  it('supports every_n_days, monthly (with month-end clamping), and start/end sprint bounds', () => {
    expect(
      isScheduledOn({ type: 'every_n_days', intervalDays: 3 }, '2026-12-04', {
        startDate: '2026-12-01',
      }),
    ).toBe(true);
    expect(
      isScheduledOn({ type: 'every_n_days', intervalDays: 3 }, '2026-12-05', {
        startDate: '2026-12-01',
      }),
    ).toBe(false);

    // Day 31 clamps cleanly to Feb 28 in non-leap year 2026.
    expect(isScheduledOn({ type: 'monthly', dayOfMonth: 31 }, '2026-02-28')).toBe(true);
    expect(isScheduledOn({ type: 'monthly', dayOfMonth: 31 }, '2026-02-27')).toBe(false);
    expect(
      isScheduledOn({ type: 'daily' }, '2026-12-10', {
        startDate: '2026-12-01',
        endDate: '2026-12-05',
      }),
    ).toBe(false);
  });

  it('protects streaks across frozen days and vacation windows', () => {
    const streaks = calculateStreaks(
      { type: 'daily' },
      ['2026-12-01', '2026-12-02', '2026-12-05'],
      '2026-12-05',
      1,
      {
        frozenDates: new Set(['2026-12-03']),
        vacationStart: '2026-12-04',
        vacationEnd: '2026-12-04',
      },
    );
    expect(streaks.currentStreak).toBe(3);
    expect(streaks.longestStreak).toBe(3);
  });

  it('orders sections + habit stacking and reports time-block, busy, work, and awake conflicts', async () => {
    const { token } = await registerTestUser(app);
    const today = todayInTimezone('UTC');
    const dow = dayOfWeek(today);

    // Configure user availability & work hours.
    await request(app, '/api/v1/auth/me', {
      method: 'PATCH',
      token,
      body: {
        wakeTime: '07:00',
        sleepTime: '22:00',
        workHoursJson: [{ days: [dow], start: '09:00', end: '17:00', label: 'Work' }],
      },
    });

    // Upgrade to business so we can create 4+ habits cleanly.
    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'business' },
    });

    const morningAnchor = await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: {
        name: 'Coffee & stretch',
        schedule: { type: 'daily' },
        startTime: '07:15',
        durationMinutes: 15,
        timeOfDay: 'morning',
        energyLevel: 'low',
      },
    });
    expect(morningAnchor.status).toBe(201);

    const stacked = await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: {
        name: 'Journal 5 mins',
        schedule: { type: 'daily' },
        stackedAfterHabitId: morningAnchor.body.id,
        timeOfDay: 'morning',
      },
    });
    expect(stacked.status).toBe(201);

    // Habit overlapping work hours AND overlapping another habit.
    await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: {
        name: 'Deep reading',
        schedule: { type: 'daily' },
        startTime: '10:00',
        durationMinutes: 45,
        energyLevel: 'deep',
        targetValue: 20,
        targetUnit: 'pages',
        minimumLabel: 'Read 5 pages',
      },
    });

    await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: {
        name: 'Early walk',
        schedule: { type: 'daily' },
        startTime: '06:30',
        durationMinutes: 20,
      },
    });

    // Add a calendar busy block at 10:15-10:45.
    const busyRes = await request(app, '/api/v1/calendar/busy', {
      method: 'POST',
      token,
      body: { title: 'Team standup', date: today, startTime: '10:15', endTime: '10:45' },
    });
    expect(busyRes.status).toBe(201);

    const todayRes = await request(app, '/api/v1/today', { token });
    expect(todayRes.status).toBe(200);
    expect(todayRes.body.availability.wakeTime).toBe('07:00');
    expect(todayRes.body.conflicts.map((c: { type: string }) => c.type)).toEqual(
      expect.arrayContaining(['outside_awake', 'work_conflict', 'busy_conflict']),
    );

    // Stacked habit should appear immediately after its anchor in the morning section.
    const names = todayRes.body.habits.map((h: { name: string }) => h.name);
    const anchorIdx = names.indexOf('Coffee & stretch');
    expect(names[anchorIdx + 1]).toBe('Journal 5 mins');
  });

  it('supports partial check-ins, minimum fallback check-ins, and streak freezes', async () => {
    const { token } = await registerTestUser(app);
    const today = todayInTimezone('UTC');
    const habitRes = await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: {
        name: 'Read 20 pages',
        schedule: { type: 'daily' },
        targetValue: 20,
        targetUnit: 'pages',
        minimumLabel: 'Read 5 pages',
      },
    });
    const habitId = habitRes.body.id;

    // Partial check-in (12 of 20 pages).
    const partialRes = await request(app, `/api/v1/habits/${habitId}/checkins/${today}`, {
      method: 'PUT',
      token,
      body: { progressValue: 12 },
    });
    expect(partialRes.status).toBe(201);
    expect(partialRes.body.status).toBe('partial');

    let todayView = await request(app, '/api/v1/today', { token });
    expect(todayView.body.habits[0]).toMatchObject({
      status: 'partial',
      progressValue: 12,
      completed: false,
    });

    // Busy Day Minimum Fallback marks it completed with isMinimum: true.
    const minRes = await request(app, `/api/v1/habits/${habitId}/checkins/${today}`, {
      method: 'PUT',
      token,
      body: { isMinimum: true },
    });
    expect(minRes.status).toBe(200);
    expect(minRes.body.status).toBe('completed');
    expect(minRes.body.isMinimum).toBe(true);

    // Freeze yesterday to protect streak.
    const yesterday = addDays(today, -1);
    const freezeRes = await request(app, `/api/v1/habits/${habitId}/checkins/${yesterday}`, {
      method: 'PUT',
      token,
      body: { status: 'frozen' },
    });
    expect(freezeRes.status).toBe(201);
    expect(freezeRes.body.status).toBe('frozen');

    todayView = await request(app, '/api/v1/today', { token });
    expect(todayView.body.habits[0].completed).toBe(true);
  });

  it('detects missed habits from yesterday and auto-reschedules them into open slots today', async () => {
    const { token } = await registerTestUser(app);
    const today = todayInTimezone('UTC');
    const yesterday = addDays(today, -1);
    const yesterdayDow = dayOfWeek(yesterday);

    await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: {
        name: 'Yesterday workout',
        schedule: { type: 'specific_days', daysOfWeek: [yesterdayDow] },
        durationMinutes: 30,
        timeOfDay: 'morning',
      },
    });

    const before = await request(app, '/api/v1/today', { token });
    expect(before.body.missedSuggestions).toHaveLength(1);
    expect(before.body.missedSuggestions[0].habitName).toBe('Yesterday workout');
    expect(before.body.missedSuggestions[0].suggestedStartTime).toBeTruthy();

    const rescheduled = await request(app, '/api/v1/today/reschedule', {
      method: 'POST',
      token,
      body: { mode: 'auto_missed' },
    });
    expect(rescheduled.status).toBe(200);
    expect(rescheduled.body.movedCount).toBe(1);
    expect(rescheduled.body.schedule.missedSuggestions).toHaveLength(0);
    expect(rescheduled.body.schedule.habits[0]).toMatchObject({
      name: 'Yesterday workout',
      isRescheduled: true,
      originalDate: yesterday,
    });
  });

  it('exports a valid .ics feed and imports .ics busy blocks', async () => {
    const { token } = await registerTestUser(app);
    const today = todayInTimezone('UTC');
    const dom = dayOfMonth(today);

    await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: {
        name: 'Monthly budget review',
        schedule: { type: 'monthly', dayOfMonth: dom },
        startTime: '18:00',
        durationMinutes: 30,
      },
    });

    const meRes = await request(app, '/api/v1/auth/me', { token });
    expect(meRes.status).toBe(200);
    const feedToken = meRes.body.user.calendarFeedToken as string;

    const feedRes = await app.request(
      `/api/v1/calendar/feed.ics?token=${encodeURIComponent(feedToken)}`,
    );
    expect(feedRes.status).toBe(200);
    const icsText = await feedRes.text();
    expect(icsText).toContain('BEGIN:VCALENDAR');
    expect(icsText).toContain('SUMMARY:Monthly budget review');

    const ymd = today.replace(/-/g, '');
    const importIcs = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:ext-1@google.com',
      `DTSTART:${ymd}T180000`,
      `DTEND:${ymd}T190000`,
      'SUMMARY:Doctor appointment',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const syncRes = await request(app, '/api/v1/calendar/sync-ics', {
      method: 'POST',
      token,
      body: { icsContent: importIcs },
    });
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.importedCount).toBe(1);

    const todayRes = await request(app, '/api/v1/today', { token });
    expect(todayRes.body.busyBlocks).toHaveLength(1);
    expect(todayRes.body.conflicts.some((c: { type: string }) => c.type === 'busy_conflict')).toBe(
      true,
    );
  });
});
