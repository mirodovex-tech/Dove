import { randomUUID } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { config } from '../config.js';
import { unauthorized } from '../lib/errors.js';
import type { AppDatabase } from '../db/client.js';
import { refreshTokens, type RefreshTokenRow } from '../db/schema.js';
import { generateRefreshToken, hashRefreshToken, signAccessToken } from '../lib/tokens.js';

export type TokenPair = {
  /** Short-lived JWT for the `Authorization` header. */
  accessToken: string;
  /** Long-lived opaque token used to get the next access token. */
  refreshToken: string;
};

const MS_PER_DAY = 86_400_000;

function newRefreshTokenRow(userId: string, tokenHash: string, userAgent?: string) {
  const now = new Date();
  return {
    id: randomUUID(),
    userId,
    tokenHash,
    expiresAt: new Date(now.getTime() + config.refreshTokenTtlDays * MS_PER_DAY).toISOString(),
    revokedAt: null,
    replacedById: null,
    userAgent: userAgent ?? null,
    createdAt: now.toISOString(),
  };
}

/** Starts a new session: stores a refresh token and issues an access token. */
export async function createSession(
  db: AppDatabase,
  userId: string,
  userAgent?: string,
): Promise<TokenPair> {
  const { raw, hash } = generateRefreshToken();
  await db.insert(refreshTokens).values(newRefreshTokenRow(userId, hash, userAgent));

  return { accessToken: await signAccessToken(userId), refreshToken: raw };
}

/** Looks up the session for a raw refresh token, revoked or not. */
export async function findSession(
  db: AppDatabase,
  rawToken: string,
): Promise<RefreshTokenRow | undefined> {
  const [row] = await db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, hashRefreshToken(rawToken)))
    .limit(1);
  return row;
}

/**
 * Swaps a valid refresh token for a fresh pair and revokes the old one.
 * Rotation means a stolen refresh token is only useful until the real client
 * next refreshes.
 */
export async function rotateSession(
  db: AppDatabase,
  session: RefreshTokenRow,
  userAgent?: string,
): Promise<TokenPair> {
  const { raw, hash } = generateRefreshToken();
  const next = newRefreshTokenRow(session.userId, hash, userAgent);

  await db.transaction(async (tx) => {
    const now = new Date().toISOString();
    const [consumed] = await tx
      .update(refreshTokens)
      .set({ revokedAt: now, replacedById: next.id })
      .where(
        and(
          eq(refreshTokens.id, session.id),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, now),
        ),
      )
      .returning({ id: refreshTokens.id });
    if (!consumed) throw unauthorized('Refresh token is no longer valid', 'INVALID_REFRESH_TOKEN');
    await tx.insert(refreshTokens).values(next);
  });

  return { accessToken: await signAccessToken(session.userId), refreshToken: raw };
}

export async function revokeSession(db: AppDatabase, sessionId: string): Promise<void> {
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date().toISOString() })
    .where(eq(refreshTokens.id, sessionId));
}

/** Signs a user out everywhere by revoking all of their active sessions. */
export async function revokeAllSessions(db: AppDatabase, userId: string): Promise<void> {
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date().toISOString() })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
}
