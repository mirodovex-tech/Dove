import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { config } from '../config.js';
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
  db.insert(refreshTokens).values(newRefreshTokenRow(userId, hash, userAgent)).run();

  return { accessToken: await signAccessToken(userId), refreshToken: raw };
}

/** Looks up the session for a raw refresh token, revoked or not. */
export function findSession(db: AppDatabase, rawToken: string): RefreshTokenRow | undefined {
  return db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, hashRefreshToken(rawToken)))
    .get();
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

  db.transaction((tx) => {
    tx.update(refreshTokens)
      .set({ revokedAt: new Date().toISOString(), replacedById: next.id })
      .where(eq(refreshTokens.id, session.id))
      .run();
    tx.insert(refreshTokens).values(next).run();
  });

  return { accessToken: await signAccessToken(session.userId), refreshToken: raw };
}

export function revokeSession(db: AppDatabase, sessionId: string): void {
  db.update(refreshTokens)
    .set({ revokedAt: new Date().toISOString() })
    .where(eq(refreshTokens.id, sessionId))
    .run();
}

/** Signs a user out everywhere by revoking all of their active sessions. */
export function revokeAllSessions(db: AppDatabase, userId: string): void {
  db.update(refreshTokens)
    .set({ revokedAt: new Date().toISOString() })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)))
    .run();
}
