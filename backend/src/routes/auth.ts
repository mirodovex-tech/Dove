import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { deleteCookie, setCookie } from 'hono/cookie';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { users, type UserRow } from '../db/schema.js';
import { sendWelcomeEmail } from '../integrations/email/resend.js';
import { AppError, badRequest, conflict, unauthorized } from '../lib/errors.js';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from '../lib/password.js';
import {
  assertCanUseVacationMode,
  normalizeMode,
  normalizeTier,
} from '../lib/subscriptions.js';
import { ACCESS_TOKEN_COOKIE, createRequireAuth } from '../middleware/auth.js';
import { signCalendarFeedToken } from '../lib/tokens.js';
import { commonErrors, errorResponse, jsonContent } from '../openapi.js';
import {
  authResponseSchema,
  changePasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  tokenResponseSchema,
  updateProfileSchema,
  userSchema,
} from '../schemas/auth.js';
import {
  createSession,
  findSession,
  revokeAllSessions,
  revokeSession,
  rotateSession,
} from '../services/sessions.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Auth'];

const userResponse = (description: string) => ({
  description,
  ...jsonContent(z.object({ user: userSchema })),
});

const registerRoute = createRoute({
  method: 'post',
  path: '/register',
  tags: TAGS,
  summary: 'Create an account',
  description: 'Creates an account and returns a signed-in session.',
  request: { body: { required: true, ...jsonContent(registerSchema) } },
  responses: {
    201: { description: 'Account created', ...jsonContent(authResponseSchema) },
    400: commonErrors[400],
    409: errorResponse('The email is already registered'),
  },
});

const loginRoute = createRoute({
  method: 'post',
  path: '/login',
  tags: TAGS,
  summary: 'Sign in',
  request: { body: { required: true, ...jsonContent(loginSchema) } },
  responses: {
    200: { description: 'Signed in', ...jsonContent(authResponseSchema) },
    400: commonErrors[400],
    401: errorResponse('Wrong email or password'),
  },
});

const refreshRoute = createRoute({
  method: 'post',
  path: '/refresh',
  tags: TAGS,
  summary: 'Get a new access token',
  description:
    'Exchanges a refresh token for a new token pair. The old refresh token is revoked, so each token can be used only once.',
  request: { body: { required: true, ...jsonContent(refreshSchema) } },
  responses: {
    200: { description: 'New token pair', ...jsonContent(tokenResponseSchema) },
    400: commonErrors[400],
    401: errorResponse('The refresh token is unknown, revoked or expired'),
  },
});

const logoutRoute = createRoute({
  method: 'post',
  path: '/logout',
  tags: TAGS,
  summary: 'Sign out',
  description: 'Revokes the session behind a refresh token. Succeeds even if the token is already gone.',
  request: { body: { required: true, ...jsonContent(refreshSchema) } },
  responses: {
    204: { description: 'Signed out' },
    400: commonErrors[400],
  },
});

const meRoute = createRoute({
  method: 'get',
  path: '/me',
  tags: TAGS,
  summary: 'Get the current user',
  security: [{ bearerAuth: [] }],
  responses: {
    200: userResponse('The signed-in user'),
    401: commonErrors[401],
  },
});

const updateMeRoute = createRoute({
  method: 'patch',
  path: '/me',
  tags: TAGS,
  summary: 'Update the current user',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(updateProfileSchema) } },
  responses: {
    200: userResponse('The updated user'),
    ...commonErrors,
  },
});

const changePasswordRoute = createRoute({
  method: 'post',
  path: '/change-password',
  tags: TAGS,
  summary: 'Change the password',
  description:
    'Changes the password and signs the account out on every device, including this one. Sign in again with the new password.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(changePasswordSchema) } },
  responses: {
    204: { description: 'Password changed' },
    ...commonErrors,
  },
});

export function toPublicUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarId: user.avatarId ?? null,
    bodyWeightKg: user.bodyWeightKg ?? null,
    heightCm: user.heightCm ?? null,
    timezone: user.timezone,
    weekStartsOn: user.weekStartsOn,
    subscriptionTier: normalizeTier(user.subscriptionTier),
    primaryMode: normalizeMode(user.primaryMode),
    useCases: user.useCasesJson ?? [],
    tierAllocationReason: user.tierAllocationReason ?? null,
    onboardingCompleted: Boolean(user.onboardingCompleted),
    wakeTime: user.wakeTime ?? '06:30',
    sleepTime: user.sleepTime ?? '22:30',
    workHoursJson: user.workHoursJson ?? [],
    calendarIcsUrl: user.calendarIcsUrl ?? null,
    vacationStart: user.vacationStart ?? null,
    vacationEnd: user.vacationEnd ?? null,
    calendarFeedToken: signCalendarFeedToken(user.id),
    createdAt: user.createdAt,
  };
}

export function createAuthRoutes(
  db: AppDatabase,
  options: { maxAttemptsPerMinute?: number } = {},
) {
  const app = new OpenAPIHono<AppBindings>();
  const requireAuth = createRequireAuth(db);
  const maxAttemptsPerMinute = options.maxAttemptsPerMinute ?? 15;
  const authAttempts = new Map<string, number[]>();

  const consumeAuthLimit = (key: string) => {
    const now = Date.now();
    const cutoff = now - 60_000;
    const recent = (authAttempts.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= maxAttemptsPerMinute) {
      authAttempts.set(key, recent);
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many authentication attempts. Please wait a minute and try again.',
        undefined,
        { 'Retry-After': '60' },
      );
    }
    recent.push(now);
    authAttempts.set(key, recent);
    if (authAttempts.size > 5000) {
      // Prune stale buckets to prevent unbounded memory growth under attack.
      for (const [bucketKey, timestamps] of authAttempts.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          authAttempts.delete(bucketKey);
        }
      }
    }
  };

  const clientIpFor = (c: { req: { header: (name: string) => string | undefined } }) => {
    const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    return forwarded || c.req.header('x-real-ip')?.trim() || 'local';
  };

  const cookieOptions = {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax' as const,
    secure: config.isProduction,
    maxAge: 60 * 60 * 24,
  };

  app.get('/config', (c) => {
    const clerkPublishableKey =
      (typeof c.env?.CLERK_PUBLISHABLE_KEY === 'string' && c.env.CLERK_PUBLISHABLE_KEY) ||
      config.clerk.publishableKey ||
      null;
    return c.json({
      clerkEnabled: Boolean(clerkPublishableKey),
      clerkPublishableKey,
      legacyAuthEnabled: true,
    });
  });

  app.openapi(registerRoute, async (c) => {
    const body = c.req.valid('json');
    consumeAuthLimit(`register:${clientIpFor(c)}:${body.email.toLowerCase()}`);

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, body.email))
      .limit(1);
    if (existing) {
      throw conflict('An account with this email already exists', 'EMAIL_TAKEN');
    }

    const now = new Date().toISOString();
    const user: UserRow = {
      id: randomUUID(),
      email: body.email,
      passwordHash: await hashPassword(body.password),
      name: body.name,
      avatarId: body.avatarId ?? null,
      bodyWeightKg: body.bodyWeightKg ?? null,
      heightCm: body.heightCm ?? null,
      timezone: body.timezone ?? 'UTC',
      weekStartsOn: 1,
      subscriptionTier: 'free',
      subscriptionUpdatedAt: now,
      primaryMode: normalizeMode(body.primaryMode),
      useCasesJson: body.useCases ?? [],
      tierAllocationReason: null,
      gender: null,
      age: null,
      educationLevel: null,
      interestedSkills: null,
      dreamsText: null,
      onboardingPlanNote: null,
      onboardingCompleted: false,
      wakeTime: '06:30',
      sleepTime: '22:30',
      workHoursJson: null,
      calendarIcsUrl: null,
      vacationStart: null,
      vacationEnd: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(users).values(user);

    if (config.resend.apiKey) {
      void sendWelcomeEmail(user.email, user.name).catch(() => {});
    }

    const tokens = await createSession(db, user.id, c.req.header('user-agent'));
    setCookie(c, ACCESS_TOKEN_COOKIE, tokens.accessToken, cookieOptions);
    return c.json({ user: toPublicUser(user), ...tokens }, 201);
  });

  app.openapi(loginRoute, async (c) => {
    const { email, password, primaryMode, useCases } = c.req.valid('json');
    consumeAuthLimit(`login:${clientIpFor(c)}:${email.toLowerCase()}`);
    let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    // Hash even when there is no account, so an unknown email and a wrong
    // password take the same amount of time.
    const matches = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (!user || !user.passwordHash || !matches) {
      throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (primaryMode !== undefined || useCases !== undefined) {
      const [updated] = await db
        .update(users)
        .set({
          ...(primaryMode !== undefined ? { primaryMode: normalizeMode(primaryMode) } : {}),
          ...(useCases !== undefined ? { useCasesJson: useCases } : {}),
          updatedAt: new Date().toISOString(),
        })
        .where(eq(users.id, user.id))
        .returning();
      if (updated) user = updated;
    }

    const tokens = await createSession(db, user.id, c.req.header('user-agent'));
    setCookie(c, ACCESS_TOKEN_COOKIE, tokens.accessToken, cookieOptions);
    return c.json({ user: toPublicUser(user), ...tokens }, 200);
  });

  app.openapi(refreshRoute, async (c) => {
    consumeAuthLimit(`refresh:${clientIpFor(c)}`);
    const { refreshToken } = c.req.valid('json');
    const session = await findSession(db, refreshToken);
    if (!session) {
      throw unauthorized('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    if (session.revokedAt) {
      // A rotated token being used again suggests it was stolen, so every
      // session for this user is ended.
      await revokeAllSessions(db, session.userId);
      throw unauthorized('Refresh token has been revoked', 'INVALID_REFRESH_TOKEN');
    }

    if (session.expiresAt <= new Date().toISOString()) {
      throw unauthorized('Refresh token has expired', 'INVALID_REFRESH_TOKEN');
    }

    const tokens = await rotateSession(db, session, c.req.header('user-agent'));
    setCookie(c, ACCESS_TOKEN_COOKIE, tokens.accessToken, cookieOptions);
    return c.json(tokens, 200);
  });

  app.openapi(logoutRoute, async (c) => {
    const { refreshToken } = c.req.valid('json');
    const session = await findSession(db, refreshToken);
    if (session && !session.revokedAt) {
      await revokeSession(db, session.id);
    }
    deleteCookie(c, ACCESS_TOKEN_COOKIE, { path: '/' });
    return c.body(null, 204);
  });

  app.use('/me', requireAuth);
  app.use('/change-password', requireAuth);

  app.openapi(meRoute, (c) => c.json({ user: c.get('user') }, 200));

  app.openapi(updateMeRoute, async (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');

    const settingVacation =
      (body.vacationStart !== undefined &&
        body.vacationStart !== null &&
        body.vacationStart !== user.vacationStart) ||
      (body.vacationEnd !== undefined &&
        body.vacationEnd !== null &&
        body.vacationEnd !== user.vacationEnd);
    if (settingVacation) {
      assertCanUseVacationMode(user);
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.avatarId !== undefined ? { avatarId: body.avatarId } : {}),
        ...(body.bodyWeightKg !== undefined ? { bodyWeightKg: body.bodyWeightKg } : {}),
        ...(body.heightCm !== undefined ? { heightCm: body.heightCm } : {}),
        ...(body.primaryMode !== undefined ? { primaryMode: normalizeMode(body.primaryMode) } : {}),
        ...(body.useCases !== undefined ? { useCasesJson: body.useCases } : {}),
        ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
        ...(body.weekStartsOn !== undefined ? { weekStartsOn: body.weekStartsOn } : {}),
        ...(body.wakeTime !== undefined ? { wakeTime: body.wakeTime } : {}),
        ...(body.sleepTime !== undefined ? { sleepTime: body.sleepTime } : {}),
        ...(body.workHoursJson !== undefined ? { workHoursJson: body.workHoursJson } : {}),
        ...(body.calendarIcsUrl !== undefined ? { calendarIcsUrl: body.calendarIcsUrl } : {}),
        ...(body.vacationStart !== undefined ? { vacationStart: body.vacationStart } : {}),
        ...(body.vacationEnd !== undefined ? { vacationEnd: body.vacationEnd } : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, user.id))
      .returning();

    return c.json({ user: toPublicUser(updated) }, 200);
  });

  app.openapi(changePasswordRoute, async (c) => {
    const user = c.get('user');
    const { currentPassword, newPassword } = c.req.valid('json');

    const [row] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
    if (!row?.passwordHash) {
      throw badRequest('This account has no password set', 'NO_PASSWORD_SET');
    }
    if (!(await verifyPassword(currentPassword, row.passwordHash))) {
      throw unauthorized('Current password is incorrect', 'INVALID_CREDENTIALS');
    }

    await db
      .update(users)
      .set({ passwordHash: await hashPassword(newPassword), updatedAt: new Date().toISOString() })
      .where(eq(users.id, user.id));

    await revokeAllSessions(db, user.id);
    return c.body(null, 204);
  });

  return app;
}
