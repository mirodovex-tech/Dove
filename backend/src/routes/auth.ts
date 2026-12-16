import { createWorkGate } from '../lib/work-limits.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { deleteCookie, setCookie } from 'hono/cookie';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import { config } from '../config.js';
import { googleEnabled } from './google-auth.js';
import type { AppDatabase } from '../db/client.js';
import { withRlsContext } from '../db/rls.js';
import {
  aiUsageLogs,
  auditEmailLog,
  blockedUsers,
  calendarBusyBlocks,
  checkins,
  contentReports,
  habitOverrides,
  habits,
  dayPlans,
  oauthAccounts,
  passwordResetTokens,
  paymentTransactions,
  refreshTokens,
  users,
  workoutLogs,
  workoutPlans,
  type UserRow,
} from '../db/schema.js';
import {
  isEmailUnsubscribed,
  sendAccountSecurityEmail,
  sendPasswordResetEmail,
  sendWelcomeEmail,
} from '../integrations/email/resend.js';
import { AppError, badRequest, conflict, forbidden, unauthorized } from '../lib/errors.js';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from '../lib/password.js';
import {
  assertCanUseVacationMode,
  normalizeMode,
  normalizeTier,
  resolveEffectiveTierAndBonuses,
} from '../lib/subscriptions.js';
import { ACCESS_TOKEN_COOKIE, createRequireAuth } from '../middleware/auth.js';
import { signCalendarFeedToken, verifyUnsubscribeToken } from '../lib/tokens.js';
import { assertSafeIcsUrl } from './calendar.js';
import { commonErrors, errorResponse, jsonContent } from '../openapi.js';
import {
  authResponseSchema,
  changeEmailSchema,
  changePasswordSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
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
  description:
    'Revokes the session behind a refresh token. Succeeds even if the token is already gone.',
  request: { body: { required: true, ...jsonContent(refreshSchema) } },
  responses: {
    204: { description: 'Signed out' },
    400: commonErrors[400],
  },
});

const logoutCurrentRoute = createRoute({
  method: 'post',
  path: '/logout-current',
  tags: TAGS,
  summary: 'Sign out of Dove on all devices',
  security: [{ bearerAuth: [] }],
  responses: {
    204: { description: 'Existing Dove sessions invalidated and auth cookie cleared' },
    ...commonErrors,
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
    'Changes the password, sends a security confirmation email, and signs the account out on every device.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(changePasswordSchema) } },
  responses: {
    204: { description: 'Password changed' },
    ...commonErrors,
  },
});

const changeEmailRoute = createRoute({
  method: 'post',
  path: '/change-email',
  tags: TAGS,
  summary: 'Change account email address',
  description:
    'Updates the account email address and sends confirmation notifications to both the previous and new email addresses.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(changeEmailSchema) } },
  responses: {
    200: userResponse('The updated user'),
    ...commonErrors,
  },
});

const forgotPasswordRoute = createRoute({
  method: 'post',
  path: '/forgot-password',
  tags: TAGS,
  summary: 'Request a 30-minute single-use password reset token',
  request: { body: { required: true, ...jsonContent(forgotPasswordSchema) } },
  responses: {
    200: {
      description: 'Uniform response whether or not an account exists',
      ...jsonContent(
        z.object({
          requested: z.boolean(),
          expiresInMinutes: z.number(),
        }),
      ),
    },
    400: commonErrors[400],
  },
});

const resetPasswordRoute = createRoute({
  method: 'post',
  path: '/reset-password',
  tags: TAGS,
  summary: 'Reset password using a 30-minute single-use token',
  request: { body: { required: true, ...jsonContent(resetPasswordSchema) } },
  responses: {
    204: { description: 'Password reset and all sessions signed out' },
    ...commonErrors,
  },
});

const exportDataRoute = createRoute({
  method: 'get',
  path: '/export',
  tags: TAGS,
  summary: 'Download personal data (GDPR/CCPA)',
  description:
    'Exports all user profile, habit, check-in, workout, calendar, and safety records in JSON or CSV.',
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      format: z.enum(['json', 'csv']).default('json'),
    }),
  },
  responses: {
    200: { description: 'Exported personal data file' },
    ...commonErrors,
  },
});

const deleteAccountRoute = createRoute({
  method: 'post',
  path: '/delete-account',
  tags: TAGS,
  summary: 'Permanently delete account and all personal records',
  description:
    'Permanently erases the user account and all personal data from the database (GDPR/CCPA).',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(deleteAccountSchema) } },
  responses: {
    204: { description: 'Account permanently deleted' },
    ...commonErrors,
  },
});

const deleteMeRoute = createRoute({
  method: 'delete',
  path: '/me',
  tags: TAGS,
  summary: 'Permanently delete the current user account',
  security: [{ bearerAuth: [] }],
  responses: {
    204: { description: 'Account permanently deleted' },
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
    gender: user.gender ?? null,
    age: user.age ?? null,
    birthYear: user.birthYear ?? null,
    educationLevel: user.educationLevel ?? null,
    interestedSkills: user.interestedSkills ?? [],
    onboardingCompleted: Boolean(user.onboardingCompleted),
    wakeTime: user.wakeTime ?? '06:30',
    sleepTime: user.sleepTime ?? '22:30',
    workHoursJson: user.workHoursJson ?? [],
    calendarIcsUrl: user.calendarIcsUrl ?? null,
    vacationStart: user.vacationStart ?? null,
    vacationEnd: user.vacationEnd ?? null,
    acceptedTermsAt: user.acceptedTermsAt ?? null,
    termsVersion: user.termsVersion ?? null,
    subscriptionCancelAtPeriodEnd: Boolean(user.subscriptionCancelAtPeriodEnd),
    stripeManaged: Boolean(user.stripeSubscriptionId),
    paymentProvider: user.paymentProvider ?? null,
    billingCycle: user.billingCycle ?? null,
    subscriptionCurrentPeriodEnd: user.subscriptionCurrentPeriodEnd ?? null,
    calendarFeedToken: signCalendarFeedToken(user.id),
    createdAt: user.createdAt,
  };
}

export function createAuthRoutes(db: AppDatabase, options: { maxAttemptsPerMinute?: number } = {}) {
  const app = new OpenAPIHono<AppBindings>();
  const requireAuth = createRequireAuth(db);
  const maxAttemptsPerMinute = options.maxAttemptsPerMinute ?? 15;
  const authAttempts = new Map<string, number[]>();
  let lastAuthPrune = 0;
  const passwordWork = createWorkGate(4, 4, 'AUTH_BUSY', 'Sign-in is busy. Please retry shortly.');
  app.use('*', async (c, next) => {
    if (
      c.req.method !== 'POST' ||
      !/\/(login|register|change-password|reset-password|change-email|delete-account)$/.test(
        c.req.path,
      )
    ) {
      await next();
      return;
    }
    const release = passwordWork.acquire('password');
    try {
      await next();
    } finally {
      release();
    }
  });

  const consumeAuthLimit = (key: string) => {
    const now = Date.now();
    const cutoff = now - 60_000;
    if (now - lastAuthPrune >= 60000) {
      for (const [bucketKey, timestamps] of authAttempts)
        if (timestamps.every((ts) => ts <= cutoff)) authAttempts.delete(bucketKey);
      lastAuthPrune = now;
    }
    if (!authAttempts.has(key) && authAttempts.size >= 100000)
      throw new AppError(
        503,
        'AUTH_BUSY',
        'Sign-in protection is busy. Try again shortly.',
        undefined,
        { 'Retry-After': '60' },
      );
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
  };

  const clientIpFor = (c: { req: { header: (name: string) => string | undefined } }) => {
    const cfIp = c.req.header('cf-connecting-ip')?.trim();
    const realIp = c.req.header('x-real-ip')?.trim();
    const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    return cfIp || realIp || forwarded || 'local';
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
      googleEnabled: googleEnabled(),
    });
  });

  const recordUnsubscribe = async (rawToken: string | undefined) => {
    const email = rawToken ? verifyUnsubscribeToken(rawToken) : null;
    if (!email) {
      throw badRequest('Invalid or malformed unsubscribe link.', 'INVALID_UNSUBSCRIBE_TOKEN');
    }
    const already = await isEmailUnsubscribed(db, email);
    if (!already) {
      const [user] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      await db.insert(auditEmailLog).values({
        id: randomUUID(),
        userId: user?.id ?? null,
        eventType: 'marketing_unsubscribed',
        recipientEmail: email,
        subject: 'Unsubscribed from Dove OS non-essential emails',
        delivered: true,
        createdAt: new Date().toISOString(),
      });
    }
    return email;
  };

  // CAN-SPAM / RFC 8058 one-click email unsubscribe
  app.get('/unsubscribe', async (c) => {
    const email = await recordUnsubscribe(c.req.query('token'));
    return c.html(
      `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Unsubscribed · Dove OS</title></head><body style="margin:0;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#fafafa;color:#111;"><div style="max-width:480px;margin:40px auto;background:#fff;border:1.5px solid #e4e4e7;border-radius:20px;padding:28px;"><h1 style="margin:0 0 8px;font-size:20px;">You&rsquo;re unsubscribed</h1><p style="margin:0 0 16px;font-size:14px;line-height:1.55;color:#52525b;">We have opted <strong>${email.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</strong> out of non-essential Dove OS product updates and welcome emails.</p><p style="margin:0;font-size:12px;color:#71717a;">Essential account security and billing receipts remain active for your protection.</p></div></body></html>`,
    );
  });

  app.post('/unsubscribe', async (c) => {
    let token = c.req.query('token');
    if (!token) {
      const body = await c.req.parseBody().catch(() => ({}));
      if ('token' in body && typeof body.token === 'string') token = body.token;
    }
    const email = await recordUnsubscribe(token);
    return c.json({ unsubscribed: true, email });
  });

  app.openapi(registerRoute, async (c) => {
    const body = c.req.valid('json');
    consumeAuthLimit(`register:${clientIpFor(c)}:${body.email.toLowerCase()}`);

    const currentYear = new Date().getUTCFullYear();
    const ageVerified =
      body.isAtLeast13 === true ||
      (body.birthYear !== undefined && currentYear - body.birthYear >= 13);
    if (
      body.isAtLeast13 === false ||
      (body.birthYear !== undefined && currentYear - body.birthYear < 13) ||
      !ageVerified
    ) {
      throw forbidden(
        'Users must confirm they are at least 13 years of age under COPPA.',
        'COPPA_AGE_RESTRICTED',
      );
    }

    // Teenagers are welcome. A tick-box that says "13 or older" is enough to
    // create the account, but we never want a minor's birth year quietly
    // passed through false as an adult, so a supplied birth year is authoritative.
    const derivedAge = body.birthYear !== undefined ? currentYear - body.birthYear : null;
    if (derivedAge !== null && derivedAge < 13) {
      throw forbidden('Dove is not available to children under 13.', 'COPPA_AGE_RESTRICTED');
    }
    if (body.acceptedTerms === false) {
      throw badRequest(
        'You must agree to the Terms of Service and Privacy Policy before creating an account.',
        'TERMS_NOT_ACCEPTED',
      );
    }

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
      age: body.birthYear !== undefined ? Math.max(13, currentYear - body.birthYear) : null,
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
      acceptedTermsAt: body.acceptedTerms ? now : null,
      termsVersion: body.acceptedTerms ? (body.termsVersion ?? '2026-12') : null,
      ageVerifiedAt: body.isAtLeast13 || body.birthYear !== undefined ? now : null,
      birthYear: body.birthYear ?? null,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      paymentProvider: null,
      billingCycle: null,
      flutterwaveCustomerId: null,
      flutterwaveSubscriptionId: null,
      subscriptionCurrentPeriodEnd: null,
      subscriptionCancelAtPeriodEnd: false,
      leaderboardHandle: null,
      showOnLeaderboard: true,
      referralCode: null,
      referredByUserId: null,
      xpTotal: 0,
      weeklyXp: 0,
      weeklyXpWeek: null,
      fullDayStreak: 0,
      lastFullDayDate: null,
      tokenValidAfter: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(users).values(user);

    if (config.resend.apiKey) {
      void isEmailUnsubscribed(db, user.email)
        .then((optedOut) => (optedOut ? null : sendWelcomeEmail(user.email, user.name)))
        .catch(() => {});
    }

    const tokens = await createSession(db, user.id, c.req.header('user-agent'));
    setCookie(c, ACCESS_TOKEN_COOKIE, tokens.accessToken, cookieOptions);
    return c.json({ user: toPublicUser(user), ...tokens }, 201);
  });

  app.openapi(loginRoute, async (c) => {
    const { email, password, primaryMode, useCases } = c.req.valid('json');
    const normalizedEmail = email.toLowerCase();
    consumeAuthLimit(`login:ip:${clientIpFor(c)}`);
    consumeAuthLimit(`login:email:${normalizedEmail}`);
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

  // The web client does not retain refresh credentials. Clearing localStorage
  // alone leaves the HttpOnly auth cookie alive, so sign-out must reach server.
  app.use('/logout-current', async (c, next) => {
    // Expired bearer credentials must not prevent clearing a browser cookie.
    if (c.req.method === 'POST') deleteCookie(c, ACCESS_TOKEN_COOKIE, { path: '/' });
    await next();
  });
  app.use('/logout-current', requireAuth);
  app.openapi(logoutCurrentRoute, async (c) => {
    const user = c.get('user');
    consumeAuthLimit(`logout:${clientIpFor(c)}:${user.id}`);
    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ tokenValidAfter: now, updatedAt: now })
        .where(eq(users.id, user.id));
      await revokeAllSessions(tx as unknown as AppDatabase, user.id);
    });
    deleteCookie(c, ACCESS_TOKEN_COOKIE, { path: '/' });
    return c.body(null, 204);
  });

  app.use('/me', requireAuth);
  app.use('/change-password', requireAuth);
  app.use('/change-email', requireAuth);
  app.use('/export', requireAuth);
  app.use('/delete-account', requireAuth);

  app.openapi(meRoute, (c) => c.json({ user: c.get('user') }, 200));

  app.openapi(updateMeRoute, async (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');
    if (body.calendarIcsUrl) {
      assertSafeIcsUrl(body.calendarIcsUrl);
    }

    const settingVacation =
      (body.vacationStart !== undefined &&
        body.vacationStart !== null &&
        body.vacationStart !== user.vacationStart) ||
      (body.vacationEnd !== undefined &&
        body.vacationEnd !== null &&
        body.vacationEnd !== user.vacationEnd);
    if (settingVacation) {
      const { effectiveTier } = await resolveEffectiveTierAndBonuses(db, user);
      assertCanUseVacationMode({ ...user, subscriptionTier: effectiveTier });
    }

    const [updated] = await withRlsContext(db, user.id, (tx) =>
      tx
        .update(users)
        .set({
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.avatarId !== undefined ? { avatarId: body.avatarId } : {}),
          ...(body.bodyWeightKg !== undefined ? { bodyWeightKg: body.bodyWeightKg } : {}),
          ...(body.heightCm !== undefined ? { heightCm: body.heightCm } : {}),
          ...(body.primaryMode !== undefined
            ? { primaryMode: normalizeMode(body.primaryMode) }
            : {}),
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
        .returning(),
    );

    return c.json({ user: toPublicUser(updated) }, 200);
  });

  app.openapi(changePasswordRoute, async (c) => {
    const user = c.get('user');
    consumeAuthLimit(`change-password:${clientIpFor(c)}:${user.id}`);
    const { currentPassword, newPassword } = c.req.valid('json');

    const [row] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
    if (!row?.passwordHash) {
      throw badRequest('This account has no password set', 'NO_PASSWORD_SET');
    }
    if (!(await verifyPassword(currentPassword, row.passwordHash))) {
      throw unauthorized('Current password is incorrect', 'INVALID_CREDENTIALS');
    }

    const now = new Date().toISOString();
    await db
      .update(users)
      .set({
        passwordHash: await hashPassword(newPassword),
        tokenValidAfter: now,
        updatedAt: now,
      })
      .where(eq(users.id, user.id));

    await revokeAllSessions(db, user.id);
    deleteCookie(c, ACCESS_TOKEN_COOKIE, { path: '/' });
    await sendAccountSecurityEmail(db, {
      userId: user.id,
      to: user.email,
      name: user.name,
      event: 'password_changed',
      summary: 'Your account password was changed and all active sessions were signed out.',
    });
    return c.body(null, 204);
  });

  app.openapi(forgotPasswordRoute, async (c) => {
    const { email } = c.req.valid('json');
    const normalizedEmail = email.toLowerCase();
    consumeAuthLimit(`forgot:ip:${clientIpFor(c)}`);
    consumeAuthLimit(`forgot:email:${normalizedEmail}`);

    const [row] = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (row) {
      const now = new Date();
      const nowIso = now.toISOString();
      // Link 14: Password reset links expire in <= 30 minutes and are single-use.
      const expiresAt = new Date(now.getTime() + 30 * 60_000).toISOString();
      const rawToken = randomBytes(32).toString('base64url');
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');

      await db
        .update(passwordResetTokens)
        .set({ usedAt: nowIso })
        .where(and(eq(passwordResetTokens.userId, row.id), isNull(passwordResetTokens.usedAt)));

      await db.insert(passwordResetTokens).values({
        id: randomUUID(),
        userId: row.id,
        tokenHash,
        expiresAt,
        usedAt: null,
        createdAt: nowIso,
      });

      if (config.resend.apiKey) {
        void sendPasswordResetEmail(row.email, row.name, rawToken).catch(() => {});
      }
    }

    return c.json({ requested: true, expiresInMinutes: 30 }, 200);
  });

  app.openapi(resetPasswordRoute, async (c) => {
    const { token, newPassword } = c.req.valid('json');
    consumeAuthLimit(`reset:ip:${clientIpFor(c)}`);

    const tokenHash = createHash('sha256').update(token).digest('hex');
    const nowIso = new Date().toISOString();

    const consumed = await db
      .update(passwordResetTokens)
      .set({ usedAt: nowIso })
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, nowIso),
        ),
      )
      .returning({ id: passwordResetTokens.id, userId: passwordResetTokens.userId });

    if (consumed.length === 0) {
      throw badRequest(
        'Reset link is invalid or expired (links expire after 30 minutes).',
        'INVALID_OR_EXPIRED_RESET_TOKEN',
      );
    }

    const userId = consumed[0].userId;
    const [userRow] = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!userRow) {
      throw badRequest('Account no longer exists.', 'ACCOUNT_NOT_FOUND');
    }

    await db
      .update(users)
      .set({
        passwordHash: await hashPassword(newPassword),
        tokenValidAfter: nowIso,
        updatedAt: nowIso,
      })
      .where(eq(users.id, userId));

    await revokeAllSessions(db, userId);
    deleteCookie(c, ACCESS_TOKEN_COOKIE, { path: '/' });
    await sendAccountSecurityEmail(db, {
      userId,
      to: userRow.email,
      name: userRow.name,
      event: 'password_changed',
      summary:
        'Your account password was reset using a 30-minute recovery token and all sessions were signed out.',
    });
    return c.body(null, 204);
  });

  app.openapi(changeEmailRoute, async (c) => {
    const user = c.get('user');
    consumeAuthLimit(`change-email:${clientIpFor(c)}:${user.id}`);
    const { newEmail, currentPassword } = c.req.valid('json');

    const [row] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
    if (!row) {
      throw unauthorized('Account no longer exists');
    }
    if (row.passwordHash) {
      if (!currentPassword || !(await verifyPassword(currentPassword, row.passwordHash))) {
        throw unauthorized('Current password is incorrect', 'INVALID_CREDENTIALS');
      }
    }

    if (newEmail !== row.email) {
      const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, newEmail))
        .limit(1);
      if (taken && taken.id !== user.id) {
        throw conflict('An account with this email already exists', 'EMAIL_TAKEN');
      }
    }

    const oldEmail = row.email;
    const [updated] = await db
      .update(users)
      .set({ email: newEmail, updatedAt: new Date().toISOString() })
      .where(eq(users.id, user.id))
      .returning();

    const summary = `Your Dove email address was updated from ${oldEmail} to ${newEmail}.`;
    await sendAccountSecurityEmail(db, {
      userId: user.id,
      to: newEmail,
      name: updated.name,
      event: 'email_changed',
      summary,
    });
    if (oldEmail !== newEmail) {
      await sendAccountSecurityEmail(db, {
        userId: user.id,
        to: oldEmail,
        name: updated.name,
        event: 'email_changed',
        summary,
      });
    }

    return c.json({ user: toPublicUser(updated) }, 200);
  });

  app.openapi(exportDataRoute, async (c) => {
    const user = c.get('user');
    consumeAuthLimit(`export:${user.id}`);
    const { format } = c.req.valid('query');

    const payload = await withRlsContext(db, user.id, async (tx) => {
      const [
        [profile],
        userHabits,
        userCheckins,
        userOverrides,
        userBusyBlocks,
        userWorkoutPlans,
        userWorkoutLogs,
        userAiUsage,
        userReports,
        userBlocks,
        userDayPlans,
      ] = await Promise.all([
        tx.select().from(users).where(eq(users.id, user.id)).limit(1),
        tx.select().from(habits).where(eq(habits.userId, user.id)),
        tx.select().from(checkins).where(eq(checkins.userId, user.id)),
        tx.select().from(habitOverrides).where(eq(habitOverrides.userId, user.id)),
        tx.select().from(calendarBusyBlocks).where(eq(calendarBusyBlocks.userId, user.id)),
        tx.select().from(workoutPlans).where(eq(workoutPlans.userId, user.id)),
        tx.select().from(workoutLogs).where(eq(workoutLogs.userId, user.id)),
        tx.select().from(aiUsageLogs).where(eq(aiUsageLogs.userId, user.id)),
        tx.select().from(contentReports).where(eq(contentReports.reporterUserId, user.id)),
        tx.select().from(blockedUsers).where(eq(blockedUsers.userId, user.id)),
        tx.select().from(dayPlans).where(eq(dayPlans.userId, user.id)),
      ]);

      return {
        exportedAt: new Date().toISOString(),
        profile: profile
          ? {
              ...toPublicUser(profile),
              gender: profile.gender,
              age: profile.age,
              educationLevel: profile.educationLevel,
              interestedSkills: profile.interestedSkills,
              dreamsText: profile.dreamsText,
              onboardingPlanNote: profile.onboardingPlanNote,
            }
          : null,
        habits: userHabits,
        checkins: userCheckins,
        habitOverrides: userOverrides,
        calendarBusyBlocks: userBusyBlocks,
        workoutPlans: userWorkoutPlans,
        workoutLogs: userWorkoutLogs,
        aiUsageLogs: userAiUsage,
        contentReports: userReports,
        blockedUsers: userBlocks,
        dayPlans: userDayPlans.map((row) => ({ ...row, payload: JSON.parse(row.payload) })),
      };
    });

    if (format === 'csv') {
      const csvCell = (val: unknown) => {
        let s =
          val === null || val === undefined
            ? ''
            : typeof val === 'string'
              ? val
              : JSON.stringify(val);
        if (/^[=+\-@\t\r]/.test(s)) {
          s = `'${s}`;
        }
        return `"${s.replace(/"/g, '""')}"`;
      };
      const lines = ['section,id,summary,date_or_timestamp,details'];
      if (payload.profile) {
        lines.push(
          [
            'profile',
            payload.profile.id,
            payload.profile.name,
            payload.profile.createdAt,
            `${payload.profile.email} | tier=${payload.profile.subscriptionTier} | tz=${payload.profile.timezone}`,
          ]
            .map(csvCell)
            .join(','),
        );
      }
      for (const h of payload.habits) {
        lines.push(
          ['habit', h.id, h.name, h.createdAt, `${h.scheduleType} | ${h.description ?? ''}`]
            .map(csvCell)
            .join(','),
        );
      }
      for (const ch of payload.checkins) {
        lines.push(
          ['checkin', ch.id, ch.status, ch.date, `habitId=${ch.habitId} | note=${ch.note ?? ''}`]
            .map(csvCell)
            .join(','),
        );
      }
      for (const b of payload.calendarBusyBlocks) {
        lines.push(
          ['calendar_busy', b.id, b.title, b.date, `${b.startTime}-${b.endTime}`]
            .map(csvCell)
            .join(','),
        );
      }
      for (const plan of payload.dayPlans) {
        lines.push(['day_plan', plan.id, 'Reviewed focus plan', plan.date, JSON.stringify(plan.payload)].map(csvCell).join(','));
      }
      for (const w of payload.workoutLogs) {
        lines.push(
          ['workout_log', w.id, w.focusTitle, w.completedAt, `exercises=${w.exercisesCompleted}`]
            .map(csvCell)
            .join(','),
        );
      }
      c.header('Content-Type', 'text/csv; charset=utf-8');
      c.header('Content-Disposition', 'attachment; filename="dove-my-data.csv"');
      return c.body(lines.join('\n'), 200);
    }

    c.header('Content-Type', 'application/json; charset=utf-8');
    c.header('Content-Disposition', 'attachment; filename="dove-my-data.json"');
    return c.body(JSON.stringify(payload, null, 2), 200);
  });

  const performAccountDeletion = async (userId: string) => {
    const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!row) {
      throw unauthorized('Account no longer exists');
    }

    await withRlsContext(db, userId, async (tx) => {
      await tx.delete(paymentTransactions).where(eq(paymentTransactions.userId, userId));
      await tx.delete(aiUsageLogs).where(eq(aiUsageLogs.userId, userId));
      await tx.delete(auditEmailLog).where(eq(auditEmailLog.userId, userId));
      await tx.delete(contentReports).where(eq(contentReports.reporterUserId, userId));
      await tx.delete(blockedUsers).where(eq(blockedUsers.userId, userId));
      await tx.delete(workoutLogs).where(eq(workoutLogs.userId, userId));
      await tx.delete(workoutPlans).where(eq(workoutPlans.userId, userId));
      await tx.delete(calendarBusyBlocks).where(eq(calendarBusyBlocks.userId, userId));
      await tx.delete(habitOverrides).where(eq(habitOverrides.userId, userId));
      await tx.delete(checkins).where(eq(checkins.userId, userId));
      await tx.delete(habits).where(eq(habits.userId, userId));
      await tx.delete(oauthAccounts).where(eq(oauthAccounts.userId, userId));
      await tx.delete(refreshTokens).where(eq(refreshTokens.userId, userId));
      await tx.delete(users).where(eq(users.id, userId));
    });
    // Notify only after the database has durably committed deletion. A mail
    // outage must not turn a completed deletion into a misleading API failure.
    try {
      await sendAccountSecurityEmail(db, {
        userId: null,
        to: row.email,
        name: row.name,
        event: 'account_deleted',
        summary:
          'Your Dove account and all associated personal data have been permanently deleted.',
      });
    } catch {
      console.warn('[account-deletion] Post-commit notification could not be delivered.');
    }
  };

  app.openapi(deleteAccountRoute, async (c) => {
    const user = c.get('user');
    consumeAuthLimit(`delete:${clientIpFor(c)}:${user.id}`);
    const body = c.req.valid('json');
    const [row] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
    if (!row) throw unauthorized('Account no longer exists');

    if (row.passwordHash) {
      if (!body.password && body.confirmText !== 'DELETE') {
        throw badRequest(
          'Provide your current password or type DELETE to confirm permanent deletion',
          'CONFIRMATION_REQUIRED',
        );
      }
      if (body.password && !(await verifyPassword(body.password, row.passwordHash))) {
        throw unauthorized('Password is incorrect', 'INVALID_CREDENTIALS');
      }
    } else if (body.confirmText !== 'DELETE') {
      throw badRequest(
        'Type DELETE to confirm permanent account deletion',
        'CONFIRMATION_REQUIRED',
      );
    }

    await performAccountDeletion(user.id);
    deleteCookie(c, ACCESS_TOKEN_COOKIE, { path: '/' });
    return c.body(null, 204);
  });

  app.openapi(deleteMeRoute, async (c) => {
    const user = c.get('user');
    consumeAuthLimit(`delete:${clientIpFor(c)}:${user.id}`);
    await performAccountDeletion(user.id);
    deleteCookie(c, ACCESS_TOKEN_COOKIE, { path: '/' });
    return c.body(null, 204);
  });

  return app;
}
