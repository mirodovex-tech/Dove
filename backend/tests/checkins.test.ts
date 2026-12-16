import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, todayInTimezone } from '../src/lib/dates.js';
import {
  createTestApp,
  createTestHabit,
  registerTestUser,
  request,
  type TestApp,
} from './helpers.js';

const today = todayInTimezone('UTC');

describe('check-ins', () => {
  let app: TestApp;

  beforeEach(async () => {
    ({ app } = await createTestApp());
  });

  describe('PUT /api/v1/habits/{habitId}/checkins/{date}', () => {
    it('creates a check-in, then updates it when repeated', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);

      const created = await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
        method: 'PUT',
        token,
        body: { note: 'First' },
      });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ habitId: habit.id, date: today, note: 'First' });

      const updated = await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
        method: 'PUT',
        token,
        body: { note: 'Second' },
      });
      expect(updated.status).toBe(200);
      expect(updated.body.id).toBe(created.body.id);
      expect(updated.body.note).toBe('Second');

      const list = await request(app, `/api/v1/habits/${habit.id}/checkins`, { token });
      expect(list.body.total).toBe(1);
    });

    it('can be sent without a body', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);

      const result = await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
        method: 'PUT',
        token,
      });

      expect(result.status).toBe(201);
      expect(result.body.note).toBeNull();
    });

    it('keeps the existing note when none is sent', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);
      await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
        method: 'PUT',
        token,
        body: { note: 'Keep me' },
      });

      const updated = await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
        method: 'PUT',
        token,
        body: {},
      });

      expect(updated.body.note).toBe('Keep me');
    });

    it('rejects a future date', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);

      const result = await request(
        app,
        `/api/v1/habits/${habit.id}/checkins/${addDays(today, 1)}`,
        { method: 'PUT', token, body: {} },
      );

      expect(result.status).toBe(400);
      expect(result.body.error.code).toBe('FUTURE_DATE');
    });

    it('rejects an impossible date', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);

      const result = await request(app, `/api/v1/habits/${habit.id}/checkins/2026-02-30`, {
        method: 'PUT',
        token,
        body: {},
      });

      expect(result.status).toBe(400);
      expect(result.body.error.details[0].field).toBe('date');
    });

    it("does not allow checking in to another user's habit", async () => {
      const alice = await registerTestUser(app, { email: 'alice@example.com' });
      const bob = await registerTestUser(app, { email: 'bob@example.com' });
      const habit = await createTestHabit(app, alice.token);

      const result = await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
        method: 'PUT',
        token: bob.token,
        body: {},
      });

      expect(result.status).toBe(404);
    });
  });

  describe('GET /api/v1/habits/{habitId}/checkins', () => {
    it('returns check-ins newest first, filtered by range', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);
      const dates = [
        addDays(today, -4),
        addDays(today, -3),
        addDays(today, -2),
        addDays(today, -1),
      ];
      for (const date of dates) {
        await request(app, `/api/v1/habits/${habit.id}/checkins/${date}`, {
          method: 'PUT',
          token,
          body: {},
        });
      }

      const all = await request(app, `/api/v1/habits/${habit.id}/checkins`, { token });
      expect(all.body.total).toBe(4);
      expect(all.body.checkins.map((checkin: { date: string }) => checkin.date)).toEqual(
        [...dates].reverse(),
      );

      const ranged = await request(
        app,
        `/api/v1/habits/${habit.id}/checkins?from=${dates[1]}&to=${dates[2]}`,
        { token },
      );
      expect(ranged.body.total).toBe(2);
      expect(ranged.body.checkins.map((checkin: { date: string }) => checkin.date)).toEqual([
        dates[2],
        dates[1],
      ]);
    });

    it('pages results', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);
      for (let daysAgo = 0; daysAgo < 5; daysAgo += 1) {
        await request(app, `/api/v1/habits/${habit.id}/checkins/${addDays(today, -daysAgo)}`, {
          method: 'PUT',
          token,
          body: {},
        });
      }

      const page = await request(app, `/api/v1/habits/${habit.id}/checkins?limit=2&offset=2`, {
        token,
      });

      expect(page.body.total).toBe(5);
      expect(page.body.checkins).toHaveLength(2);
      expect(page.body.limit).toBe(2);
      expect(page.body.offset).toBe(2);
    });

    it('rejects a range that ends before it starts', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);

      const result = await request(
        app,
        `/api/v1/habits/${habit.id}/checkins?from=${today}&to=${addDays(today, -1)}`,
        { token },
      );

      expect(result.status).toBe(400);
      expect(result.body.error.code).toBe('INVALID_DATE_RANGE');
    });
  });

  describe('DELETE /api/v1/habits/{habitId}/checkins/{date}', () => {
    it('removes the check-in', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);
      await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
        method: 'PUT',
        token,
        body: {},
      });

      const removed = await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
        method: 'DELETE',
        token,
      });
      expect(removed.status).toBe(204);

      const again = await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
        method: 'DELETE',
        token,
      });
      expect(again.status).toBe(404);
      expect(again.body.error.code).toBe('CHECKIN_NOT_FOUND');
    });
  });

  it('updates the habit stats as check-ins are added', async () => {
    const { token } = await registerTestUser(app);
    const habit = await createTestHabit(app, token);

    for (let daysAgo = 2; daysAgo >= 0; daysAgo -= 1) {
      await request(app, `/api/v1/habits/${habit.id}/checkins/${addDays(today, -daysAgo)}`, {
        method: 'PUT',
        token,
        body: {},
      });
    }

    const result = await request(app, `/api/v1/habits/${habit.id}`, { token });

    expect(result.body.stats).toMatchObject({
      completedToday: true,
      currentStreak: 3,
      longestStreak: 3,
      totalCheckins: 3,
    });
    expect(result.body.stats.range).toMatchObject({
      days: 30,
      completed: 3,
      scheduled: 30,
      rate: 0.1,
    });
  });
});
