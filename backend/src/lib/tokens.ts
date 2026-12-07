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
  return new SignJWT({ iatMs: Date.now() })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(config.accessTokenTtl)
    .sign(secret);
}

/** Verifies signature, issuer, audience and expiry. Throws if any check fails. */
export async function verifyAccessToken(
  token: string,
): Promise<{ userId: string; issuedAtMs: number }> {
  const { payload } = await jwtVerify(token, secret, { issuer: ISSUER, audience: AUDIENCE });
  if (typeof payload.sub !== 'string' || payload.sub === '') {
    throw new Error('Access token has no subject');
  }
  const issuedAtMs =
    typeof payload.iatMs === 'number' && Number.isFinite(payload.iatMs)
      ? payload.iatMs
      : typeof payload.iat === 'number'
        ? payload.iat * 1000
        : 0;
  return { userId: payload.sub, issuedAtMs };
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

/** Signed token for CAN-SPAM / RFC 8058 one-click email unsubscribe links. */
export function signUnsubscribeToken(email: string): string {
  const normalized = email.trim().toLowerCase();
  const payload = Buffer.from(normalized, 'utf8').toString('base64url');
  const sig = createHmac('sha256', config.jwtSecret)
    .update(`unsub:${normalized}`)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyUnsubscribeToken(token: string): string | null {
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  let normalized: string;
  try {
    normalized = Buffer.from(payload, 'base64url').toString('utf8').trim().toLowerCase();
  } catch {
    return null;
  }
  if (!normalized || !normalized.includes('@')) return null;
  const expected = createHmac('sha256', config.jwtSecret)
    .update(`unsub:${normalized}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return normalized;
}
