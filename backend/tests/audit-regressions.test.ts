import { afterEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { config } from '../src/config.js';
import { oauthAccounts, users } from '../src/db/schema.js';
import * as email from '../src/integrations/email/resend.js';
import { findSession, rotateSession } from '../src/services/sessions.js';
import { createTestApp, registerTestUser, request } from './helpers.js';

const clerk = vi.hoisted(() => ({ profile: vi.fn(), verify: vi.fn() }));
vi.mock('@clerk/backend', () => ({
  createClerkClient: () => ({ users: { getUser: clerk.profile } }),
  verifyToken: clerk.verify,
}));
const originalClerkSecret = config.clerk.secretKey;
afterEach(() => {
  config.clerk.secretKey = originalClerkSecret;
  vi.restoreAllMocks();
  clerk.profile.mockReset();
  clerk.verify.mockReset();
});

function mockClerk(address: string, status = 'verified') {
  config.clerk.secretKey = 'test-only-not-a-real-secret';
  clerk.verify.mockResolvedValue({
    sub: 'synthetic-clerk-subject',
    email: address,
    name: 'Synthetic identity',
  });
  clerk.profile.mockResolvedValue({
    primaryEmailAddressId: 'primary',
    emailAddresses: [{ id: 'primary', emailAddress: address, verification: { status } }],
    firstName: 'Synthetic',
    lastName: 'Identity',
    username: null,
  });
}

describe('local adversarial regressions (no real identity/email providers)', () => {
  it('never auto-links a new Clerk identity to an existing Dove account by email', async () => {
    const { app, db } = await createTestApp();
    const owner = await registerTestUser(app, { email: 'owner@example.invalid' });
    mockClerk(owner.user.email);
    const attack = await request(app, '/api/v1/auth/me', { token: 'synthetic-clerk-token' });
    expect(attack.status).toBe(401);
    expect(
      await db.select().from(oauthAccounts).where(eq(oauthAccounts.userId, owner.user.id)),
    ).toHaveLength(0);
    expect((await request(app, '/api/v1/auth/me', { token: owner.token })).status).toBe(200);
  });
  it('refuses to provision an unverified Clerk email even when a signed claim contains it', async () => {
    const { app, db } = await createTestApp();
    mockClerk('unverified@example.invalid', 'unverified');
    expect((await request(app, '/api/v1/auth/me', { token: 'synthetic-clerk-token' })).status).toBe(
      401,
    );
    expect(await db.select().from(users)).toHaveLength(0);
  });
  it('fails closed when Clerk profile verification is unavailable', async () => {
    const { app, db } = await createTestApp();
    mockClerk('claimed@example.invalid');
    clerk.profile.mockRejectedValue(new Error('synthetic identity provider offline'));
    expect((await request(app, '/api/v1/auth/me', { token: 'synthetic-clerk-token' })).status).toBe(
      401,
    );
    expect(await db.select().from(users)).toHaveLength(0);
  });
  it('allows a verified new Clerk identity and thereafter uses the exact stored provider subject', async () => {
    const { app, db } = await createTestApp();
    mockClerk('verified@example.invalid');
    const first = await request(app, '/api/v1/auth/me', { token: 'synthetic-clerk-token' });
    expect(first.status).toBe(200);
    expect(first.body.user.email).toBe('verified@example.invalid');
    clerk.profile.mockRejectedValue(
      new Error('profile no longer needed for an already-linked identity'),
    );
    const next = await request(app, '/api/v1/auth/me', { token: 'synthetic-clerk-token' });
    expect(next.status).toBe(200);
    expect(next.body.user.id).toBe(first.body.user.id);
    expect(await db.select().from(users)).toHaveLength(1);
  });
  it('consumes a refresh session at most once even with two stale concurrent snapshots', async () => {
    const { app, db } = await createTestApp();
    const owner = await registerTestUser(app, { email: 'refresh-race@example.invalid' });
    const snapshot = await findSession(db, owner.refreshToken);
    expect(snapshot).toBeTruthy();
    const outcomes = await Promise.allSettled([
      rotateSession(db, snapshot!),
      rotateSession(db, snapshot!),
    ]);
    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === 'rejected')).toHaveLength(1);
  });
  it('never sends a deletion success notification when the deletion transaction fails', async () => {
    const { app, db } = await createTestApp();
    const owner = await registerTestUser(app, { email: 'delete-rollback@example.invalid' });
    const send = vi.spyOn(email, 'sendAccountSecurityEmail').mockResolvedValue({ sent: false });
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('synthetic database failure'));
    const result = await request(app, '/api/v1/auth/delete-account', {
      method: 'POST',
      token: owner.token,
      body: { password: 'Password123!' },
    });
    expect(result.status).toBe(500);
    expect(send.mock.calls.length).toBe(0);
    expect((await request(app, '/api/v1/auth/me', { token: owner.token })).status).toBe(200);
  });
  it('does not report deletion as failed after commit if notification delivery throws', async () => {
    const { app, db } = await createTestApp();
    const owner = await registerTestUser(app, { email: 'delete-notify@example.invalid' });
    vi.spyOn(email, 'sendAccountSecurityEmail').mockImplementation(async () => {
      expect(await db.select().from(users).where(eq(users.id, owner.user.id))).toHaveLength(0);
      throw new Error('synthetic email failure');
    });
    const result = await request(app, '/api/v1/auth/delete-account', {
      method: 'POST',
      token: owner.token,
      body: { password: 'Password123!' },
    });
    expect(result.status).toBe(204);
    expect((await request(app, '/api/v1/auth/me', { token: owner.token })).status).toBe(401);
  });
  it('invalidates bearer and cookie sessions during confirmed web sign-out', async () => {
    const { app } = await createTestApp();
    const owner = await registerTestUser(app, { email: 'signout@example.invalid' });
    const result = await request(app, '/api/v1/auth/logout-current', {
      method: 'POST',
      token: owner.token,
    });
    expect(result.status).toBe(204);
    expect(result.headers.get('set-cookie')).toContain('dove_access_token=;');
    expect((await request(app, '/api/v1/auth/me', { token: owner.token })).status).toBe(401);
    expect(
      (
        await request(app, '/api/v1/auth/me', {
          headers: { Cookie: `dove_access_token=${owner.token}` },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app, '/api/v1/auth/refresh', {
          method: 'POST',
          body: { refreshToken: owner.refreshToken },
        })
      ).status,
    ).toBe(401);
    const login = await request(app, '/api/v1/auth/login', {
      method: 'POST',
      body: { email: owner.user.email, password: 'Password123!' },
    });
    expect(login.status).toBe(200);
    expect((await request(app, '/api/v1/auth/me', { token: login.body.accessToken })).status).toBe(
      200,
    );
  });
  it('cannot skip cookie-CSRF protection with a malformed Authorization header', async () => {
    const { app } = await createTestApp();
    const owner = await registerTestUser(app, { email: 'csrf-fallback@example.invalid' });
    for (const authorization of ['Basic fake', 'Bearer   ']) {
      const result = await request(app, '/api/v1/habits', {
        method: 'POST',
        headers: {
          Origin: 'https://attacker.invalid',
          Cookie: `dove_access_token=${owner.token}`,
          Authorization: authorization,
        },
        body: { name: 'Injected', schedule: { type: 'daily' } },
      });
      expect(result.status).toBe(403);
    }
    const noOrigin = await request(app, '/api/v1/habits', {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'cross-site', Cookie: `dove_access_token=${owner.token}` },
      body: { name: 'Injected', schedule: { type: 'daily' } },
    });
    expect(noOrigin.status).toBe(403);
    expect((await request(app, '/api/v1/habits', { token: owner.token })).body.total).toBe(0);
  });
});
