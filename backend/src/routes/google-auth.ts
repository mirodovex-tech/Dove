import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { OpenAPIHono } from '@hono/zod-openapi';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type JWTPayload } from 'jose';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { oauthAccounts, users } from '../db/schema.js';
import { decryptAtRest, encryptAtRest } from '../lib/crypto.js';
import { AppError, badRequest, conflict, forbidden, unauthorized } from '../lib/errors.js';
import { ACCESS_TOKEN_COOKIE } from '../middleware/auth.js';
import { createSession } from '../services/sessions.js';
import type { AppBindings } from '../types.js';

const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const TX = 'dove_google_transaction';
const PENDING = 'dove_google_pending';
const path = '/api/v1/auth/google';
const cookie = { httpOnly: true, secure: config.isProduction, sameSite: 'Lax' as const, path, maxAge: 600 };
type Identity = { sub: string; email: string; name: string | null };
export type GoogleAuthOptions = {
  fetchImpl?: typeof fetch;
  verifyIdToken?: (token: string, audience: string) => Promise<JWTPayload>;
};

// AEAD-encrypted, purpose-bound, expiring cookies. Plaintext is NEVER accepted.
function readCookie<T>(value: string | undefined, purpose: string): T | null {
  if (!value?.startsWith('enc:v1:')) return null;
  try {
    const data = JSON.parse(decryptAtRest(value));
    return data.purpose === purpose && typeof data.expires === 'number' && data.expires > Date.now()
      ? data.value as T : null;
  } catch { return null; }
}
function pack(value: unknown, purpose: string) {
  return encryptAtRest(JSON.stringify({ value, purpose, expires: Date.now() + 600_000 }));
}
export async function verifyGoogleIdToken(token: string, audience: string, keys: JWTVerifyGetKey = jwks) {
  const { payload } = await jwtVerify(token, keys, {
    algorithms: ['RS256'], audience, maxTokenAge: '1h', issuer: ['https://accounts.google.com', 'accounts.google.com'],
    requiredClaims: ['sub', 'iat', 'exp', 'nonce', 'email', 'email_verified'],
  });
  if (payload.azp !== undefined && payload.azp !== audience) throw new Error('Unexpected Google authorized party');
  return payload;
}
export function googleEnabled() {
  return Boolean(config.google.clientId && config.google.clientSecret && config.google.redirectUri);
}
export function createGoogleAuthRoutes(db: AppDatabase, options: GoogleAuthOptions = {}) {
  const app = new OpenAPIHono<AppBindings>();
  const fetchImpl = options.fetchImpl ?? fetch;
  const verify = options.verifyIdToken ?? verifyGoogleIdToken;
  async function linked(sub: string) {
    const [account] = await db.select({ user: users }).from(oauthAccounts)
      .innerJoin(users, eq(oauthAccounts.userId, users.id))
      .where(and(eq(oauthAccounts.provider, 'google'), eq(oauthAccounts.providerAccountId, sub))).limit(1);
    return account?.user;
  }
  const attempts = new Map<string, { count: number; until: number }>();
  app.use('*', async (c, next) => {
    const key = c.req.header('cf-connecting-ip') || c.req.header('x-real-ip') || c.req.header('x-forwarded-for')?.split(',')[0] || 'local';
    const now = Date.now();
    for (const [id, bucket] of attempts) if (bucket.until <= now) attempts.delete(id);
    const bucket = attempts.get(key) ?? { count: 0, until: now + 60_000 };
    if (++bucket.count > 30 || attempts.size > 10_000) throw new AppError(429, 'RATE_LIMITED', 'Too many sign-in attempts. Please wait a minute.', undefined, { 'Retry-After': '60' });
    attempts.set(key, bucket);
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'no-referrer');
    if (!googleEnabled()) return c.json({ error: { code: 'GOOGLE_UNAVAILABLE', message: 'Google sign-in is temporarily unavailable. Please use email or try again later.' } }, 503);
    await next();
  });
  app.get('/start', (c) => {
    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    setCookie(c, TX, pack({ state, nonce, verifier }, 'transaction'), cookie);
    deleteCookie(c, PENDING, { path });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({ client_id: config.google.clientId!, redirect_uri: config.google.redirectUri!,
      response_type: 'code', scope: 'openid email profile', state, nonce, prompt: 'select_account',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' }).toString();
    return c.redirect(url.toString());
  });
  app.get('/callback', async (c) => {
    const tx = readCookie<{ state: string; nonce: string; verifier: string }>(getCookie(c, TX), 'transaction');
    deleteCookie(c, TX, { path });
    deleteCookie(c, PENDING, { path });
    const fail = (reason: string) => c.redirect('/login?google_error=' + reason);
    if (!tx || !c.req.query('state') || c.req.query('state') !== tx.state) return fail('expired');
    if (c.req.query('error')) return fail('cancelled');
    const code = c.req.query('code');
    if (!code || code.length > 4096) return fail('failed');
    try {
      const response = await fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: config.google.clientId!, client_secret: config.google.clientSecret!,
          redirect_uri: config.google.redirectUri!, grant_type: 'authorization_code', code_verifier: tx.verifier }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) return fail('failed');
      const tokens = await response.json() as { id_token?: string };
      if (typeof tokens.id_token !== 'string') return fail('failed');
      const claims = await verify(tokens.id_token, config.google.clientId!);
      if (claims.nonce !== tx.nonce || claims.email_verified !== true || typeof claims.sub !== 'string' || !claims.sub ||
          typeof claims.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email) || claims.email.length > 254) return fail('failed');
      const identity: Identity = { sub: claims.sub, email: claims.email.toLowerCase(), name: typeof claims.name === 'string' ? claims.name.slice(0, 100) : null };
      setCookie(c, PENDING, pack(identity, 'identity'), cookie);
      return c.redirect('/auth/google/complete');
    } catch {
      // Never log Google's tokens, code, secret, or returned personal information.
      return fail('failed');
    }
  });
  app.get('/pending', async (c) => {
    const identity = readCookie<Identity>(getCookie(c, PENDING), 'identity');
    if (!identity) throw unauthorized('Google sign-in expired. Please start again.');
    return c.json({ requiresSignup: !(await linked(identity.sub)) });
  });
  app.post('/complete', async (c) => {
    // Mandatory same-origin check even before a Dove access cookie exists.
    if (c.req.header('origin') !== new URL(config.google.redirectUri!).origin) throw forbidden('Cross-origin sign-in rejected.');
    const identity = readCookie<Identity>(getCookie(c, PENDING), 'identity');
    if (!identity) throw unauthorized('Google sign-in expired. Please start again.');
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw badRequest('Invalid sign-in request.');
    let user = await linked(identity.sub);
    if (!user) {
      if (body.isAtLeast13 !== true) throw forbidden('You must be at least 13 to use Dove.', 'COPPA_AGE_RESTRICTED');
      if (body.acceptedTerms !== true) throw badRequest('Please accept the Terms of Service and Privacy Policy.', 'TERMS_NOT_ACCEPTED');
      // Do not automatically link by email: possession of a Google account must not
      // silently take over a pre-existing password/other-provider account.
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, identity.email)).limit(1);
      if (existing) throw conflict('An account with this email already exists. Sign in with your original method. Google linking is not available yet.', 'EMAIL_TAKEN');
      const now = new Date().toISOString();
      user = await db.transaction(async (tx) => {
        const [created] = await tx.insert(users).values({ id: randomUUID(), email: identity.email, name: identity.name || 'Dove user',
          passwordHash: null, ageVerifiedAt: now, acceptedTermsAt: now, termsVersion: '2026-12',
          createdAt: now, updatedAt: now }).returning();
        await tx.insert(oauthAccounts).values({ id: randomUUID(), userId: created.id, provider: 'google', providerAccountId: identity.sub, createdAt: now });
        return created;
      });
    }
    const tokens = await createSession(db, user.id, c.req.header('user-agent'));
    setCookie(c, ACCESS_TOKEN_COOKIE, tokens.accessToken, { httpOnly: true, secure: config.isProduction, sameSite: 'Lax', path: '/', maxAge: 86_400 });
    deleteCookie(c, PENDING, { path });
    // Explicit allowlist: never return password hashes or internal billing/profile fields.
    return c.json({ user: { id: user.id, email: user.email, name: user.name, timezone: user.timezone,
      weekStartsOn: user.weekStartsOn, subscriptionTier: user.subscriptionTier, primaryMode: user.primaryMode, avatarId: user.avatarId }, ...tokens });
  });
  return app;
}
