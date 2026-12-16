import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, isNull, lt } from 'drizzle-orm';
import type { Context } from 'hono';
import { OpenAPIHono } from '@hono/zod-openapi';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type JWTPayload } from 'jose';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { oauthAccounts, oauthLinkRequests, users } from '../db/schema.js';
import { decryptAtRest, encryptAtRest } from '../lib/crypto.js';
import { AppError, badRequest, conflict, forbidden, unauthorized } from '../lib/errors.js';
import { ACCESS_TOKEN_COOKIE, createRequireAuth } from '../middleware/auth.js';
import { verifyPassword } from '../lib/password.js';
import { sendAccountSecurityEmail } from '../integrations/email/resend.js';
import { createSession } from '../services/sessions.js';
import type { AppBindings } from '../types.js';

const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const TX = 'dove_google_transaction';
const PENDING = 'dove_google_pending';
const LINK_PENDING = 'dove_google_link_pending';
const path = '/api/v1/auth/google';
const cookie = {
  httpOnly: true,
  secure: config.isProduction,
  sameSite: 'Lax' as const,
  path,
  maxAge: 600,
};
type Transaction = { state: string; nonce: string; verifier: string; linkRequestId?: string };
type LinkIdentity = { identity: Identity; requestId: string };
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
      ? (data.value as T)
      : null;
  } catch {
    return null;
  }
}
function pack(value: unknown, purpose: string) {
  return encryptAtRest(JSON.stringify({ value, purpose, expires: Date.now() + 600_000 }));
}
export async function verifyGoogleIdToken(
  token: string,
  audience: string,
  keys: JWTVerifyGetKey = jwks,
) {
  const { payload } = await jwtVerify(token, keys, {
    algorithms: ['RS256'],
    audience,
    maxTokenAge: '1h',
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    requiredClaims: ['sub', 'iat', 'exp', 'nonce', 'email', 'email_verified'],
  });
  if (payload.azp !== undefined && payload.azp !== audience)
    throw new Error('Unexpected Google authorized party');
  return payload;
}
export function googleEnabled() {
  return Boolean(config.google.clientId && config.google.clientSecret && config.google.redirectUri);
}
export function createGoogleAuthRoutes(db: AppDatabase, options: GoogleAuthOptions = {}) {
  const app = new OpenAPIHono<AppBindings>();
  const requireAuth = createRequireAuth(db);
  const fetchImpl = options.fetchImpl ?? fetch;
  const verify = options.verifyIdToken ?? verifyGoogleIdToken;
  async function linked(sub: string) {
    const [account] = await db
      .select({ user: users })
      .from(oauthAccounts)
      .innerJoin(users, eq(oauthAccounts.userId, users.id))
      .where(and(eq(oauthAccounts.provider, 'google'), eq(oauthAccounts.providerAccountId, sub)))
      .limit(1);
    return account?.user;
  }
  const attempts = new Map<string, { count: number; until: number }>();
  const passwordAttempts = new Map<string, { count: number; until: number }>();
  app.use('*', async (c, next) => {
    const key =
      c.req.header('cf-connecting-ip') ||
      c.req.header('x-real-ip') ||
      c.req.header('x-forwarded-for')?.split(',')[0] ||
      'local';
    const now = Date.now();
    for (const [id, bucket] of attempts) if (bucket.until <= now) attempts.delete(id);
    const bucket = attempts.get(key) ?? { count: 0, until: now + 60_000 };
    if (++bucket.count > 30 || attempts.size > 10_000)
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many sign-in attempts. Please wait a minute.',
        undefined,
        { 'Retry-After': '60' },
      );
    attempts.set(key, bucket);
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'no-referrer');
    if (!googleEnabled())
      return c.json(
        {
          error: {
            code: 'GOOGLE_UNAVAILABLE',
            message:
              'Google sign-in is temporarily unavailable. Please use email or try again later.',
          },
        },
        503,
      );
    await next();
  });
  function startAuthorization(c: Context<AppBindings>, linkRequestId?: string) {
    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    setCookie(
      c,
      TX,
      pack({ state, nonce, verifier, ...(linkRequestId ? { linkRequestId } : {}) }, 'transaction'),
      cookie,
    );
    deleteCookie(c, PENDING, { path });
    deleteCookie(c, LINK_PENDING, { path });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: config.google.clientId!,
      redirect_uri: config.google.redirectUri!,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      prompt: 'select_account',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    return url.toString();
  }
  app.get('/start', (c) => c.redirect(startAuthorization(c)));

  app.get('/callback', async (c) => {
    const tx = readCookie<Transaction>(getCookie(c, TX), 'transaction');
    deleteCookie(c, TX, { path });
    deleteCookie(c, PENDING, { path });
    deleteCookie(c, LINK_PENDING, { path });
    const fail = (reason: string) =>
      c.redirect(
        tx?.linkRequestId
          ? '/settings?google_link_error=' + reason
          : '/login?google_error=' + reason,
      );
    if (!tx || !c.req.query('state') || c.req.query('state') !== tx.state) return fail('expired');
    if (c.req.query('error')) return fail('cancelled');
    const code = c.req.query('code');
    if (!code || code.length > 4096) return fail('failed');
    try {
      const response = await fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: config.google.clientId!,
          client_secret: config.google.clientSecret!,
          redirect_uri: config.google.redirectUri!,
          grant_type: 'authorization_code',
          code_verifier: tx.verifier,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) return fail('failed');
      const tokens = (await response.json()) as { id_token?: string };
      if (typeof tokens.id_token !== 'string') return fail('failed');
      const claims = await verify(tokens.id_token, config.google.clientId!);
      if (
        claims.nonce !== tx.nonce ||
        claims.email_verified !== true ||
        typeof claims.sub !== 'string' ||
        !claims.sub ||
        typeof claims.email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email) ||
        claims.email.length > 254
      )
        return fail('failed');
      const identity: Identity = {
        sub: claims.sub,
        email: claims.email.toLowerCase(),
        name: typeof claims.name === 'string' ? claims.name.slice(0, 100) : null,
      };
      if (tx.linkRequestId) {
        const [ticket] = await db
          .select()
          .from(oauthLinkRequests)
          .where(eq(oauthLinkRequests.id, tx.linkRequestId))
          .limit(1);
        if (!ticket || ticket.usedAt || ticket.expiresAt <= new Date().toISOString())
          return fail('expired');
        const [owner] = await db.select().from(users).where(eq(users.id, ticket.userId)).limit(1);
        if (!owner || accountVersion(owner) !== ticket.accountVersion) return fail('expired');
        setCookie(
          c,
          LINK_PENDING,
          pack({ identity, requestId: ticket.id }, 'link-identity'),
          cookie,
        );
        return c.redirect('/settings?google_link=review');
      }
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
    if (c.req.header('origin') !== new URL(config.google.redirectUri!).origin)
      throw forbidden('Cross-origin sign-in rejected.');
    const identity = readCookie<Identity>(getCookie(c, PENDING), 'identity');
    if (!identity) throw unauthorized('Google sign-in expired. Please start again.');
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw badRequest('Invalid sign-in request.');
    let user = await linked(identity.sub);
    if (!user) {
      if (body.isAtLeast13 !== true)
        throw forbidden('You must be at least 13 to use Dove.', 'COPPA_AGE_RESTRICTED');
      if (body.acceptedTerms !== true)
        throw badRequest(
          'Please accept the Terms of Service and Privacy Policy.',
          'TERMS_NOT_ACCEPTED',
        );
      // Do not automatically link by email: possession of a Google account must not
      // silently take over a pre-existing password/other-provider account.
      const [existing] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, identity.email))
        .limit(1);
      if (existing)
        throw conflict(
          'An account with this email already exists. Sign in with your original method. Then open Settings to link Google securely.',
          'EMAIL_TAKEN',
        );
      const now = new Date().toISOString();
      user = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(users)
          .values({
            id: randomUUID(),
            email: identity.email,
            name: identity.name || 'Dove user',
            passwordHash: null,
            ageVerifiedAt: now,
            acceptedTermsAt: now,
            termsVersion: '2026-12',
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await tx.insert(oauthAccounts).values({
          id: randomUUID(),
          userId: created.id,
          provider: 'google',
          providerAccountId: identity.sub,
          createdAt: now,
        });
        return created;
      });
    }
    const tokens = await createSession(db, user.id, c.req.header('user-agent'));
    setCookie(c, ACCESS_TOKEN_COOKIE, tokens.accessToken, {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: 'Lax',
      path: '/',
      maxAge: 86_400,
    });
    deleteCookie(c, PENDING, { path });
    // Explicit allowlist: never return password hashes or internal billing/profile fields.
    return c.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        timezone: user.timezone,
        weekStartsOn: user.weekStartsOn,
        subscriptionTier: user.subscriptionTier,
        primaryMode: user.primaryMode,
        avatarId: user.avatarId,
      },
      ...tokens,
    });
  });
  function sameOrigin(c: Context<AppBindings>) {
    if (c.req.header('origin') !== new URL(config.google.redirectUri!).origin)
      throw forbidden('Cross-origin account linking rejected.');
  }
  function sessionHash(c: Context<AppBindings>) {
    const bearer = c.req.header('authorization');
    if (!bearer?.startsWith('Bearer ') || bearer.length < 8)
      throw unauthorized('Please sign in again before linking Google.');
    return createHash('sha256').update(bearer).digest('hex');
  }
  function accountVersion(user: typeof users.$inferSelect) {
    return createHash('sha256')
      .update(JSON.stringify([user.id, user.email, user.passwordHash, user.tokenValidAfter]))
      .digest('hex');
  }
  async function pendingLink(c: Context<AppBindings>) {
    const pending = readCookie<LinkIdentity>(getCookie(c, LINK_PENDING), 'link-identity');
    if (!pending)
      throw unauthorized('Google linking expired. Start again in Settings.', 'GOOGLE_LINK_EXPIRED');
    const [ticket] = await db
      .select()
      .from(oauthLinkRequests)
      .where(eq(oauthLinkRequests.id, pending.requestId))
      .limit(1);
    const [owner] = await db
      .select()
      .from(users)
      .where(eq(users.id, c.get('user').id))
      .limit(1);
    if (
      !ticket ||
      !owner ||
      ticket.userId !== owner.id ||
      ticket.usedAt ||
      ticket.expiresAt <= new Date().toISOString() ||
      ticket.sessionHash !== sessionHash(c) ||
      ticket.accountVersion !== accountVersion(owner)
    ) {
      throw unauthorized(
        'Google linking expired or the signed-in account changed. Start again in Settings.',
        'GOOGLE_LINK_EXPIRED',
      );
    }
    return { pending, ticket, owner };
  }
  app.use('/link/*', requireAuth);
  app.get('/link/status', async (c) => {
    const userId = c.get('user').id;
    const [account] = await db
      .select({ id: oauthAccounts.id })
      .from(oauthAccounts)
      .where(and(eq(oauthAccounts.userId, userId), eq(oauthAccounts.provider, 'google')))
      .limit(1);
    const [owner] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return c.json({
      linked: Boolean(account),
      canLink: !account && Boolean(owner?.passwordHash),
      passwordRequired: Boolean(owner?.passwordHash),
    });
  });
  app.post('/link/start', async (c) => {
    sameOrigin(c);
    const digest = sessionHash(c);
    const accountId = c.get('user').id;
    const nowMs = Date.now();
    for (const [id, bucket] of passwordAttempts)
      if (bucket.until <= nowMs) passwordAttempts.delete(id);
    const bucket = passwordAttempts.get(accountId) ?? { count: 0, until: nowMs + 60_000 };
    if (++bucket.count > 5 || passwordAttempts.size > 10_000)
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many password confirmation attempts. Please wait a minute.',
        undefined,
        { 'Retry-After': '60' },
      );
    passwordAttempts.set(accountId, bucket);
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body.password !== 'string' || body.password.length > 1024)
      throw badRequest('Enter your current Dove password.');
    const [owner] = await db
      .select()
      .from(users)
      .where(eq(users.id, c.get('user').id))
      .limit(1);
    if (!owner?.passwordHash)
      throw forbidden(
        'Linking currently requires a Dove password. Accounts already using Google do not need to link again.',
        'PASSWORD_REQUIRED',
      );
    if (!(await verifyPassword(body.password, owner.passwordHash)))
      throw unauthorized('Your current Dove password is incorrect.', 'INVALID_PASSWORD');
    const [existing] = await db
      .select({ id: oauthAccounts.id })
      .from(oauthAccounts)
      .where(and(eq(oauthAccounts.userId, owner.id), eq(oauthAccounts.provider, 'google')))
      .limit(1);
    if (existing)
      throw conflict('Google is already linked to this Dove account.', 'GOOGLE_ALREADY_LINKED');
    const now = new Date().toISOString();
    const id = randomUUID();
    await db.transaction(async (tx) => {
      // Only the newest request from this account remains usable, even in another tab.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, owner.id)).for('update');
      await tx
        .delete(oauthLinkRequests)
        .where(and(eq(oauthLinkRequests.userId, owner.id), lt(oauthLinkRequests.expiresAt, now)));
      await tx
        .update(oauthLinkRequests)
        .set({ usedAt: now })
        .where(and(eq(oauthLinkRequests.userId, owner.id), isNull(oauthLinkRequests.usedAt)));
      await tx.insert(oauthLinkRequests).values({
        id,
        userId: owner.id,
        sessionHash: digest,
        accountVersion: accountVersion(owner),
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        usedAt: null,
        createdAt: now,
      });
    });
    return c.json({ authorizationUrl: startAuthorization(c, id) });
  });
  app.get('/link/pending', async (c) => {
    const { pending, owner } = await pendingLink(c);
    return c.json({ googleEmail: pending.identity.email, accountEmail: owner.email });
  });
  app.post('/link/cancel', async (c) => {
    sameOrigin(c);
    const digest = sessionHash(c);
    await db
      .update(oauthLinkRequests)
      .set({ usedAt: new Date().toISOString() })
      .where(
        and(
          eq(oauthLinkRequests.userId, c.get('user').id),
          eq(oauthLinkRequests.sessionHash, digest),
          isNull(oauthLinkRequests.usedAt),
        ),
      );
    deleteCookie(c, LINK_PENDING, { path });
    deleteCookie(c, TX, { path });
    return c.body(null, 204);
  });
  app.post('/link/complete', async (c) => {
    sameOrigin(c);
    const body = await c.req.json().catch(() => null);
    if (body?.confirmed !== true)
      throw badRequest('Confirm the Google account before linking.', 'LINK_CONFIRMATION_REQUIRED');
    const { pending, owner } = await pendingLink(c);
    const digest = sessionHash(c);
    await db.transaction(async (tx) => {
      const [current] = await tx.select().from(users).where(eq(users.id, owner.id)).for('update');
      const [ticket] = await tx
        .select()
        .from(oauthLinkRequests)
        .where(eq(oauthLinkRequests.id, pending.requestId))
        .for('update');
      const now = new Date().toISOString();
      if (
        !current ||
        !ticket ||
        ticket.userId !== current.id ||
        ticket.usedAt ||
        ticket.expiresAt <= now ||
        ticket.sessionHash !== digest ||
        ticket.accountVersion !== accountVersion(current)
      )
        throw unauthorized('Google linking expired. Please start again.', 'GOOGLE_LINK_EXPIRED');
      const [googleOwner] = await tx
        .select()
        .from(oauthAccounts)
        .where(
          and(
            eq(oauthAccounts.provider, 'google'),
            eq(oauthAccounts.providerAccountId, pending.identity.sub),
          ),
        )
        .limit(1);
      if (googleOwner && googleOwner.userId !== current.id)
        throw conflict(
          'This Google account is already linked to another Dove account. No accounts were merged.',
          'GOOGLE_ACCOUNT_IN_USE',
        );
      const [ownGoogle] = await tx
        .select()
        .from(oauthAccounts)
        .where(and(eq(oauthAccounts.provider, 'google'), eq(oauthAccounts.userId, current.id)))
        .limit(1);
      if (ownGoogle && ownGoogle.providerAccountId !== pending.identity.sub)
        throw conflict(
          'This Dove account already has a Google account linked.',
          'GOOGLE_ALREADY_LINKED',
        );
      const [emailOwner] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, pending.identity.email))
        .limit(1);
      if (emailOwner && emailOwner.id !== current.id)
        throw conflict(
          'That Google email belongs to another Dove account. Sign in to that account instead; accounts cannot be merged here.',
          'GOOGLE_EMAIL_IN_USE',
        );
      if (!ownGoogle) {
        const inserted = await tx
          .insert(oauthAccounts)
          .values({
            id: randomUUID(),
            userId: current.id,
            provider: 'google',
            providerAccountId: pending.identity.sub,
            createdAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: oauthAccounts.id });
        if (!inserted.length)
          throw conflict(
            'This Google account was linked elsewhere. No account changes were made.',
            'GOOGLE_ACCOUNT_IN_USE',
          );
      }
      const consumed = await tx
        .update(oauthLinkRequests)
        .set({ usedAt: now })
        .where(and(eq(oauthLinkRequests.id, ticket.id), isNull(oauthLinkRequests.usedAt)))
        .returning({ id: oauthLinkRequests.id });
      if (!consumed.length)
        throw unauthorized('This linking request has already been used.', 'GOOGLE_LINK_EXPIRED');
    });
    deleteCookie(c, LINK_PENDING, { path });
    try {
      await sendAccountSecurityEmail(db, {
        userId: owner.id,
        to: owner.email,
        name: owner.name,
        event: 'google_linked',
        summary: `Google sign-in (${pending.identity.email}) was linked to your existing Dove account. Your Dove email, password and data were not changed.`,
      });
    } catch {
      /* Notification failure must not disguise a committed successful link. */
    }
    return c.json({ linked: true });
  });
  return app;
}
