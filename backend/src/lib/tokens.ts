import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { config } from '../config.js';

const secret = new TextEncoder().encode(config.jwtSecret);
const ISSUER = 'habit-tracker';
const AUDIENCE = 'habit-tracker-api';

/**
 * Access tokens are short-lived, signed JWTs. They carry no personal data:
 * just the user id as the `sub` claim.
 */
export async function signAccessToken(userId: string): Promise<string> {
  return new SignJWT()
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(config.accessTokenTtl)
    .sign(secret);
}

/** Verifies signature, issuer, audience and expiry. Throws if any check fails. */
export async function verifyAccessToken(token: string): Promise<{ userId: string }> {
  const { payload } = await jwtVerify(token, secret, { issuer: ISSUER, audience: AUDIENCE });
  if (typeof payload.sub !== 'string' || payload.sub === '') {
    throw new Error('Access token has no subject');
  }
  return { userId: payload.sub };
}

/**
 * Refresh tokens are long-lived, opaque random strings. Only their SHA-256 hash
 * is stored, so a leaked database cannot be used to impersonate anyone.
 */
export function generateRefreshToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString('base64url');
  return { raw, hash: hashRefreshToken(raw) };
}

export function hashRefreshToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/** Read-only token for subscribing to `/api/v1/calendar/feed.ics?token=...`. */
export function signCalendarFeedToken(userId: string): string {
  const sig = createHmac('sha256', config.jwtSecret).update(`ics:${userId}`).digest('base64url');
  return `${userId}.${sig}`;
}

export function verifyCalendarFeedToken(token: string): string | null {
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const userId = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = createHmac('sha256', config.jwtSecret)
    .update(`ics:${userId}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return userId;
}
