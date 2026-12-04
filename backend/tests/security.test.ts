import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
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

    const lookupBadId = await request(
      app,
      "/api/v1/habits/' OR 1=1 --",
      { token },
    );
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
      body: { title: 'Confidential Board Call', date: '2026-12-03', startTime: '10:00', endTime: '11:00' },
    });
    expect(busyA.status).toBe(201);
    const busyId = (busyA.body as { id: string }).id;

    expect((await request(app, `/api/v1/habits/${habitA.id}`, { token: userB.token })).status).toBe(404);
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
      (await request(app, `/api/v1/habits/${habitA.id}`, { method: 'DELETE', token: userB.token })).status,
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
      (await request(app, `/api/v1/calendar/busy/${busyId}`, { method: 'DELETE', token: userB.token })).status,
    ).toBe(404);
  });

  it('rejects tampered JWTs, alg:none JWTs, and revokes all sessions on refresh replay', async () => {
    const { app } = await createTestApp();
    const user = await registerTestUser(app, { email: 'jwt-sec@example.com' });

    // Forged JWT signed with wrong secret
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: user.user.id, typ: 'access', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const badSig = createHmac('sha256', 'wrong-secret').update(`${header}.${payload}`).digest('base64url');
    expect((await request(app, '/api/v1/auth/me', { token: `${header}.${payload}.${badSig}` })).status).toBe(401);

    // alg: none attack
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    expect((await request(app, '/api/v1/auth/me', { token: `${noneHeader}.${payload}.` })).status).toBe(401);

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
    const calendarFeedToken = (me.body as { user: { calendarFeedToken: string } }).user.calendarFeedToken;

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
});
