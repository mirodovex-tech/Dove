import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, todayInTimezone } from '../src/lib/dates.js';
import {
  createTestApp,
  createTestHabit,
  registerTestUser,
  request,
  type TestApp,
} from './helpers.js';

describe('GET /api/v1/today', () => {
  let app: TestApp;

  beforeEach(async () => {
    ({ app } = await createTestApp());
  });

  it('lists active habits with their status for the day', async () => {
    const { token } = await registerTestUser(app);
    const read = await createTestHabit(app, token, { name: 'Read' });
    await createTestHabit(app, token, { name: 'Run' });
    await request(app, `/api/v1/habits/${read.id}/checkins/${todayInTimezone('UTC')}`, {
      method: 'PUT',
      token,
      body: { note: 'Finished a chapter' },
    });

    const result = await request(app, '/api/v1/today', { token });

    expect(result.status).toBe(200);
    expect(result.body.date).toBe(todayInTimezone('UTC'));
    expect(result.body.habits).toEqual([
      expect.objectContaining({ name: 'Read', completed: true, note: 'Finished a chapter' }),
      expect.objectContaining({ name: 'Run', completed: false, note: null }),
    ]);
    expect(result.body.summary).toEqual({ total: 2, completed: 1, remaining: 1 });
  });

  it('leaves out archived habits', async () => {
    const { token } = await registerTestUser(app);
    const habit = await createTestHabit(app, token, { name: 'Stretch' });
    await request(app, `/api/v1/habits/${habit.id}`, {
      method: 'PATCH',
      token,
      body: { archived: true },
    });

    const result = await request(app, '/api/v1/today', { token });

    expect(result.body.habits).toEqual([]);
    expect(result.body.summary).toEqual({ total: 0, completed: 0, remaining: 0 });
  });

  it('accepts a past date', async () => {
    const { token } = await registerTestUser(app);
    const habit = await createTestHabit(app, token, { name: 'Read' });
    const yesterday = addDays(todayInTimezone('UTC'), -1);
    await request(app, `/api/v1/habits/${habit.id}/checkins/${yesterday}`, {
      method: 'PUT',
      token,
      body: {},
    });

    const result = await request(app, `/api/v1/today?date=${yesterday}`, { token });

    expect(result.body.date).toBe(yesterday);
    expect(result.body.habits[0].completed).toBe(true);
  });

  it('rejects a future date', async () => {
    const { token } = await registerTestUser(app);

    const result = await request(app, `/api/v1/today?date=${addDays(todayInTimezone('UTC'), 1)}`, {
      token,
    });

    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('FUTURE_DATE');
  });

  it("uses the date in the user's timezone", async () => {
    const { token } = await registerTestUser(app);
    await request(app, '/api/v1/auth/me', {
      method: 'PATCH',
      token,
      body: { timezone: 'Pacific/Kiritimati' }, // UTC+14
    });

    const result = await request(app, '/api/v1/today', { token });

    expect(result.body.timezone).toBe('Pacific/Kiritimati');
    expect(result.body.date).toBe(todayInTimezone('Pacific/Kiritimati'));
  });

  it('requires authentication', async () => {
    const result = await request(app, '/api/v1/today');

    expect(result.status).toBe(401);
  });
});
