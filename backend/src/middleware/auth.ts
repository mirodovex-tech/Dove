import { randomUUID } from 'node:crypto';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { and, eq } from 'drizzle-orm';
import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { oauthAccounts, users } from '../db/schema.js';
import { sendWelcomeEmail } from '../integrations/email/resend.js';
import { unauthorized } from '../lib/errors.js';
import { normalizeMode, normalizeTier } from '../lib/subscriptions.js';
import { signCalendarFeedToken, verifyAccessToken } from '../lib/tokens.js';
import type { AppBindings } from '../types.js';

export const ACCESS_TOKEN_COOKIE = 'dove_access_token';

/** Shared by authentication and CSRF checks: header presence is not a token. */
export function readExplicitAccessToken(authorization?: string, custom?: string): string {
  const bearer = authorization?.match(/^bearer\s+(\S+)$/i)?.[1] ?? '';
  return bearer || custom?.trim() || '';
}

const USER_SELECT = {
  id: users.id,
  email: users.email,
  name: users.name,
  avatarId: users.avatarId,
  bodyWeightKg: users.bodyWeightKg,
  heightCm: users.heightCm,
  timezone: users.timezone,
  weekStartsOn: users.weekStartsOn,
  subscriptionTier: users.subscriptionTier,
  primaryMode: users.primaryMode,
  useCasesJson: users.useCasesJson,
  tierAllocationReason: users.tierAllocationReason,
  onboardingCompleted: users.onboardingCompleted,
  wakeTime: users.wakeTime,
  sleepTime: users.sleepTime,
  workHoursJson: users.workHoursJson,
  calendarIcsUrl: users.calendarIcsUrl,
  vacationStart: users.vacationStart,
  vacationEnd: users.vacationEnd,
  acceptedTermsAt: users.acceptedTermsAt,
  termsVersion: users.termsVersion,
  subscriptionCancelAtPeriodEnd: users.subscriptionCancelAtPeriodEnd,
  stripeSubscriptionId: users.stripeSubscriptionId,
  paymentProvider: users.paymentProvider,
  billingCycle: users.billingCycle,
  subscriptionCurrentPeriodEnd: users.subscriptionCurrentPeriodEnd,
  tokenValidAfter: users.tokenValidAfter,
  createdAt: users.createdAt,
};

async function findOrProvisionClerkUser(db: AppDatabase, clerkUserId: string, secretKey: string) {
  // 1. Check oauth_accounts ('clerk' -> providerAccountId)
  const [linked] = await db
    .select({ userId: oauthAccounts.userId })
    .from(oauthAccounts)
    .where(
      and(eq(oauthAccounts.provider, 'clerk'), eq(oauthAccounts.providerAccountId, clerkUserId)),
    )
    .limit(1);

  if (linked) {
    const [existing] = await db
      .select(USER_SELECT)
      .from(users)
      .where(eq(users.id, linked.userId))
      .limit(1);
    if (existing) return existing;
  }

  // Claims can be customized by an identity provider. A signed email claim is
  // not an account-link approval or proof that this address was verified.
  const clerk = createClerkClient({ secretKey });
  const profile = await clerk.users.getUser(clerkUserId);
  const primary = profile.emailAddresses.find((e) => e.id === profile.primaryEmailAddressId);
  if (!primary || primary.verification?.status !== 'verified') {
    throw unauthorized('A verified primary email is required for sign-in.');
  }
  const email = primary.emailAddress.trim().toLowerCase();
  if (!email || !email.includes('@')) throw unauthorized('A verified email is required.');
  const name =
    [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim() ||
    profile.username ||
    email.split('@')[0] ||
    'Dove Member';
  const [byEmail] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (byEmail) {
    // Only an already-stored (provider, subject) binding above can select an
    // existing account. Email equality alone must never grant account access.
    throw unauthorized('Sign in with your existing Dove sign-in method.');
  }
  const now = new Date().toISOString();

  const newUserId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: newUserId,
      email,
      passwordHash: null,
      name,
      avatarId: 'preset:aurora-dove',
      timezone: 'UTC',
      weekStartsOn: 1,
      subscriptionTier: 'free',
      subscriptionUpdatedAt: now,
      primaryMode: 'personal',
      useCasesJson: [],
      onboardingCompleted: false,
      wakeTime: '06:30',
      sleepTime: '22:30',
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(oauthAccounts).values({
      id: randomUUID(),
      userId: newUserId,
      provider: 'clerk',
      providerAccountId: clerkUserId,
      createdAt: now,
    });
  });

  // Fire-and-forget welcome email via Resend when configured (non-blocking)
  if (!email.endsWith('@clerk.dove.local') && config.resend.apiKey) {
    void sendWelcomeEmail(email, name).catch(() => {});
  }

  const [created] = await db
    .select(USER_SELECT)
    .from(users)
    .where(eq(users.id, newUserId))
    .limit(1);
  return created;
}

/**
 * Requires a valid access token (`Authorization: Bearer <token>`,
 * `X-Access-Token`, or `dove_access_token` cookie) and puts the current user
 * on the context as `c.get('user')`.
 *
 * Supports both native Dove JWTs and Clerk session JWTs.
 */
export function createRequireAuth(db: AppDatabase) {
  return createMiddleware<AppBindings>(async (c, next) => {
    const header = c.req.header('Authorization');
    const explicitToken = readExplicitAccessToken(header, c.req.header('X-Access-Token'));
    const cookieToken = getCookie(c, ACCESS_TOKEN_COOKIE)?.trim() ?? '';
    const token = explicitToken || cookieToken;
    if (!token) {
      throw unauthorized('Missing bearer token');
    }

    let row:
      | {
          id: string;
          email: string;
          name: string;
          avatarId: string | null;
          bodyWeightKg: number | null;
          heightCm: number | null;
          timezone: string;
          weekStartsOn: number;
          subscriptionTier: string;
          primaryMode: string;
          useCasesJson: string[] | null;
          tierAllocationReason: string | null;
          onboardingCompleted: boolean | null;
          wakeTime: string | null;
          sleepTime: string | null;
          workHoursJson: typeof users.$inferSelect.workHoursJson;
          calendarIcsUrl: string | null;
          vacationStart: string | null;
          vacationEnd: string | null;
          acceptedTermsAt: string | null;
          termsVersion: string | null;
          subscriptionCancelAtPeriodEnd: boolean;
          stripeSubscriptionId: string | null;
          paymentProvider: string | null;
          billingCycle: string | null;
          subscriptionCurrentPeriodEnd: string | null;
          tokenValidAfter: string | null;
          createdAt: string;
        }
      | undefined;

    try {
      const { userId, issuedAtMs } = await verifyAccessToken(token);
      [row] = await db.select(USER_SELECT).from(users).where(eq(users.id, userId)).limit(1);
      if (row?.tokenValidAfter) {
        const validAfterMs = Date.parse(row.tokenValidAfter);
        if (Number.isFinite(validAfterMs) && issuedAtMs < validAfterMs) {
          throw unauthorized('Session has been invalidated. Please sign in again.');
        }
      }
    } catch {
      const clerkSecret =
        (typeof c.env?.CLERK_SECRET_KEY === 'string' && c.env.CLERK_SECRET_KEY) ||
        config.clerk.secretKey;

      if (!clerkSecret) {
        throw unauthorized('Invalid or expired access token');
      }

      try {
        const verified = await verifyToken(token, { secretKey: clerkSecret });
        const clerkUserId = verified.sub;
        if (!clerkUserId) {
          throw unauthorized('Invalid Clerk session token');
        }
        row = await findOrProvisionClerkUser(db, clerkUserId, clerkSecret);
        if (row?.tokenValidAfter) {
          const issuedAtMs = typeof verified.iat === 'number' ? verified.iat * 1000 : 0;
          if (issuedAtMs < Date.parse(row.tokenValidAfter))
            throw unauthorized('Session has been invalidated. Please sign in again.');
        }
      } catch {
        throw unauthorized('Invalid or expired access token');
      }
    }

    if (!row) {
      throw unauthorized('Account no longer exists');
    }

    // Automatically finalize cancel-at-period-end subscriptions once the paid period has elapsed.
    if (
      row.subscriptionCancelAtPeriodEnd &&
      row.subscriptionCurrentPeriodEnd &&
      normalizeTier(row.subscriptionTier) !== 'free'
    ) {
      const endMs = Date.parse(row.subscriptionCurrentPeriodEnd);
      if (Number.isFinite(endMs) && endMs <= Date.now()) {
        const now = new Date().toISOString();
        await db
          .update(users)
          .set({
            subscriptionTier: 'free',
            stripeSubscriptionId: null,
            flutterwaveSubscriptionId: null,
            subscriptionCancelAtPeriodEnd: false,
            subscriptionCurrentPeriodEnd: null,
            subscriptionUpdatedAt: now,
            updatedAt: now,
          })
          .where(eq(users.id, row.id));
        row = {
          ...row,
          subscriptionTier: 'free',
          stripeSubscriptionId: null,
          subscriptionCancelAtPeriodEnd: false,
          subscriptionCurrentPeriodEnd: null,
        };
      }
    }

    c.set('user', {
      ...row,
      avatarId: row.avatarId ?? null,
      bodyWeightKg: row.bodyWeightKg ?? null,
      heightCm: row.heightCm ?? null,
      subscriptionTier: normalizeTier(row.subscriptionTier),
      primaryMode: normalizeMode(row.primaryMode),
      useCases: row.useCasesJson ?? [],
      tierAllocationReason: row.tierAllocationReason ?? null,
      onboardingCompleted: Boolean(row.onboardingCompleted),
      wakeTime: row.wakeTime ?? '06:30',
      sleepTime: row.sleepTime ?? '22:30',
      workHoursJson: row.workHoursJson ?? [],
      calendarIcsUrl: row.calendarIcsUrl ?? null,
      vacationStart: row.vacationStart ?? null,
      vacationEnd: row.vacationEnd ?? null,
      acceptedTermsAt: row.acceptedTermsAt ?? null,
      termsVersion: row.termsVersion ?? null,
      subscriptionCancelAtPeriodEnd: Boolean(row.subscriptionCancelAtPeriodEnd),
      stripeManaged: Boolean(row.stripeSubscriptionId),
      paymentProvider: row.paymentProvider ?? null,
      billingCycle: row.billingCycle ?? null,
      subscriptionCurrentPeriodEnd: row.subscriptionCurrentPeriodEnd ?? null,
      calendarFeedToken: signCalendarFeedToken(row.id),
    });
    await next();
  });
}
