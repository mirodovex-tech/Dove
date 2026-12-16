import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { createTestApp, registerTestUser, createTestHabit, request } from './helpers.js';
import { dayPlans, habits, tokenLedger } from '../src/db/schema.js';
import { addDays, todayInTimezone } from '../src/lib/dates.js';
import { readDayPlan, saveDayPlan } from '../src/services/day-plans.js';
import { buildDaySchedule } from '../src/services/schedule.js';
import type { AuthUser } from '../src/types.js';

async function setup() {
  const { app, db } = await createTestApp();
  const session = await registerTestUser(app, { timezone: 'Africa/Lusaka' });
  const user = (await request(app, '/api/v1/auth/me', { token: session.token })).body.user as AuthUser;
  const date = todayInTimezone(user.timezone);
  const body = {
    requestId: randomUUID(), confirmed: true,
    plan: { date, items: [{ kind: 'task', name: 'Finish application', startTime: null, durationMinutes: 20 }] },
  };
  const save = (value: unknown = body) => request(app, '/api/v1/day-plans', { method: 'POST', token: session.token, body: value });
  return { app, db, session, user, date, body, save };
}
const routine = { kind: 'habit', name: 'Read a few pages', startTime: '09:00', durationMinutes: 15, schedule: { type: 'daily' } };

describe('reviewed day-plan persistence and owned receipts', () => {
  it('requires authentication and has no mutation while just reading a draft day', async () => {
    const { app, db, session, save, body } = await setup();
    expect((await request(app, '/api/v1/day-plans')).status).toBe(401);
    expect((await request(app, '/api/v1/day-plans', { method: 'POST', body })).status).toBe(401);
    const read = await request(app, '/api/v1/day-plans', { token: session.token });
    expect(read.status).toBe(200); expect(read.body.plan).toBeNull();
    expect(read.headers.get('cache-control')).toContain('no-store');
    expect(await db.select().from(dayPlans)).toHaveLength(0);
    expect((await save({ ...body, confirmed: false })).status).toBe(400);
    expect((await save({ requestId: body.requestId, plan: body.plan })).status).toBe(400);
    expect(await db.select().from(dayPlans)).toHaveLength(0);
  });

  it('saves mixed work atomically without turning a one-off task into a recurring habit', async () => {
    const { db, date, body, user, save } = await setup();
    const result = await save({ ...body, plan: { ...body.plan, items: [...body.plan.items, routine] } });
    expect(result.status).toBe(200);
    expect(result.body.items.map((item: any) => item.kind)).toEqual(['task', 'habit']);
    expect(result.body.items[0].habitId).toBeNull();
    const rows = await db.select().from(habits);
    expect(rows).toHaveLength(1); expect(rows[0].name).toBe(routine.name);
    expect(rows[0].startDate).toBe(date); expect(rows[0].endDate).toBeNull();
    expect((await buildDaySchedule(db, user, addDays(date, 1))).habits.map((h) => h.name)).toEqual([routine.name]);
    expect(result.body.items[0].completed).toBe(false);
  });

  it('returns the same durable receipt on replay instead of duplicating routines', async () => {
    const { db, body, save } = await setup();
    const mixed = { ...body, plan: { ...body.plan, items: [routine] } };
    const first = await save(mixed), second = await save(mixed);
    expect(first.status).toBe(200); expect(second.body).toEqual(first.body);
    expect(await db.select().from(habits)).toHaveLength(1);
    expect(await db.select().from(dayPlans)).toHaveLength(1);
  });

  it('rejects an edited payload with the same request reference', async () => {
    const { body, save, db } = await setup(); await save();
    const result = await save({ ...body, plan: { ...body.plan, items: [{ ...body.plan.items[0], name: 'Different work' }] } });
    expect(result.status).toBe(409); expect(result.body.error.code).toBe('PLAN_REQUEST_MISMATCH');
    expect(await db.select().from(dayPlans)).toHaveLength(1);
  });

  it('rejects another save reference for an occupied day rather than appending duplicates', async () => {
    const { body, save, db } = await setup(); await save();
    const result = await save({ ...body, requestId: randomUUID() });
    expect(result.status).toBe(409); expect(result.body.error.code).toBe('DAY_PLAN_EXISTS');
    expect(await db.select().from(dayPlans)).toHaveLength(1);
  });

  it('serializes concurrent replay of the same request', async () => {
    const { body, save, db } = await setup();
    const input = { ...body, plan: { ...body.plan, items: [routine] } };
    const results = await Promise.all([save(input), save(input), save(input)]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(await db.select().from(habits)).toHaveLength(1);
    expect(await db.select().from(dayPlans)).toHaveLength(1);
  });

  it('serializes different concurrent plans for the same day', async () => {
    const { body, save, db } = await setup();
    const results = await Promise.all([save(), save({ ...body, requestId: randomUUID() })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db.select().from(dayPlans)).toHaveLength(1);
  });

  it('keeps existing routine quotas and rolls back the whole mixed plan on a limit failure', async () => {
    const { app, session, body, db, save } = await setup();
    for (let index = 0; index < 4; index++) await createTestHabit(app, session.token, { name: `Existing ${index}` });
    const result = await save({ ...body, plan: { ...body.plan, items: [body.plan.items[0], routine, { ...routine, name: 'Another routine', startTime: '10:00' }] } });
    expect(result.status).toBe(403); expect(result.body.error.code).toBe('PLAN_LIMIT_REACHED');
    expect(await db.select().from(habits)).toHaveLength(4);
    expect(await db.select().from(dayPlans)).toHaveLength(0);
  });

  it('does not consume habit slots or issue habit tokens for today-only tasks', async () => {
    const { app, session, save, db } = await setup();
    for (let index = 0; index < 5; index++) await createTestHabit(app, session.token, { name: `Existing ${index}` });
    const saved = await save(); expect(saved.status).toBe(200);
    const before = await db.select().from(tokenLedger).where(eq(tokenLedger.userId, session.user.id));
    const result = await request(app, `/api/v1/day-plans/${saved.body.id}/tasks/${saved.body.items[0].id}`, {
      method: 'PUT', token: session.token, body: { completed: true, expectedVersion: 1 },
    });
    expect(result.status).toBe(200); expect(result.body.items[0].completed).toBe(true);
    const after = await db.select().from(tokenLedger).where(eq(tokenLedger.userId, session.user.id));
    expect(after).toEqual(before);
    expect(await db.select().from(habits)).toHaveLength(5);
  });

  it('rolls back routine creation if storing the plan receipt fails', async () => {
    const { db, body, save } = await setup();
    await db.execute(sql.raw("CREATE FUNCTION fail_plan_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic plan insert failure'; END; $$"));
    await db.execute(sql.raw('CREATE TRIGGER fail_plan_fixture BEFORE INSERT ON day_plans FOR EACH ROW EXECUTE FUNCTION fail_plan_fixture()'));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await save({ ...body, plan: { ...body.plan, items: [routine] } })).status).toBe(500);
      expect(await db.select().from(habits)).toHaveLength(0);
      expect(await db.select().from(dayPlans)).toHaveLength(0);
    } finally {
      errorLog.mockRestore();
      await db.execute(sql.raw('DROP TRIGGER fail_plan_fixture ON day_plans'));
      await db.execute(sql.raw('DROP FUNCTION fail_plan_fixture()'));
    }
  });

  it('does not recreate a linked routine deleted after the original save', async () => {
    const { db, body, save } = await setup();
    const input = { ...body, plan: { ...body.plan, items: [routine] } };
    const first = await save(input);
    await db.delete(habits).where(eq(habits.id, first.body.items[0].habitId));
    expect((await save(input)).body.id).toBe(first.body.id);
    expect(await db.select().from(habits)).toHaveLength(0);
  });

  it('rejects stale-day saves but still resolves an already committed receipt after midnight', async () => {
    const { save, body, date, db, user } = await setup();
    expect((await save({ ...body, plan: { ...body.plan, date: addDays(date, -1) } })).status).toBe(409);
    const first = await save();
    const realNow = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(realNow + 86_400_000);
      const replay = await saveDayPlan(db, user, body.requestId, body.plan as any);
      expect(replay.id).toBe(first.body.id);
      expect((await readDayPlan(db, user.id, { date }))?.id).toBe(first.body.id);
    } finally { vi.useRealTimers(); }
  });

  it('rejects duplicate routine names instead of silently creating another', async () => {
    const { app, session, body, save, db } = await setup();
    await createTestHabit(app, session.token, { name: routine.name });
    const result = await save({ ...body, plan: { ...body.plan, items: [routine] } });
    expect(result.status).toBe(409); expect(result.body.error.code).toBe('ROUTINE_ALREADY_EXISTS');
    expect(await db.select().from(dayPlans)).toHaveLength(0);
  });

  it('scopes date lookup, receipt lookup and task mutation to the signed-in account', async () => {
    const { app, session, body, save, db } = await setup(); const saved = await save();
    const other = await registerTestUser(app, { email: 'other-plan@example.invalid' });
    expect((await request(app, '/api/v1/day-plans', { token: other.token })).body.plan).toBeNull();
    expect((await request(app, `/api/v1/day-plans/requests/${body.requestId}`, { token: other.token })).status).toBe(404);
    expect((await request(app, `/api/v1/day-plans/${saved.body.id}/tasks/${saved.body.items[0].id}`, {
      method: 'PUT', token: other.token, body: { completed: true, expectedVersion: 1 },
    })).status).toBe(404);
    const own = await request(app, '/api/v1/day-plans', { method: 'POST', token: other.token, body });
    expect(own.status).toBe(200); expect(own.body.id).not.toBe(saved.body.id);
    expect(await db.select().from(dayPlans).where(eq(dayPlans.userId, session.user.id))).toHaveLength(1);
  });

  it('task toggles are versioned and idempotent without mutating the original save intent', async () => {
    const { app, session, save, body } = await setup(); const saved = await save();
    const path = `/api/v1/day-plans/${saved.body.id}/tasks/${saved.body.items[0].id}`;
    const put = (completed: boolean, expectedVersion: number) => request(app, path, { method: 'PUT', token: session.token, body: { completed, expectedVersion } });
    const checked = await put(true, 1); expect(checked.body.version).toBe(2);
    expect((await put(true, 1)).body.version).toBe(2);
    expect((await put(false, 1)).status).toBe(409);
    expect((await put(false, 2)).body.version).toBe(3);
    expect((await save()).body.request).toEqual(body.plan);
  });

  it('does not lose updates when two task changes compete with the same version', async () => {
    const { app, session, save, body } = await setup();
    const saved = await save({ ...body, plan: { ...body.plan, items: [body.plan.items[0], { ...body.plan.items[0], name: 'Prepare notes' }] } });
    const results = await Promise.all(saved.body.items.map((item: any) => request(app,
      `/api/v1/day-plans/${saved.body.id}/tasks/${item.id}`, {
        method: 'PUT', token: session.token, body: { completed: true, expectedVersion: 1 },
      })));
    expect(results.map((r: any) => r.status).sort()).toEqual([200, 409]);
    const current = await request(app, '/api/v1/day-plans', { token: session.token });
    expect(current.body.plan.items.filter((item: any) => item.completed)).toHaveLength(1);
    expect(current.body.plan.version).toBe(2);
  });

  it('never checks off a routine through the today-only task endpoint', async () => {
    const { app, session, body, save } = await setup();
    const saved = await save({ ...body, plan: { ...body.plan, items: [routine] } });
    const result = await request(app, `/api/v1/day-plans/${saved.body.id}/tasks/${saved.body.items[0].id}`, {
      method: 'PUT', token: session.token, body: { completed: true, expectedVersion: 1 },
    });
    expect(result.status).toBe(404);
  });

  it('encrypts plan text at rest and includes owned plans in JSON and CSV exports', async () => {
    const { app, session, save, db } = await setup(); await save();
    const raw = (await db.execute(sql`SELECT payload FROM day_plans`)) as { rows: { payload: string }[] };
    expect(raw.rows[0].payload).toMatch(/^enc:v1:/);
    expect(raw.rows[0].payload).not.toContain('Finish application');
    const exported = await request(app, '/api/v1/auth/export', { token: session.token });
    expect(exported.status).toBe(200); expect(exported.body.dayPlans[0].payload.items[0].name).toBe('Finish application');
    const csv = await app.request('/api/v1/auth/export?format=csv', { headers: { Authorization: `Bearer ${session.token}` } });
    expect(await csv.text()).toContain('day_plan');
  });

  it('deleting an account cascades plan receipts and task content without touching another account', async () => {
    const { app, session, save, db, body } = await setup(); await save();
    const other = await registerTestUser(app, { email: 'retained-plan@example.invalid' });
    await request(app, '/api/v1/day-plans', { method: 'POST', token: other.token, body });
    const result = await request(app, '/api/v1/auth/delete-account', { method: 'POST', token: session.token, body: { confirmText: 'DELETE' } });
    expect(result.status).toBe(204);
    expect(await db.select().from(dayPlans).where(eq(dayPlans.userId, session.user.id))).toHaveLength(0);
    expect(await db.select().from(dayPlans).where(eq(dayPlans.userId, other.user.id))).toHaveLength(1);
  });

  it('rejects invalid, overlapping, overnight or duplicate steps without persisting anything', async () => {
    const { body, save, db } = await setup();
    const invalid = [[], Array(4).fill(body.plan.items[0]), [{ ...body.plan.items[0], name: '' }],
      [{ ...body.plan.items[0], startTime: '23:55', durationMinutes: 20 }],
      [{ ...body.plan.items[0], startTime: '09:00' }, { ...body.plan.items[0], name: 'Other step', startTime: '09:10' }],
      [{ ...body.plan.items[0], schedule: { type: 'daily' } }],
    ];
    for (const items of invalid) expect((await save({ ...body, plan: { ...body.plan, items } })).status).toBe(400);
    expect(await db.select().from(dayPlans)).toHaveLength(0);
  });

  it('new table RLS denies an unscoped role and isolates a set account context', async () => {
    const { db, session, save } = await setup(); await save();
    await db.execute(sql.raw('CREATE ROLE day_plan_rls_fixture NOLOGIN'));
    await db.execute(sql.raw('GRANT USAGE ON SCHEMA public TO day_plan_rls_fixture'));
    await db.execute(sql.raw('GRANT SELECT ON day_plans TO day_plan_rls_fixture'));
    try {
      await db.execute(sql.raw('SET ROLE day_plan_rls_fixture'));
      await db.execute(sql`SELECT set_config('app.current_user_id', '', false)`);
      expect(((await db.execute(sql`SELECT id FROM day_plans`)) as any).rows).toHaveLength(0);
      await db.execute(sql`SELECT set_config('app.current_user_id', ${session.user.id}, false)`);
      expect(((await db.execute(sql`SELECT id FROM day_plans`)) as any).rows).toHaveLength(1);
      await db.execute(sql`SELECT set_config('app.current_user_id', 'other-account', false)`);
      expect(((await db.execute(sql`SELECT id FROM day_plans`)) as any).rows).toHaveLength(0);
    } finally {
      await db.execute(sql.raw('RESET ROLE'));
      await db.execute(sql`SELECT set_config('app.current_user_id', '', false)`);
      await db.execute(sql.raw('DROP OWNED BY day_plan_rls_fixture'));
      await db.execute(sql.raw('DROP ROLE day_plan_rls_fixture'));
    }
  });
});
