import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { config } from '../src/config.js';
import { decryptAtRest, encryptAtRest } from '../src/lib/crypto.js';
import { oauthAccounts, users } from '../src/db/schema.js';
import { verifyGoogleIdToken } from '../src/routes/google-auth.js';
import { createTestApp, registerTestUser, request, type TestApp } from './helpers.js';

const base = '/api/v1/auth/google';
const origin = 'https://dove.example';
const original = { ...config.google };
let app: TestApp;
let db: Awaited<ReturnType<typeof createTestApp>>['db'];
let nonce = '';
let claims: Record<string, unknown>;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let verifierMock: ReturnType<
  typeof vi.fn<(token: string, audience: string) => Promise<JWTPayload>>
>;
function cookieFrom(res: Response, name: string) {
  return (
    res.headers
      .getSetCookie()
      .find((s) => s.startsWith(name + '=') && !s.startsWith(name + '=;'))
      ?.split(';')[0] ?? ''
  );
}
async function begin() {
  const response = await app.request(base + '/start');
  const url = new URL(response.headers.get('location')!);
  nonce = url.searchParams.get('nonce')!;
  return { response, url, cookie: cookieFrom(response, 'dove_google_transaction') };
}
async function callback() {
  const start = await begin();
  const response = await app.request(
    base + '/callback?code=sample-code&state=' + start.url.searchParams.get('state'),
    { headers: { Cookie: start.cookie } },
  );
  return { ...start, response, pending: cookieFrom(response, 'dove_google_pending') };
}
function complete(
  cookie: string,
  body: unknown = { isAtLeast13: true, acceptedTerms: true },
  from = origin,
) {
  return request(app, base + '/complete', {
    method: 'POST',
    body,
    headers: { Cookie: cookie, Origin: from },
  });
}
beforeEach(async () => {
  Object.assign(config.google, {
    clientId: 'test.apps.googleusercontent.com',
    clientSecret: 'server-only-secret',
    redirectUri: origin + base + '/callback',
  });
  claims = {
    sub: 'google-subject-1',
    email: 'Google.User@example.com',
    email_verified: true,
    name: 'Google User',
  };
  fetchMock = vi.fn<typeof fetch>(
    async () =>
      new Response(JSON.stringify({ id_token: 'signed-id-token', access_token: 'not-retained' }), {
        status: 200,
      }),
  );
  verifierMock = vi.fn<(token: string, audience: string) => Promise<JWTPayload>>(async () => ({
    ...claims,
    nonce,
  }));
  ({ app, db } = await createTestApp({
    googleAuthOptions: { fetchImpl: fetchMock, verifyIdToken: verifierMock },
  }));
});
afterEach(() => {
  Object.assign(config.google, original);
});

describe('Google auth-code flow', () => {
  it('redirects only to Google with state, nonce, S256 PKCE, exact callback and minimal scopes', async () => {
    const { response, url, cookie } = await begin();
    expect(response.status).toBe(302);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('redirect_uri')).toBe(config.google.redirectUri);
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('state')!.length).toBeGreaterThanOrEqual(43);
    expect(url.searchParams.get('nonce')!.length).toBeGreaterThanOrEqual(43);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.has('client_secret')).toBe(false);
    expect(response.headers.getSetCookie().join(';')).toContain('HttpOnly');
    expect(response.headers.getSetCookie().join(';')).toContain('SameSite=Lax');
    const tx = JSON.parse(decryptAtRest(decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1))));
    expect(tx.purpose).toBe('transaction');
    expect(url.searchParams.get('code_challenge')).toBe(
      createHash('sha256').update(tx.value.verifier).digest('base64url'),
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
  it('rejects missing/mismatched state before exchanging any code', async () => {
    const start = await begin();
    const res = await app.request(base + '/callback?code=code&state=wrong', {
      headers: { Cookie: start.cookie },
    });
    expect(res.headers.get('location')).toBe('/login?google_error=expired');
    expect(fetchMock).not.toHaveBeenCalled();
    const missing = await app.request(base + '/callback?code=code');
    expect(missing.headers.get('location')).toContain('expired');
  });
  it('handles consent cancellation without token exchange', async () => {
    const start = await begin();
    const res = await app.request(
      base + '/callback?error=access_denied&state=' + start.url.searchParams.get('state'),
      { headers: { Cookie: start.cookie } },
    );
    expect(res.headers.get('location')).toBe('/login?google_error=cancelled');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('exchanges code server-side and keeps all tokens out of redirects', async () => {
    const result = await callback();
    expect(result.response.headers.get('location')).toBe('/auth/google/complete');
    expect(result.pending).toBeTruthy();
    const sent = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(sent[0]).toBe('https://oauth2.googleapis.com/token');
    const fields = sent[1].body as URLSearchParams;
    expect(fields.get('client_secret')).toBe('server-only-secret');
    expect(fields.get('code_verifier')).toBeTruthy();
    expect(result.pending).not.toContain('Google.User');
    expect(verifierMock).toHaveBeenCalledWith('signed-id-token', config.google.clientId);
  });
  it.each(['email', 'email_verified', 'nonce'])('rejects invalid %s claims', async (field) => {
    if (field === 'email') claims.email = 'invalid';
    if (field === 'email_verified') claims.email_verified = false;
    if (field === 'nonce')
      verifierMock.mockImplementation(async () => ({ ...claims, nonce: 'wrong' }));
    const result = await callback();
    expect(result.response.headers.get('location')).toBe('/login?google_error=failed');
    expect(result.pending).toBe('');
  });
  it('fails closed on token endpoint and signature-verifier errors', async () => {
    fetchMock.mockResolvedValueOnce(new Response('provider unavailable', { status: 500 }));
    expect((await callback()).response.headers.get('location')).toContain('failed');
    verifierMock.mockRejectedValueOnce(new Error('invalid signature'));
    expect((await callback()).response.headers.get('location')).toContain('failed');
    expect(await db.select().from(users)).toHaveLength(0);
  });
  it('requires age and terms before creating a new account', async () => {
    const { pending } = await callback();
    const status = await request(app, base + '/pending', { headers: { Cookie: pending } });
    expect(status.body).toEqual({ requiresSignup: true });
    expect((await complete(pending, {})).status).toBe(403);
    expect((await complete(pending, { isAtLeast13: true, acceptedTerms: false })).status).toBe(400);
    expect(await db.select().from(users)).toHaveLength(0);
  });
  it('creates a native session, stores Google subject and accepts the token on /me', async () => {
    const { pending } = await callback();
    const result = await complete(pending);
    expect(result.status).toBe(200);
    expect(result.body.user.email).toBe('google.user@example.com');
    expect(result.body.user.passwordHash).toBeUndefined();
    expect(result.headers.get('set-cookie')).toContain('dove_access_token=');
    const me = await request(app, '/api/v1/auth/me', { token: result.body.accessToken });
    expect(me.status).toBe(200);
    const [user] = await db.select().from(users);
    expect(user.passwordHash).toBeNull();
    expect(user.ageVerifiedAt).toBeTruthy();
    expect(user.acceptedTermsAt).toBeTruthy();
    expect((await db.select().from(oauthAccounts))[0].providerAccountId).toBe('google-subject-1');
    expect((await request(app, base + '/pending')).status).toBe(401);
    const next = await callback();
    expect(
      (await request(app, base + '/pending', { headers: { Cookie: next.pending } })).body
        .requiresSignup,
    ).toBe(false);
    expect((await complete(next.pending, {})).body.user.id).toBe(user.id);
    expect(await db.select().from(users)).toHaveLength(1);
  });
  it('never automatically links an existing password account by email', async () => {
    await registerTestUser(app, { email: 'google.user@example.com' });
    const { pending } = await callback();
    const res = await complete(pending);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(await db.select().from(oauthAccounts)).toHaveLength(0);
  });
  it('requires matching Origin and rejects missing/forged/expired handoffs', async () => {
    const { pending } = await callback();
    expect((await complete(pending, {}, 'https://evil.example')).status).toBe(403);
    expect((await complete(pending, {}, '')).status).toBe(403);
    expect((await complete('')).status).toBe(401);
    expect(
      (
        await complete(
          'dove_google_pending=' +
            encodeURIComponent(JSON.stringify({ sub: 'fake', email: 'fake@example.com' })),
        )
      ).status,
    ).toBe(401);
    const expired = encryptAtRest(
      JSON.stringify({ purpose: 'identity', expires: Date.now() - 1, value: claims }),
    );
    expect((await complete('dove_google_pending=' + encodeURIComponent(expired))).status).toBe(401);
  });
  it('does not expose the secret in public configuration and fails safely when unconfigured', async () => {
    const res = await request(app, '/api/v1/auth/config');
    expect(res.body.googleEnabled).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('server-only-secret');
    config.google.clientSecret = undefined;
    expect((await app.request(base + '/start')).status).toBe(503);
  });
  it('rate-limits repeated authentication requests', async () => {
    for (let i = 0; i < 30; i++) expect((await app.request(base + '/start')).status).toBe(302);
    expect((await app.request(base + '/start')).status).toBe(429);
  });
});

describe('real Google ID-token cryptographic verification', () => {
  it('validates signature, algorithm, issuer, audience, expiry and required nonce', async () => {
    const { privateKey, publicKey } = await generateKeyPair('RS256');
    const jwk = await exportJWK(publicKey);
    const keys = createLocalJWKSet({ keys: [{ ...jwk, kid: 'test' }] });
    async function signed(extra: Record<string, unknown> = {}) {
      return new SignJWT({
        sub: 'subject',
        nonce: 'nonce',
        email: 'a@example.com',
        email_verified: true,
        iss: 'https://accounts.google.com',
        aud: 'client',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 300,
        ...extra,
      })
        .setProtectedHeader({ alg: 'RS256', kid: 'test' })
        .sign(privateKey);
    }
    const valid = await signed();
    expect((await verifyGoogleIdToken(valid, 'client', keys)).sub).toBe('subject');
    await expect(verifyGoogleIdToken(valid, 'wrong-client', keys)).rejects.toThrow();
    await expect(
      verifyGoogleIdToken(await signed({ iss: 'https://evil.example' }), 'client', keys),
    ).rejects.toThrow();
    await expect(verifyGoogleIdToken(await signed({ exp: 1 }), 'client', keys)).rejects.toThrow();
    await expect(
      verifyGoogleIdToken(await signed({ nonce: undefined }), 'client', keys),
    ).rejects.toThrow();
    await expect(
      verifyGoogleIdToken(await signed({ azp: 'wrong-client' }), 'client', keys),
    ).rejects.toThrow();
    await expect(
      verifyGoogleIdToken(
        await signed({ iat: Math.floor(Date.now() / 1000) + 3600 }),
        'client',
        keys,
      ),
    ).rejects.toThrow();
    const pieces = valid.split('.');
    pieces[1] = Buffer.from(JSON.stringify({ sub: 'attacker' })).toString('base64url');
    await expect(verifyGoogleIdToken(pieces.join('.'), 'client', keys)).rejects.toThrow();
    const hmac = await new SignJWT({ sub: 'fake' })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new Uint8Array(32));
    await expect(verifyGoogleIdToken(hmac, 'client', keys)).rejects.toThrow();
  });
});
