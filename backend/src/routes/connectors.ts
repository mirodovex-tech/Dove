import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { connectedApps, connectionRequests, connectorActions, users } from '../db/schema.js';
import { decryptAtRest, encryptAtRest } from '../lib/crypto.js';
import { AppError, badRequest, conflict, forbidden, unauthorized } from '../lib/errors.js';
import { createRequireAuth } from '../middleware/auth.js';
import type { AppBindings } from '../types.js';
import { verifyGoogleIdToken, type GoogleAuthOptions } from './google-auth.js';
import {
  asProvider,
  connectorEnabled,
  connectorScopes,
  createGoogleConnectorService,
  jsonResponse,
} from '../integrations/connectors/google.js';

const path = '/api/v1/connectors';
const TX = 'dove_connector_transaction',
  PENDING = 'dove_connector_pending';
const cookie = {
  path,
  httpOnly: true,
  secure: config.isProduction,
  sameSite: 'Lax' as const,
  maxAge: 600,
};
type Transaction = { id: string; state: string; nonce: string; verifier: string };
type Grant = {
  subject: string;
  email: string;
  scopes: string[];
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
};
function pack(value: unknown, purpose: string) {
  return encryptAtRest(JSON.stringify({ value, purpose, expires: Date.now() + 600_000 }));
}
function unpack<T>(value: string | undefined, purpose: string): T | null {
  if (!value?.startsWith('enc:v1:')) return null;
  try {
    const data = JSON.parse(decryptAtRest(value));
    return data.purpose === purpose && data.expires > Date.now() ? (data.value as T) : null;
  } catch {
    return null;
  }
}
function accountVersion(user: typeof users.$inferSelect) {
  return createHash('sha256')
    .update(JSON.stringify([user.id, user.email, user.passwordHash, user.tokenValidAfter]))
    .digest('hex');
}
function sessionHash(c: Context<AppBindings>) {
  const bearer = c.req.header('authorization');
  if (!bearer?.startsWith('Bearer ') || bearer.length < 8)
    throw unauthorized('Sign in again before managing connections.');
  return createHash('sha256').update(bearer).digest('hex');
}
function sameOrigin(c: Context<AppBindings>) {
  const redirect = config.googleConnectors.redirectUri ?? config.google.redirectUri;
  if (!redirect || c.req.header('origin') !== new URL(redirect).origin)
    throw forbidden('Cross-origin connector change rejected.');
  sessionHash(c);
}
export function createConnectorRoutes(db: AppDatabase, options: GoogleAuthOptions = {}) {
  const app = new OpenAPIHono<AppBindings>();
  const fetchImpl = options.fetchImpl ?? fetch,
    verify = options.verifyIdToken ?? verifyGoogleIdToken;
  const attempts = new Map<string, { count: number; until: number }>();
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'no-referrer');
    const ip =
      c.req.header('cf-connecting-ip') ||
      c.req.header('x-real-ip') ||
      c.req.header('x-forwarded-for')?.split(',')[0] ||
      'local';
    const now = Date.now();
    for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
    const bucket = attempts.get(ip) ?? { count: 0, until: now + 60_000 };
    if (++bucket.count > 100 || attempts.size > 10_000)
      throw new AppError(429, 'RATE_LIMITED', 'Too many connector requests. Please wait a minute.');
    attempts.set(ip, bucket);
    await next();
  });
  // Callback relies on PKCE/state and the one-use database request. It never grants Dove login.
  app.get('/google/callback', async (c) => {
    const tx = unpack<Transaction>(getCookie(c, TX), 'transaction');
    deleteCookie(c, TX, { path });
    deleteCookie(c, PENDING, { path });
    const fail = (reason: string) => c.redirect('/settings?connector_error=' + reason);
    if (!tx || !c.req.query('state') || c.req.query('state') !== tx.state) return fail('expired');
    if (c.req.query('error')) return fail('cancelled');
    const code = c.req.query('code');
    if (!code || code.length > 4096) return fail('failed');
    try {
      const [ticket] = await db
        .select()
        .from(connectionRequests)
        .where(eq(connectionRequests.id, tx.id))
        .limit(1);
      if (!ticket || ticket.usedAt || ticket.grant || ticket.expiresAt <= new Date().toISOString())
        return fail('expired');
      const provider = asProvider(ticket.provider);
      if (!connectorEnabled(provider)) return fail('unavailable');
      const [owner] = await db.select().from(users).where(eq(users.id, ticket.userId)).limit(1);
      if (!owner || accountVersion(owner) !== ticket.accountVersion) return fail('expired');
      const response = await fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: config.google.clientId!,
          client_secret: config.google.clientSecret!,
          redirect_uri: config.googleConnectors.redirectUri!,
          grant_type: 'authorization_code',
          code_verifier: tx.verifier,
        }),
        signal: AbortSignal.timeout(15_000),
        redirect: 'error',
      });
      if (!response.ok) return fail('failed');
      const tokens = await jsonResponse(response, 32_000);
      if (
        typeof tokens.id_token !== 'string' ||
        typeof tokens.access_token !== 'string' ||
        !tokens.access_token ||
        typeof tokens.refresh_token !== 'string' ||
        !tokens.refresh_token ||
        !Number.isFinite(tokens.expires_in) ||
        tokens.expires_in <= 0
      )
        return fail('offline_access');
      const identity = await verify(tokens.id_token, config.google.clientId!);
      if (
        identity.nonce !== tx.nonce ||
        identity.email_verified !== true ||
        typeof identity.sub !== 'string' ||
        !identity.sub ||
        typeof identity.email !== 'string' ||
        identity.email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email)
      )
        return fail('failed');
      const scopes = typeof tokens.scope === 'string' ? tokens.scope.split(' ') : [];
      if (!connectorScopes[provider].every((scope) => scopes.includes(scope)))
        return fail('permissions');
      const grant: Grant = {
        subject: identity.sub,
        email: identity.email.toLowerCase(),
        scopes,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: new Date(Date.now() + Math.min(tokens.expires_in, 86400) * 1000).toISOString(),
      };
      const [saved] = await db
        .update(connectionRequests)
        .set({ grant: JSON.stringify(grant) })
        .where(
          and(
            eq(connectionRequests.id, tx.id),
            isNull(connectionRequests.usedAt),
            isNull(connectionRequests.grant),
            gt(connectionRequests.expiresAt, new Date().toISOString()),
          ),
        )
        .returning({ id: connectionRequests.id });
      if (!saved) return fail('expired');
      setCookie(c, PENDING, pack({ id: ticket.id }, 'pending'), cookie);
      return c.redirect('/settings?connector=review');
    } catch {
      return fail('failed');
    } // No provider errors, codes, or tokens in logs or redirects.
  });
  app.use('*', createRequireAuth(db));
  app.use('*', async (c, next) => {
    const key = 'user:' + c.get('user').id,
      now = Date.now();
    const bucket = attempts.get(key) ?? { count: 0, until: now + 60_000 };
    if (++bucket.count > 60)
      throw new AppError(429, 'RATE_LIMITED', 'Too many connector requests. Please wait a minute.');
    attempts.set(key, bucket);
    await next();
  });
  const service = (c: Context<AppBindings>) =>
    createGoogleConnectorService(db, c.get('user').id, fetchImpl);
  app.get('/status', async (c) => c.json({ connectors: await service(c).status() }));
  app.post('/:provider/start', async (c) => {
    sameOrigin(c);
    const provider = asProvider(c.req.param('provider'));
    if (!connectorEnabled(provider))
      throw new AppError(
        503,
        'CONNECTOR_UNAVAILABLE',
        'This connector is awaiting provider setup and approval.',
      );
    const id = randomUUID(),
      state = randomBytes(32).toString('base64url'),
      nonce = randomBytes(32).toString('base64url'),
      verifier = randomBytes(48).toString('base64url');
    const now = new Date().toISOString(),
      userId = c.get('user').id;
    await db.transaction(async (dbtx) => {
      const [owner] = await dbtx.select().from(users).where(eq(users.id, userId)).for('update');
      if (!owner) throw unauthorized();
      await dbtx
        .delete(connectionRequests)
        .where(and(eq(connectionRequests.userId, userId), lt(connectionRequests.expiresAt, now)));
      await dbtx
        .update(connectionRequests)
        .set({ usedAt: now, grant: null })
        .where(and(eq(connectionRequests.userId, userId), isNull(connectionRequests.usedAt)));
      await dbtx.insert(connectionRequests).values({
        id,
        userId,
        provider,
        sessionHash: sessionHash(c),
        accountVersion: accountVersion(owner),
        createdAt: now,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      });
    });
    setCookie(c, TX, pack({ id, state, nonce, verifier }, 'transaction'), cookie);
    deleteCookie(c, PENDING, { path });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: config.google.clientId!,
      redirect_uri: config.googleConnectors.redirectUri!,
      response_type: 'code',
      scope: ['openid', 'email', ...connectorScopes[provider]].join(' '),
      state,
      nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent select_account',
      include_granted_scopes: 'false',
    }).toString();
    return c.json({ authorizationUrl: url.toString() });
  });
  async function pending(c: Context<AppBindings>) {
    const pointer = unpack<{ id: string }>(getCookie(c, PENDING), 'pending');
    if (!pointer) throw unauthorized('Connection review expired. Start again.');
    const [ticket] = await db
      .select()
      .from(connectionRequests)
      .where(eq(connectionRequests.id, pointer.id))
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
      !ticket.grant ||
      ticket.expiresAt <= new Date().toISOString() ||
      ticket.sessionHash !== sessionHash(c) ||
      ticket.accountVersion !== accountVersion(owner)
    )
      throw unauthorized(
        'Connection review expired or the signed-in account changed. Start again.',
      );
    return { ticket, owner, grant: JSON.parse(ticket.grant) as Grant };
  }
  app.get('/pending', async (c) => {
    const { ticket, owner, grant } = await pending(c);
    return c.json({
      provider: ticket.provider,
      accountEmail: owner.email,
      googleEmail: grant.email,
      scopes: connectorScopes[asProvider(ticket.provider)],
    });
  });
  app.post('/complete', async (c) => {
    sameOrigin(c);
    const body = await c.req.json().catch(() => null);
    if (body?.confirmed !== true)
      throw badRequest('Review the account and confirm this connection.');
    const { ticket, grant } = await pending(c),
      provider = asProvider(ticket.provider);
    if (!connectorEnabled(provider)) throw conflict('Connector is unavailable.');
    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      const [owner] = await tx
        .select()
        .from(users)
        .where(eq(users.id, ticket.userId))
        .for('update');
      if (!owner || accountVersion(owner) !== ticket.accountVersion) throw unauthorized();
      const [claimed] = await tx
        .update(connectionRequests)
        .set({ usedAt: now, grant: null })
        .where(
          and(
            eq(connectionRequests.id, ticket.id),
            isNull(connectionRequests.usedAt),
            gt(connectionRequests.expiresAt, now),
          ),
        )
        .returning({ id: connectionRequests.id });
      if (!claimed) throw conflict('Connection review expired or already completed.');
      const values = {
        id: randomUUID(),
        userId: owner.id,
        provider,
        subject: grant.subject,
        email: grant.email,
        scopes: grant.scopes,
        accessToken: grant.accessToken,
        refreshToken: grant.refreshToken,
        expiresAt: grant.expiresAt,
        version: randomUUID(),
        status: 'connected',
        createdAt: now,
        updatedAt: now,
      };
      await tx
        .insert(connectedApps)
        .values(values)
        .onConflictDoUpdate({
          target: [connectedApps.userId, connectedApps.provider],
          set: {
            ...values,
            id: sql`${connectedApps.id}`,
            createdAt: sql`${connectedApps.createdAt}`,
          },
        });
      await tx
        .update(connectorActions)
        .set({ status: 'cancelled', payload: '{}', updatedAt: now })
        .where(
          and(
            eq(connectorActions.userId, owner.id),
            eq(connectorActions.provider, provider),
            eq(connectorActions.status, 'pending'),
          ),
        );
    });
    deleteCookie(c, PENDING, { path });
    return c.json({ connected: true, provider });
  });
  app.post('/cancel', async (c) => {
    sameOrigin(c);
    await db
      .update(connectionRequests)
      .set({ usedAt: new Date().toISOString(), grant: null })
      .where(
        and(
          eq(connectionRequests.userId, c.get('user').id),
          eq(connectionRequests.sessionHash, sessionHash(c)),
          isNull(connectionRequests.usedAt),
        ),
      );
    deleteCookie(c, TX, { path });
    deleteCookie(c, PENDING, { path });
    return c.json({ cancelled: true });
  });
  app.post('/:provider/disconnect', async (c) => {
    sameOrigin(c);
    const provider = asProvider(c.req.param('provider'));
    // Invalidate pending OAuth too, so a saved callback cannot reconnect the service.
    await db.transaction(async (tx) => {
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, c.get('user').id))
        .for('update');
      await tx
        .update(connectionRequests)
        .set({ usedAt: new Date().toISOString(), grant: null })
        .where(
          and(
            eq(connectionRequests.userId, c.get('user').id),
            eq(connectionRequests.provider, provider),
            isNull(connectionRequests.usedAt),
          ),
        );
      await createGoogleConnectorService(
        tx as unknown as AppDatabase,
        c.get('user').id,
        fetchImpl,
      ).disconnect(provider);
    });
    return c.json({ disconnected: true, localOnly: true });
  });
  app.get('/actions', async (c) => c.json({ actions: await service(c).pendingActions() }));
  app.post('/actions/:id/approve', async (c) => {
    sameOrigin(c);
    const body = await c.req.json().catch(() => null);
    if (body?.confirmed !== true) throw badRequest('Review and explicitly confirm this action.');
    return c.json(await service(c).approve(c.req.param('id')));
  });
  app.post('/actions/:id/cancel', async (c) => {
    sameOrigin(c);
    await service(c).cancel(c.req.param('id'));
    return c.json({ cancelled: true });
  });
  return app;
}
