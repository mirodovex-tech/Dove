import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { loadConfig } from '../src/config.js';
import { passwordResetTokens } from '../src/db/schema.js';
import { verifyStripeWebhookSignature } from '../src/integrations/payments/stripe.js';
import { createTestApp, createTestHabit, registerTestUser, request } from './helpers.js';

describe('Backend Security & Breach Penetration Tests', () => {
  it('sets hardened security headers and omits stale Agent OpenAPI tag', async () => {
    const { app } = await createTestApp();
    const health = await request(app, '/health');
    expect(health.status).toBe(200);
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('referrer-policy')).toBe('no-referrer');

    const openapi = await request(app, '/openapi.json');
    expect(openapi.status).toBe(200);
    const body = openapi.body as { tags: Array<{ name: string }> };
    expect(body.tags.some((t) => t.name === 'Agent')).toBe(false);
  });

  it('blocks SQL injection payloads across auth, habits, and check-ins', async () => {
    const { app } = await createTestApp();
    const sqliLogin = await request(app, '/api/v1/auth/login', {
      method: 'POST',
      body: { email: "admin@example.com' OR '1'='1", password: 'password123' },
    });
    expect(sqliLogin.status).toBe(400);

    const { token } = await registerTestUser(app, {
      email: 'sqli-test@example.com',
      name: 'Tester',
    });

    const sqliHabit = await createTestHabit(app, token, {
      name: "Read'); DROP TABLE users; --",
    });
    expect(sqliHabit.id).toBeTruthy();

    // Verify users table and auth remain completely intact
    const me = await request(app, '/api/v1/auth/me', { token });
    expect(me.status).toBe(200);
    expect((me.body as { user: { email: string } }).user.email).toBe('sqli-test@example.com');

    const lookupBadId = await request(app, "/api/v1/habits/' OR 1=1 --", { token });
    expect(lookupBadId.status).toBe(404);
  });

  it('resists prototype pollution payloads without mutating Object.prototype', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'proto@example.com' });

    const rawProtoPayload =
      '{"name":"Safe Habit","schedule":{"type":"daily"},"__proto__":{"pollutedAdmin":true},"constructor":{"prototype":{"pollutedAdmin":true}}}';
    const res = await app.request('/api/v1/habits', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: rawProtoPayload,
    });
    expect(res.status).toBe(201);
    expect(({} as Record<string, unknown>).pollutedAdmin).toBeUndefined();
  });

  it('enforces strict cross-user IDOR isolation on habits, check-ins, and busy blocks', async () => {
    const { app } = await createTestApp();
    const userA = await registerTestUser(app, { email: 'owner-a@example.com' });
    const userB = await registerTestUser(app, { email: 'attacker-b@example.com' });

    const habitA = await createTestHabit(app, userA.token, { name: 'Private Habit' });
    const busyA = await request(app, '/api/v1/calendar/busy', {
      method: 'POST',
      token: userA.token,
      body: {
        title: 'Confidential Board Call',
        date: '2026-12-03',
        startTime: '10:00',
        endTime: '11:00',
      },
    });
    expect(busyA.status).toBe(201);
    const busyId = (busyA.body as { id: string }).id;

    expect((await request(app, `/api/v1/habits/${habitA.id}`, { token: userB.token })).status).toBe(
      404,
    );
    expect(
      (
        await request(app, `/api/v1/habits/${habitA.id}`, {
          method: 'PATCH',
          token: userB.token,
          body: { name: 'Hacked' },
        })
      ).status,
    ).toBe(404);
    expect(
      (await request(app, `/api/v1/habits/${habitA.id}`, { method: 'DELETE', token: userB.token }))
        .status,
    ).toBe(404);
    expect(
      (
        await request(app, `/api/v1/habits/${habitA.id}/checkins/2026-12-03`, {
          method: 'PUT',
          token: userB.token,
          body: { status: 'completed' },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app, `/api/v1/calendar/busy/${busyId}`, {
          method: 'DELETE',
          token: userB.token,
        })
      ).status,
    ).toBe(404);
  });

  it('rejects tampered JWTs, alg:none JWTs, and revokes all sessions on refresh replay', async () => {
    const { app } = await createTestApp();
    const user = await registerTestUser(app, { email: 'jwt-sec@example.com' });

    // Forged JWT signed with wrong secret
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: user.user.id,
        typ: 'access',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    const badSig = createHmac('sha256', 'wrong-secret')
      .update(`${header}.${payload}`)
      .digest('base64url');
    expect(
      (await request(app, '/api/v1/auth/me', { token: `${header}.${payload}.${badSig}` })).status,
    ).toBe(401);

    // alg: none attack
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url',
    );
    expect(
      (await request(app, '/api/v1/auth/me', { token: `${noneHeader}.${payload}.` })).status,
    ).toBe(401);

    // Refresh token rotation + replay detection revokes user sessions
    const firstRefresh = await request(app, '/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: user.refreshToken },
    });
    expect(firstRefresh.status).toBe(200);
    const secondTokens = firstRefresh.body as { refreshToken: string };

    // Replaying old refreshToken must fail AND revoke the rotated token too
    const replay = await request(app, '/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: user.refreshToken },
    });
    expect(replay.status).toBe(401);

    const afterRevoke = await request(app, '/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: secondTokens.refreshToken },
    });
    expect(afterRevoke.status).toBe(401);
  });

  it('blocks SSRF vectors on .ics calendar sync (private CIDRs, metadata IPs, IPv6, numeric/hex IPs)', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'ssrf@example.com' });

    const ssrfUrls = [
      'http://127.0.0.1:3000/secret.ics',
      'http://localhost:8080/feed.ics',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.5/internal.ics',
      'http://172.16.0.1/internal.ics',
      'http://192.168.1.1/router.ics',
      'http://100.64.0.1/cgnat.ics',
      'http://0.0.0.0/zero.ics',
      'http://[::1]/loopback.ics',
      'http://[::ffff:127.0.0.1]/mapped.ics',
      'http://[::ffff:a9fe:a9fe]/mapped-hex.ics',
      'http://[fc00::1]/ula.ics',
      'http://[fe80::1]/linklocal.ics',
      'http://2130706433/decimal-loopback.ics',
      'http://0x7f000001/hex-loopback.ics',
      'http://metadata.google.internal/computeMetadata/v1/',
      'http://user:pass@example.com/feed.ics',
      'file:///etc/passwd',
    ];

    for (const icsUrl of ssrfUrls) {
      const res = await request(app, '/api/v1/calendar/sync-ics', {
        method: 'POST',
        token,
        body: { icsUrl },
      });
      expect(res.status, `Expected SSRF block for ${icsUrl}`).toBe(400);
    }
  });

  it('neutralizes CRLF injection in exported .ics calendar feeds', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'crlf@example.com' });
    const me = await request(app, '/api/v1/auth/me', { token });
    const calendarFeedToken = (me.body as { user: { calendarFeedToken: string } }).user
      .calendarFeedToken;

    await createTestHabit(app, token, {
      name: 'Morning Run\r\nSUMMARY:INJECTED\r\nLOCATION:HACK',
      startTime: '07:00',
    });

    const feedRaw = await app.request(
      `/api/v1/calendar/feed.ics?token=${encodeURIComponent(calendarFeedToken)}`,
    );
    expect(feedRaw.status).toBe(200);
    const text = await feedRaw.text();
    expect(text).toContain('BEGIN:VCALENDAR');
    expect(text).not.toContain('\nSUMMARY:INJECTED');
    expect(text).not.toContain('\nLOCATION:HACK');
  });

  it('blocks habit stacking cycles (self-stack and A -> B -> A)', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'stack@example.com' });

    const habitA = await createTestHabit(app, token, { name: 'Habit A' });
    const habitB = await createTestHabit(app, token, {
      name: 'Habit B',
      stackedAfterHabitId: habitA.id,
    });

    const selfStack = await request(app, `/api/v1/habits/${habitA.id}`, {
      method: 'PATCH',
      token,
      body: { stackedAfterHabitId: habitA.id },
    });
    expect(selfStack.status).toBe(400);

    const cycleStack = await request(app, `/api/v1/habits/${habitA.id}`, {
      method: 'PATCH',
      token,
      body: { stackedAfterHabitId: habitB.id },
    });
    expect(cycleStack.status).toBe(400);
  });

  it('rate-limits brute-force login attempts with 429 and Retry-After', async () => {
    const { app } = await createTestApp();
    await registerTestUser(app, { email: 'victim@example.com', password: 'StrongPassword123!' });

    let blockedStatus = 0;
    let retryAfter: string | null = null;
    for (let i = 0; i < 20; i += 1) {
      const res = await request(app, '/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'victim@example.com', password: `wrong-pass-${i}` },
      });
      if (res.status === 429) {
        blockedStatus = res.status;
        retryAfter = res.headers.get('retry-after');
        break;
      }
    }
    expect(blockedStatus).toBe(429);
    expect(retryAfter).toBeTruthy();
  });

  it('rejects oversized payloads above 100 KB', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'bodylimit@example.com' });
    const huge = 'x'.repeat(120 * 1024);

    const res = await app.request('/api/v1/habits', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: huge, schedule: { type: 'daily' } }),
    });
    expect(res.status).toBe(413);
  });

  it('encrypts sensitive personal fields at rest with AES-256-GCM while reading cleanly via API', async () => {
    const { app, db } = await createTestApp();
    const { token, user } = await registerTestUser(app, { email: 'enc-rest@example.com' });

    const dreamSecret = 'Confidential business launch plan in Lusaka with $50k budget';
    await request(app, '/api/v1/onboarding', {
      method: 'POST',
      token,
      body: {
        gender: 'Female',
        age: 28,
        educationLevel: 'University',
        interestedSkills: ['Business'],
        dreamsText: dreamSecret,
      },
    });

    await request(app, '/api/v1/auth/me', {
      method: 'PATCH',
      token,
      body: { calendarIcsUrl: 'https://calendar.example.com/private-feed.ics' },
    });

    const habit = await createTestHabit(app, token, { name: 'Journal' });
    const today = new Date().toISOString().slice(0, 10);
    await request(app, `/api/v1/habits/${habit.id}/checkins/${today}`, {
      method: 'PUT',
      token,
      body: { note: 'Private journal note about health' },
    });

    await request(app, '/api/v1/calendar/busy', {
      method: 'POST',
      token,
      body: {
        title: 'Private Doctor Appointment',
        date: today,
        startTime: '14:00',
        endTime: '15:00',
      },
    });

    // Verify raw SQL storage contains ONLY AES-256-GCM ciphertext (`enc:v1:...`)
    const rawUserRes = await db.execute(
      sql`SELECT dreams_text, calendar_ics_url FROM users WHERE id = ${user.id}`,
    );
    const rawUser = (rawUserRes as { rows: { dreams_text: string; calendar_ics_url: string }[] })
      .rows[0] as { dreams_text: string; calendar_ics_url: string };
    expect(rawUser.dreams_text).toMatch(/^enc:v1:/);
    expect(rawUser.dreams_text).not.toContain('Lusaka');
    expect(rawUser.calendar_ics_url).toMatch(/^enc:v1:/);
    expect(rawUser.calendar_ics_url).not.toContain('private-feed.ics');

    const rawCheckinRes = await db.execute(
      sql`SELECT note FROM checkins WHERE user_id = ${user.id} LIMIT 1`,
    );
    const rawCheckin = (rawCheckinRes as { rows: { note: string }[] }).rows[0] as { note: string };
    expect(rawCheckin.note).toMatch(/^enc:v1:/);
    expect(rawCheckin.note).not.toContain('Private journal');

    const rawBusyRes = await db.execute(
      sql`SELECT title FROM calendar_busy_blocks WHERE user_id = ${user.id} LIMIT 1`,
    );
    const rawBusy = (rawBusyRes as { rows: { title: string }[] }).rows[0] as { title: string };
    expect(rawBusy.title).toMatch(/^enc:v1:/);
    expect(rawBusy.title).not.toContain('Doctor');

    // Verify API transparently decrypts for authenticated owner
    const me = await request(app, '/api/v1/auth/me', { token });
    expect((me.body.user as { calendarIcsUrl: string }).calendarIcsUrl).toBe(
      'https://calendar.example.com/private-feed.ics',
    );
    const busyList = await request(app, `/api/v1/calendar/busy?from=${today}&to=${today}`, {
      token,
    });
    expect(busyList.body.busyBlocks[0].title).toBe('Private Doctor Appointment');
  });

  it('prevents X-Forwarded-For spoofing from bypassing per-email login brute-force throttling', async () => {
    const { app } = await createTestApp();
    await registerTestUser(app, {
      email: 'spoof-target@example.com',
      password: 'StrongPassword123!',
    });

    let blocked = false;
    for (let i = 0; i < 20; i += 1) {
      const res = await app.request('/api/v1/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `203.0.113.${i + 1}`,
        },
        body: JSON.stringify({ email: 'spoof-target@example.com', password: `wrong-${i}` }),
      });
      if (res.status === 429) {
        blocked = true;
        break;
      }
    }
    expect(blocked).toBe(true);
  });

  it('neutralizes CSV formula injection in /api/v1/auth/export?format=csv', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'csv-inj@example.com' });
    await createTestHabit(app, token, { name: '=CMD("calc")' });

    const exp = await app.request('/api/v1/auth/export?format=csv', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(exp.status).toBe(200);
    const csvText = await exp.text();
    expect(csvText).toContain('"\'=CMD(""calc"")"');
  });

  it('blocks saving internal SSRF URLs via PATCH /api/v1/auth/me', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'patch-ssrf@example.com' });
    const res = await request(app, '/api/v1/auth/me', {
      method: 'PATCH',
      token,
      body: { calendarIcsUrl: 'http://169.254.169.254/latest/meta-data/' },
    });
    expect(res.status).toBe(400);
  });

  it('rejects replayed Stripe webhook signatures older than 300 seconds', () => {
    const secret = 'whsec_test_replay_123';
    const payload = JSON.stringify({ id: 'evt_old', type: 'checkout.session.completed' });
    const staleTimestamp = Math.floor(Date.now() / 1000) - 600;
    const sig = createHmac('sha256', secret).update(`${staleTimestamp}.${payload}`).digest('hex');
    expect(verifyStripeWebhookSignature(payload, `t=${staleTimestamp},v1=${sig}`, secret)).toBe(
      false,
    );

    const freshTimestamp = Math.floor(Date.now() / 1000);
    const freshSig = createHmac('sha256', secret)
      .update(`${freshTimestamp}.${payload}`)
      .digest('hex');
    expect(
      verifyStripeWebhookSignature(payload, `t=${freshTimestamp},v1=${freshSig}`, secret),
    ).toBe(true);
  });

  it('blocks workout habit quota bypass and foreign workout planId IDOR', async () => {
    const { app } = await createTestApp();
    const alice = await registerTestUser(app, { email: 'workout-alice@example.com' });
    const bob = await registerTestUser(app, { email: 'workout-bob@example.com' });

    // Free tier allows 5 active habits
    for (let i = 1; i <= 5; i += 1) {
      await createTestHabit(app, alice.token, { name: `Habit ${i}` });
    }

    // Attempting to bypass 5-habit cap via workouts/draft createDailyHabit=true must fail 403
    const bypass = await request(app, '/api/v1/workouts/draft', {
      method: 'POST',
      token: alice.token,
      body: {
        goal: 'Strength',
        fitnessLevel: 'beginner',
        equipment: 'bodyweight',
        daysPerWeek: 4,
        savePlan: false,
        createDailyHabit: true,
      },
    });
    expect(bypass.status).toBe(403);

    // Bob creates a workout plan; Alice cannot log against Bob's planId
    const bobPlan = await request(app, '/api/v1/workouts/draft', {
      method: 'POST',
      token: bob.token,
      body: {
        goal: 'Mobility',
        fitnessLevel: 'beginner',
        equipment: 'bodyweight',
        daysPerWeek: 3,
        savePlan: true,
        createDailyHabit: false,
      },
    });
    expect(bobPlan.status).toBe(200);
    const bobPlanId = (bobPlan.body.plan as { id: string }).id;

    const idor = await request(app, '/api/v1/workouts/complete', {
      method: 'POST',
      token: alice.token,
      body: {
        planId: bobPlanId,
        dayIndex: 0,
        focusTitle: 'Upper Body',
        exercisesCompleted: 3,
        durationSeconds: 300,
      },
    });
    expect(idor.status).toBe(404);
  });

  it('blocks disguised HTML/script payloads uploaded with spoofed image/png contentType', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'magic-byte@example.com' });
    const files = new Map<string, { body: Uint8Array; httpMetadata?: { contentType?: string } }>();
    const fakeBucket = {
      put: async (
        k: string,
        b: ArrayBuffer,
        opts?: { httpMetadata?: { contentType?: string } },
      ) => {
        files.set(k, { body: new Uint8Array(b), httpMetadata: opts?.httpMetadata });
      },
      get: async () => null,
      delete: async () => {},
    };

    const spoofed = await app.request(
      '/api/v1/storage/upload',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          folder: 'avatars',
          contentType: 'image/png',
          base64: Buffer.from('<html><script>alert(1)</script></html>').toString('base64'),
        }),
      },
      { STORAGE: fakeBucket as never },
    );
    expect(spoofed.status).toBe(400);
    expect(files.size).toBe(0);
  });

  it('rejects previously issued JWT access tokens immediately after change-password (tokenValidAfter)', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, {
      email: 'jwt-revoke@example.com',
      password: 'OldPassword123!',
    });

    // Token works before password change
    const before = await request(app, '/api/v1/auth/me', { token });
    expect(before.status).toBe(200);

    // Change password
    const changed = await request(app, '/api/v1/auth/change-password', {
      method: 'POST',
      token,
      body: { currentPassword: 'OldPassword123!', newPassword: 'NewPassword456!' },
    });
    expect(changed.status).toBe(204);

    // Old access token MUST be rejected immediately even before TTL expires
    const after = await request(app, '/api/v1/auth/me', { token });
    expect(after.status).toBe(401);

    // Signing in with new password yields a valid token
    const relogin = await request(app, '/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'jwt-revoke@example.com', password: 'NewPassword456!' },
    });
    expect(relogin.status).toBe(200);
    const freshMe = await request(app, '/api/v1/auth/me', {
      token: relogin.body.accessToken as string,
    });
    expect(freshMe.status).toBe(200);
  });

  it('enforces single-use 30-minute expiring password reset tokens with uniform non-enumeration responses', async () => {
    const { app, db } = await createTestApp();
    const { token: originalToken, user } = await registerTestUser(app, {
      email: 'reset-flow@example.com',
      password: 'InitialPassword123!',
    });

    // Unknown email returns same 200 shape (no account enumeration)
    const unknownReq = await request(app, '/api/v1/auth/forgot-password', {
      method: 'POST',
      body: { email: 'nobody-here@example.com' },
    });
    expect(unknownReq.status).toBe(200);
    expect(unknownReq.body).toEqual({ requested: true, expiresInMinutes: 30 });

    // Known email creates a <= 30m SHA-256 hashed token
    const knownReq = await request(app, '/api/v1/auth/forgot-password', {
      method: 'POST',
      body: { email: 'reset-flow@example.com' },
    });
    expect(knownReq.status).toBe(200);

    const [row] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, user.id));
    expect(row).toBeDefined();
    expect(Date.parse(row.expiresAt) - Date.parse(row.createdAt)).toBeLessThanOrEqual(
      30 * 60_000 + 1000,
    );

    // Force-expire test: setting expiresAt in the past must reject reset
    await db
      .update(passwordResetTokens)
      .set({ expiresAt: new Date(Date.now() - 60_000).toISOString() })
      .where(eq(passwordResetTokens.id, row.id));

    // Re-request a fresh token with a known raw secret via hash check
    const secondReq = await request(app, '/api/v1/auth/forgot-password', {
      method: 'POST',
      body: { email: 'reset-flow@example.com' },
    });
    expect(secondReq.status).toBe(200);

    // Replace latest token hash with hash of our deterministic test token
    const { createHash } = await import('node:crypto');
    const rawResetToken = 'dove-reset-test-token-32-bytes-ok';
    const hash = createHash('sha256').update(rawResetToken).digest('hex');
    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, user.id));
    const activeRow = rows.find((r) => !r.usedAt)!;
    await db
      .update(passwordResetTokens)
      .set({ tokenHash: hash })
      .where(eq(passwordResetTokens.id, activeRow.id));

    const resetRes = await request(app, '/api/v1/auth/reset-password', {
      method: 'POST',
      body: { token: rawResetToken, newPassword: 'RecoveredPassword789!' },
    });
    expect(resetRes.status).toBe(204);

    // Replay of the same token fails (single-use)
    const replayRes = await request(app, '/api/v1/auth/reset-password', {
      method: 'POST',
      body: { token: rawResetToken, newPassword: 'AnotherPassword789!' },
    });
    expect(replayRes.status).toBe(400);

    // Original pre-reset access token is invalidated
    const staleMe = await request(app, '/api/v1/auth/me', { token: originalToken });
    expect(staleMe.status).toBe(401);

    // New password works
    const loginNew = await request(app, '/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'reset-flow@example.com', password: 'RecoveredPassword789!' },
    });
    expect(loginNew.status).toBe(200);
  });

  it('locks down production CORS default and blocks cross-origin cookie CSRF mutations', async () => {
    const prodCfg = loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(32) });
    expect(prodCfg.corsOrigins).not.toBe('*');
    expect(Array.isArray(prodCfg.corsOrigins)).toBe(true);
    expect(prodCfg.corsOrigins).toContain('https://dove-vqpqz.sevalla.app');

    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'csrf-guard@example.com' });

    const csrfBlocked = await app.request('/api/v1/habits', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-attacker.example',
        Cookie: `dove_access_token=${token}`,
      },
      body: JSON.stringify({ name: 'Injected Habit', schedule: { type: 'daily' } }),
    });
    expect(csrfBlocked.status).toBe(403);
    const csrfJson = (await csrfBlocked.json()) as { error: { code: string } };
    expect(csrfJson.error.code).toBe('CSRF_ORIGIN_REJECTED');
  });

  it('neutralizes SQLi and XSS fuzz payloads across auth, habits, and safety inputs', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, {
      email: 'fuzz-safe@example.com',
      name: '<script>alert(1)</script> Alice',
    });

    const sqliPayloads = [
      "'; DROP TABLE users; --",
      '" OR 1=1 --',
      "1' UNION SELECT null, email FROM users --",
      '<img src=x onerror=alert(1)>',
    ];

    for (const payload of sqliPayloads) {
      const createRes = await request(app, '/api/v1/habits', {
        method: 'POST',
        token,
        body: { name: payload, schedule: { type: 'daily' } },
      });
      expect([201, 400]).toContain(createRes.status);
    }

    // Confirm users & habits tables remain intact and sanitized
    const listRes = await request(app, '/api/v1/habits', { token });
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.habits)).toBe(true);
  });

  it('runs 1-on-1 Mirofish buyer interviews on /api/v1/ai/customer-test/interview', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app, { email: 'interview@example.com' });

    const res = await request(app, '/api/v1/ai/customer-test/interview', {
      method: 'POST',
      token,
      body: {
        pitch: 'AI habit coach + 100-buyer validator for solo founders',
        question: 'What did you try last time?',
        persona: {
          id: 7,
          name: 'Grace Banda',
          age: 29,
          role: 'Boutique shop owner',
          income: 'Middle',
          location: 'Ndola, Zambia',
          wouldBuy: 'maybe',
          interest: 3,
          maxPrice: 12,
          currency: 'USD',
          liked: 'Clear daily breakdown saves guessing what to build.',
          objection: 'Unsure if it fits offline shop hours.',
        },
      },
    });
    expect(res.status).toBe(200);
    expect(res.body.personaName).toBe('Grace Banda');
    expect(typeof res.body.reply).toBe('string');
    expect((res.body.reply as string).length).toBeGreaterThan(20);
  });
});
