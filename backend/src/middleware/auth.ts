import { eq } from 'drizzle-orm';
import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppDatabase } from '../db/client.js';
import { users } from '../db/schema.js';
import { unauthorized } from '../lib/errors.js';
import { normalizeTier } from '../lib/subscriptions.js';
import { verifyAccessToken } from '../lib/tokens.js';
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

    // The token only proves who the client is; the account may have been
    // deleted or its timezone changed since the token was issued.
    const row = db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        timezone: users.timezone,
        weekStartsOn: users.weekStartsOn,
        subscriptionTier: users.subscriptionTier,
        onboardingCompleted: users.onboardingCompleted,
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
      subscriptionTier: normalizeTier(row.subscriptionTier),
      onboardingCompleted: Boolean(row.onboardingCompleted),
    });
    await next();
  });
}
