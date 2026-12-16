import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { JWTPayload } from 'jose';
import { config } from '../src/config.js';
import { oauthAccounts, oauthLinkRequests, users } from '../src/db/schema.js';
import {
  createTestApp,
  registerTestUser,
  request,
  type TestApp,
  type TestSession,
} from './helpers.js';
const base = '/api/v1/auth/google';
const origin = 'https://dove.example';
const original = { ...config.google };
let app: TestApp;
let db: Awaited<ReturnType<typeof createTestApp>>['db'];
let session: TestSession;
let nonce = '';
let identity: { sub: string; email: string };
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
function cookieFrom(headers: Headers, name: string) {
  return (
    headers
      .getSetCookie()
      .find((s) => s.startsWith(name + '=') && !s.startsWith(name + '=;'))
      ?.split(';')[0] ?? ''
  );
}
async function start(token = session.token, password = 'Password123!') {
  const response = await request(app, base + '/link/start', {
    method: 'POST',
    token,
    headers: { Origin: origin },
    body: { password },
  });
  return response;
}
async function googleCallback(authorizationUrl: string, transactionCookie: string) {
  const url = new URL(authorizationUrl);
  nonce = url.searchParams.get('nonce')!;
  const response = await app.request(
    base + '/callback?state=' + url.searchParams.get('state') + '&code=google-code',
    { headers: { Cookie: transactionCookie } },
  );
  return {
    response,
    pending: cookieFrom(response.headers, 'dove_google_link_pending'),
    loginPending: cookieFrom(response.headers, 'dove_google_pending'),
  };
}
async function authorize(token = session.token) {
  const result = await start(token);
  expect(result.status).toBe(200);
  return googleCallback(
    result.body.authorizationUrl,
    cookieFrom(result.headers, 'dove_google_transaction'),
  );
}
function complete(
  pending: string,
  token = session.token,
  body: unknown = { confirmed: true },
  from = origin,
) {
  return request(app, base + '/link/complete', {
    method: 'POST',
    token,
    headers: { Cookie: pending, Origin: from },
    body,
  });
}
beforeEach(async () => {
  Object.assign(config.google, {
    clientId: 'test.apps.googleusercontent.com',
    clientSecret: 'private-google-secret',
    redirectUri: origin + base + '/callback',
  });
  identity = { sub: 'google-account-subject', email: 'alice@example.com' };
  fetchMock = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify({ id_token: 'valid-token' }), { status: 200 }),
  );
  ({ app, db } = await createTestApp({
    googleAuthOptions: {
      fetchImpl: fetchMock,
      verifyIdToken: async (): Promise<JWTPayload> => ({
        ...identity,
        nonce,
        email_verified: true,
        name: 'Google Name',
      }),
    },
  }));
  session = await registerTestUser(app);
});
afterEach(() => {
  Object.assign(config.google, original);
});

describe('explicit signed-in Google account linking', () => {
  it('requires authentication on every linking endpoint', async () => {
    expect((await request(app, base + '/link/status')).status).toBe(401);
    expect((await request(app, base + '/link/pending')).status).toBe(401);
    for (const name of ['start', 'complete', 'cancel']) {
      expect(
        (await request(app, base + '/link/' + name, { method: 'POST', body: {} })).status,
      ).toBe(401);
    }
  });
  it('reports whether password-backed account can link, without leaking credential hashes', async () => {
    const result = await request(app, base + '/link/status', { token: session.token });
    expect(result.body).toEqual({ linked: false, canLink: true, passwordRequired: true });
    expect(result.headers.get('cache-control')).toBe('no-store');
  });
  it('requires current password, exact Origin and active bearer, not a stale cookie-only login', async () => {
    expect((await start(session.token, 'wrong')).status).toBe(401);
    expect(await db.select().from(oauthLinkRequests)).toHaveLength(0);
    expect(
      (
        await request(app, base + '/link/start', {
          method: 'POST',
          token: session.token,
          body: { password: 'Password123!' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app, base + '/link/start', {
          method: 'POST',
          token: session.token,
          headers: { Origin: 'https://evil.example' },
          body: { password: 'Password123!' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app, base + '/link/start', {
          method: 'POST',
          headers: {
            Origin: origin,
            Host: 'dove.example',
            Cookie: 'dove_access_token=' + session.token,
          },
          body: { password: 'Password123!' },
        })
      ).status,
    ).toBe(401);
  });
  it('prepares PKCE Google authorization only after password confirmation; no password in URL or stored ticket', async () => {
    const result = await start();
    expect(result.status).toBe(200);
    const url = new URL(result.body.authorizationUrl);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(config.google.redirectUri);
    expect(result.body.authorizationUrl).not.toContain('Password123');
    expect(result.body.authorizationUrl).not.toContain('private-google-secret');
    const [ticket] = await db.select().from(oauthLinkRequests);
    expect(ticket.userId).toBe(session.user.id);
    expect(ticket.sessionHash).toHaveLength(64);
    expect(ticket.accountVersion).toHaveLength(64);
    expect(JSON.stringify(ticket)).not.toContain(session.token);
    expect(JSON.stringify(ticket)).not.toContain('Password123!');
  });
  it('reviews the Google identity before linking; preserves the original account and both sign-in methods', async () => {
    const [before] = await db.select().from(users);
    const { response, pending, loginPending } = await authorize();
    expect(response.headers.get('location')).toBe('/settings?google_link=review');
    expect(pending).toBeTruthy();
    expect(loginPending).toBe('');
    expect(await db.select().from(oauthAccounts)).toHaveLength(0);
    const review = await request(app, base + '/link/pending', {
      token: session.token,
      headers: { Cookie: pending },
    });
    expect(review.body).toEqual({
      googleEmail: 'alice@example.com',
      accountEmail: 'alice@example.com',
    });
    expect((await complete(pending, session.token, {})).status).toBe(400);
    const linked = await complete(pending);
    expect(linked.body).toEqual({ linked: true });
    expect(linked.headers.get('set-cookie')).not.toContain('dove_access_token=');
    const [after] = await db.select().from(users);
    expect(after).toEqual(before);
    expect((await db.select().from(oauthAccounts))[0]).toMatchObject({
      userId: before.id,
      provider: 'google',
      providerAccountId: identity.sub,
    });
    expect((await request(app, base + '/link/status', { token: session.token })).body.linked).toBe(
      true,
    );
    const native = await request(app, '/api/v1/auth/login', {
      method: 'POST',
      body: { email: before.email, password: 'Password123!' },
    });
    expect(native.status).toBe(200);
    expect(native.body.user.id).toBe(before.id);
    const googleStart = await app.request(base + '/start');
    const google = await googleCallback(
      googleStart.headers.get('location')!,
      cookieFrom(googleStart.headers, 'dove_google_transaction'),
    );
    const signIn = await request(app, base + '/complete', {
      method: 'POST',
      body: {},
      headers: { Cookie: google.loginPending, Origin: origin },
    });
    expect(signIn.status).toBe(200);
    expect(signIn.body.user.id).toBe(before.id);
  });
  it('accepts a different Google email only after explicit review, without changing the Dove email', async () => {
    identity.email = 'another-owned-google@example.com';
    const { pending } = await authorize();
    const preview = await request(app, base + '/link/pending', {
      token: session.token,
      headers: { Cookie: pending },
    });
    expect(preview.body).toEqual({ googleEmail: identity.email, accountEmail: session.user.email });
    expect((await complete(pending)).status).toBe(200);
    expect((await db.select().from(users))[0].email).toBe('alice@example.com');
  });
  it('rejects cross-account and same-account different-session completion', async () => {
    const { pending } = await authorize();
    const other = await registerTestUser(app, { email: 'other@example.com' });
    expect((await complete(pending, other.token)).status).toBe(401);
    const newSession = await request(app, '/api/v1/auth/login', {
      method: 'POST',
      body: { email: session.user.email, password: 'Password123!' },
    });
    expect(newSession.body.accessToken).not.toBe(session.token);
    expect((await complete(pending, newSession.body.accessToken)).status).toBe(401);
    expect(await db.select().from(oauthAccounts)).toHaveLength(0);
  });
  it('requires the matching Origin at final confirmation, too', async () => {
    const { pending } = await authorize();
    expect(
      (await complete(pending, session.token, { confirmed: true }, 'https://evil.example')).status,
    ).toBe(403);
    expect(await db.select().from(oauthAccounts)).toHaveLength(0);
  });
  it('blocks any Google identity already linked to another user without merging or moving it', async () => {
    const other = await registerTestUser(app, { email: 'other@example.com' });
    await db.insert(oauthAccounts).values({
      id: 'other-google',
      userId: other.user.id,
      provider: 'google',
      providerAccountId: identity.sub,
      createdAt: new Date().toISOString(),
    });
    const { pending } = await authorize();
    const result = await complete(pending);
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe('GOOGLE_ACCOUNT_IN_USE');
    expect((await db.select().from(oauthAccounts))[0].userId).toBe(other.user.id);
    expect(await db.select().from(users)).toHaveLength(2);
  });
  it('blocks a Google email owned by a different existing native account', async () => {
    await registerTestUser(app, { email: 'other@example.com' });
    identity.email = 'other@example.com';
    const { pending } = await authorize();
    const result = await complete(pending);
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe('GOOGLE_EMAIL_IN_USE');
    expect(await db.select().from(oauthAccounts)).toHaveLength(0);
  });
  it('rejects copied-cookie replay after success using the server-side one-use record', async () => {
    const { pending } = await authorize();
    expect((await complete(pending)).status).toBe(200);
    expect((await complete(pending)).status).toBe(401);
    expect(await db.select().from(oauthAccounts)).toHaveLength(1);
    expect((await db.select().from(oauthLinkRequests))[0].usedAt).toBeTruthy();
  });
  it('allows only one concurrent completion of the same ticket', async () => {
    const { pending } = await authorize();
    const results = await Promise.all([complete(pending), complete(pending)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    expect(await db.select().from(oauthAccounts)).toHaveLength(1);
  });
  it('never assigns one Google subject to two users in competing completions', async () => {
    const other = await registerTestUser(app, { email: 'other@example.com' });
    identity.email = 'unclaimed-google@example.com';
    const first = await authorize();
    const second = await authorize(other.token);
    const results = await Promise.all([
      complete(first.pending),
      complete(second.pending, other.token),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db.select().from(oauthAccounts)).toHaveLength(1);
  });
  it('invalidates copied cookies on cancellation, not just the browser cookie', async () => {
    const { pending } = await authorize();
    const result = await request(app, base + '/link/cancel', {
      method: 'POST',
      token: session.token,
      headers: { Origin: origin },
      body: {},
    });
    expect(result.status).toBe(204);
    expect((await complete(pending)).status).toBe(401);
    expect(await db.select().from(oauthAccounts)).toHaveLength(0);
  });
  it('invalidates the old ticket when a new link attempt starts', async () => {
    const old = await authorize();
    const newer = await authorize();
    expect((await complete(old.pending)).status).toBe(401);
    expect((await complete(newer.pending)).status).toBe(200);
  });
  it('rejects an expired proof or one invalidated by a password/email change', async () => {
    const { pending } = await authorize();
    await db
      .update(oauthLinkRequests)
      .set({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    expect((await complete(pending)).status).toBe(401);
    const next = await authorize();
    await db
      .update(users)
      .set({ email: 'changed@example.com' })
      .where(eq(users.id, session.user.id));
    expect((await complete(next.pending)).status).toBe(401);
    expect(await db.select().from(oauthAccounts)).toHaveLength(0);
  });
  it('rejects swapped login/link cookie purposes and forged plaintext handoffs', async () => {
    const { pending } = await authorize();
    expect(
      (
        await request(app, base + '/complete', {
          method: 'POST',
          headers: { Cookie: pending, Origin: origin },
          body: { isAtLeast13: true, acceptedTerms: true },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await complete(
          'dove_google_link_pending=' +
            encodeURIComponent(JSON.stringify({ identity, requestId: 'fake' })),
        )
      ).status,
    ).toBe(401);
  });
  it('returns link cancellation/state errors to Settings rather than attempting login', async () => {
    const started = await start();
    const url = new URL(started.body.authorizationUrl);
    const headers = { Cookie: cookieFrom(started.headers, 'dove_google_transaction') };
    const cancel = await app.request(
      base + '/callback?error=access_denied&state=' + url.searchParams.get('state'),
      { headers },
    );
    expect(cancel.headers.get('location')).toBe('/settings?google_link_error=cancelled');
    const wrongState = await app.request(base + '/callback?code=code&state=wrong', { headers });
    expect(wrongState.headers.get('location')).toBe('/settings?google_link_error=expired');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('does not offer password-free linking for other-provider-only accounts', async () => {
    await db.update(users).set({ passwordHash: null }).where(eq(users.id, session.user.id));
    const status = await request(app, base + '/link/status', { token: session.token });
    expect(status.body).toMatchObject({ linked: false, canLink: false });
    expect((await start()).status).toBe(403);
  });
  it('prevents linking a second Google account to an already linked Dove user', async () => {
    const first = await authorize();
    expect((await complete(first.pending)).status).toBe(200);
    expect((await start()).status).toBe(409);
  });
  it('rate-limits password confirmation by user, even if IP changes', async () => {
    for (let i = 0; i < 5; i++) {
      expect(
        (
          await request(app, base + '/link/start', {
            method: 'POST',
            token: session.token,
            headers: { Origin: origin, 'X-Real-IP': '192.0.2.' + i },
            body: { password: 'wrong' },
          })
        ).status,
      ).toBe(401);
    }
    expect((await start()).status).toBe(429);
  });
});
