import { eq } from 'drizzle-orm';
import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppDatabase } from '../db/client.js';
import { users } from '../db/schema.js';
import { unauthorized } from '../lib/errors.js';
import { normalizeMode, normalizeTier } from '../lib/subscriptions.js';
import { signCalendarFeedToken, verifyAccessToken } from '../lib/tokens.js';
import type { AppBindings } from '../types.js';

export const ACCESS_TOKEN_COOKIE = 'dove_access_token';

/**
 * Requires a valid access token (`Authorization: Bearer <token>`,
 * `X-Access-Token`, or `dove_access_token` cookie) and puts the current user
 * on the context as `c.get('user')`.
 */
export function createRequireAuth(db: AppDatabase) {
  return createMiddleware<AppBindings>(async (c, next) => {
    const header = c.req.header('Authorization');
    const bearer = header?.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
    const customHeader = c.req.header('X-Access-Token')?.trim() ?? '';
    const cookieToken = getCookie(c, ACCESS_TOKEN_COOKIE)?.trim() ?? '';
    const token = bearer || customHeader || cookieToken;
    if (!token) {
      throw unauthorized('Missing bearer token');
    }

    let userId: string;
    try {
      ({ userId } = await verifyAccessToken(token));
    } catch {
      throw unauthorized('Invalid or expired access token');
    }

    const row = db
      .select({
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
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .get();

    if (!row) {
      throw unauthorized('Account no longer exists');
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
      calendarFeedToken: signCalendarFeedToken(row.id),
    });
    await next();
  });
}
