import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { sendEmail } from '../src/integrations/email/resend.js';
import { createTestApp, createTestHabit, registerTestUser, request } from './helpers.js';

describe('Scale, Load & Live Reliability Suite', () => {
  it('verifies scale indexes exist and readiness + version headers work', async () => {
    const { app, db } = await createTestApp();

    const idxRes = (await db.execute(
      sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN ('habits_user_archived_idx', 'users_referral_code_idx', 'users_leaderboard_idx', 'token_rewards_active_idx')`,
    )) as { rows: Array<{ indexname: string }> };
    expect(idxRes.rows.map((r) => r.indexname).sort()).toEqual([
      'habits_user_archived_idx',
      'token_rewards_active_idx',
      'users_leaderboard_idx',
      'users_referral_code_idx',
    ]);

    const readyRes = await request(app, '/ready');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body).toMatchObject({ status: 'ready', db: 'ok' });

    const plansRes = await request(app, '/api/v1/subscriptions/plans');
    expect(plansRes.status).toBe(200);
    expect(plansRes.headers.get('x-api-version')).toBe('1');
    expect(plansRes.headers.get('x-min-client-version')).toBe('1.0.0');
    expect(plansRes.headers.get('cache-control')).toContain('max-age=300');
  });

  it('paginates habits cleanly and records sanitized client crash reports', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'pager@example.com' });

    await createTestHabit(app, token, { name: 'Habit 1' });
    await createTestHabit(app, token, { name: 'Habit 2' });
    await createTestHabit(app, token, { name: 'Habit 3' });

    const page1 = await request(app, '/api/v1/habits?limit=2&offset=0', { token });
    expect(page1.status).toBe(200);
    const body1 = page1.body as {
      habits: Array<{ name: string }>;
      total: number;
      limit: number;
      offset: number;
    };
    expect(body1.total).toBe(3);
    expect(body1.limit).toBe(2);
    expect(body1.offset).toBe(0);
    expect(body1.habits.map((h) => h.name)).toEqual(['Habit 1', 'Habit 2']);

    const page2 = await request(app, '/api/v1/habits?limit=2&offset=2', { token });
    expect(page2.status).toBe(200);
    const body2 = page2.body as { habits: Array<{ name: string }>; total: number };
    expect(body2.total).toBe(3);
    expect(body2.habits.map((h) => h.name)).toEqual(['Habit 3']);

    const crashRes = await request(app, '/api/v1/system/crash-report', {
      method: 'POST',
      body: {
        message: 'TypeError: Cannot read properties of undefined',
        source: 'AppErrorBoundary',
        route: '/plans',
        clientVersion: '1.1.1',
      },
    });
    expect(crashRes.status).toBe(202);
    expect(crashRes.body).toEqual({ recorded: true });
  });

  it('suppresses automated test emails from reaching external recipients', async () => {
    const res = await sendEmail({
      to: 'real.person@gmail.com',
      subject: 'Test Subject',
      html: '<p>Hello</p>',
    });
    expect(res.sent).toBe(false);
    expect(res.error).toBeDefined();
  });

  it('handles 120 concurrent mixed API requests with zero 5xx errors', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'load@example.com' });
    await createTestHabit(app, token, { name: 'Daily Focus' });

    const endpoints = [
      { path: '/health', token: undefined },
      { path: '/ready', token: undefined },
      { path: '/api/v1/subscriptions/plans', token: undefined },
      { path: '/api/v1/habits', token },
      { path: '/api/v1/tokens/leaderboard?scope=weekly', token },
      { path: '/api/v1/workouts/library', token },
    ];

    const burst = Array.from({ length: 120 }, (_, i) => {
      const target = endpoints[i % endpoints.length];
      return request(app, target.path, target.token ? { token: target.token } : undefined);
    });

    const responses = await Promise.all(burst);
    const failures = responses.filter((r) => r.status >= 500 || r.status !== 200);
    expect(failures.length).toBe(0);
  });
});
