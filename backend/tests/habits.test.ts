import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDatabase } from '../src/db/client.js';
import { checkins } from '../src/db/schema.js';
import {
  createTestApp,
  createTestHabit,
  registerTestUser,
  request,
  type TestApp,
} from './helpers.js';

describe('habits', () => {
  let app: TestApp;
  let db: AppDatabase;

  beforeEach(async () => {
    ({ app, db } = await createTestApp());
  });

  describe('POST /api/v1/habits', () => {
    it('creates a habit with empty stats', async () => {
      const { token } = await registerTestUser(app);

      const result = await request(app, '/api/v1/habits', {
        method: 'POST',
        token,
        body: {
          name: 'Read 20 pages',
          description: 'Before bed',
          color: '#4F46E5',
          icon: '📖',
          schedule: { type: 'specific_days', daysOfWeek: [5, 1, 3] },
          reminderTime: '21:30',
        },
      });

      expect(result.status).toBe(201);
      expect(result.body).toMatchObject({
        name: 'Read 20 pages',
        description: 'Before bed',
        color: '#4F46E5',
        icon: '📖',
        // Days come back sorted.
        schedule: { type: 'specific_days', daysOfWeek: [1, 3, 5] },
        reminderTime: '21:30',
        archived: false,
        stats: {
          completedToday: false,
          currentStreak: 0,
          longestStreak: 0,
          streakUnit: 'days',
          totalCheckins: 0,
        },
      });
    });

    it.each([
      ['no days for a specific-days schedule', { type: 'specific_days', daysOfWeek: [] }],
      ['repeated days', { type: 'specific_days', daysOfWeek: [1, 1] }],
      ['a day outside 0-6', { type: 'specific_days', daysOfWeek: [7] }],
      ['an impossible weekly target', { type: 'times_per_week', targetPerWeek: 9 }],
      ['fields that do not belong to the schedule type', { type: 'daily', daysOfWeek: [1] }],
    ])('rejects %s', async (_label, schedule) => {
      const { token } = await registerTestUser(app);

      const result = await request(app, '/api/v1/habits', {
        method: 'POST',
        token,
        body: { name: 'Run', schedule },
      });

      expect(result.status).toBe(400);
      expect(result.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects a malformed colour or time', async () => {
      const { token } = await registerTestUser(app);

      const result = await request(app, '/api/v1/habits', {
        method: 'POST',
        token,
        body: {
          name: 'Run',
          schedule: { type: 'daily' },
          color: 'indigo',
          reminderTime: '25:00',
        },
      });

      expect(result.status).toBe(400);
      expect(result.body.error.details.map((detail: { field: string }) => detail.field)).toEqual(
        expect.arrayContaining(['color', 'reminderTime']),
      );
    });

    it('requires authentication', async () => {
      const result = await request(app, '/api/v1/habits', {
        method: 'POST',
        body: { name: 'Run', schedule: { type: 'daily' } },
      });

      expect(result.status).toBe(401);
    });
  });

  describe('GET /api/v1/habits', () => {
    it("lists only the signed-in user's habits, oldest first", async () => {
      const alice = await registerTestUser(app, { email: 'alice@example.com' });
      const bob = await registerTestUser(app, { email: 'bob@example.com' });
      await createTestHabit(app, alice.token, { name: 'Alice 1' });
      await createTestHabit(app, alice.token, { name: 'Alice 2' });
      await createTestHabit(app, bob.token, { name: 'Bob 1' });

      const result = await request(app, '/api/v1/habits', { token: alice.token });

      expect(result.status).toBe(200);
      expect(result.body.habits.map((habit: { name: string }) => habit.name)).toEqual([
        'Alice 1',
        'Alice 2',
      ]);
    });

    it('hides archived habits unless asked for', async () => {
      const { token } = await registerTestUser(app);
      const active = await createTestHabit(app, token, { name: 'Active' });
      const archived = await createTestHabit(app, token, { name: 'Archived' });
      await request(app, `/api/v1/habits/${archived.id}`, {
        method: 'PATCH',
        token,
        body: { archived: true },
      });

      const hidden = await request(app, '/api/v1/habits', { token });
      expect(hidden.body.habits.map((habit: { id: string }) => habit.id)).toEqual([active.id]);

      const shown = await request(app, '/api/v1/habits?includeArchived=true', { token });
      expect(shown.body.habits.map((habit: { id: string }) => habit.id)).toEqual([
        active.id,
        archived.id,
      ]);
    });
  });

  describe('GET /api/v1/habits/{habitId}', () => {
    it('returns the habit with stats', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token, { name: 'Read' });

      const result = await request(app, `/api/v1/habits/${habit.id}?days=7`, { token });

      expect(result.status).toBe(200);
      expect(result.body.name).toBe('Read');
      expect(result.body.stats.range.days).toBe(7);
      expect(result.body.stats.range.scheduled).toBe(7);
    });

    it("does not reveal another user's habit", async () => {
      const alice = await registerTestUser(app, { email: 'alice@example.com' });
      const bob = await registerTestUser(app, { email: 'bob@example.com' });
      const habit = await createTestHabit(app, alice.token);

      const result = await request(app, `/api/v1/habits/${habit.id}`, { token: bob.token });

      expect(result.status).toBe(404);
      expect(result.body.error.code).toBe('HABIT_NOT_FOUND');
    });
  });

  describe('PATCH /api/v1/habits/{habitId}', () => {
    it('changes only the fields sent', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token, {
        name: 'Read',
        description: 'Before bed',
        schedule: { type: 'daily' },
      });

      const result = await request(app, `/api/v1/habits/${habit.id}`, {
        method: 'PATCH',
        token,
        body: { name: 'Read 20 pages', schedule: { type: 'times_per_week', targetPerWeek: 4 } },
      });

      expect(result.status).toBe(200);
      expect(result.body).toMatchObject({
        name: 'Read 20 pages',
        description: 'Before bed',
        schedule: { type: 'times_per_week', targetPerWeek: 4 },
      });
      expect(result.body.stats.streakUnit).toBe('weeks');
    });

    it('clears nullable fields when set to null', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token, {
        description: 'Before bed',
        color: '#4F46E5',
      });

      const result = await request(app, `/api/v1/habits/${habit.id}`, {
        method: 'PATCH',
        token,
        body: { description: null, color: null },
      });

      expect(result.body.description).toBeNull();
      expect(result.body.color).toBeNull();
    });

    it('archives and restores a habit', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);

      const archived = await request(app, `/api/v1/habits/${habit.id}`, {
        method: 'PATCH',
        token,
        body: { archived: true },
      });
      expect(archived.body.archived).toBe(true);

      const restored = await request(app, `/api/v1/habits/${habit.id}`, {
        method: 'PATCH',
        token,
        body: { archived: false },
      });
      expect(restored.body.archived).toBe(false);
    });
  });

  describe('DELETE /api/v1/habits/{habitId}', () => {
    it('deletes the habit and its check-ins', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);
      await request(app, `/api/v1/habits/${habit.id}/checkins/2026-12-01`, {
        method: 'PUT',
        token,
        body: {},
      });

      const result = await request(app, `/api/v1/habits/${habit.id}`, { method: 'DELETE', token });

      expect(result.status).toBe(204);
      expect(await db.select().from(checkins).where(eq(checkins.habitId, habit.id))).toEqual([]);
    });

    it('returns 404 when deleting twice', async () => {
      const { token } = await registerTestUser(app);
      const habit = await createTestHabit(app, token);
      await request(app, `/api/v1/habits/${habit.id}`, { method: 'DELETE', token });

      const result = await request(app, `/api/v1/habits/${habit.id}`, { method: 'DELETE', token });

      expect(result.status).toBe(404);
    });
  });
});
