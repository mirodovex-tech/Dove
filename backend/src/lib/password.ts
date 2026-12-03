import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const ALGORITHM = 'scrypt';

/**
 * Hashes a password with scrypt (built into Node, so no native dependency).
 * The salt is random per password and stored alongside the hash, in the format
 * `scrypt$<salt>$<key>`.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const key = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
  return `${ALGORITHM}$${salt}$${key.toString('hex')}`;
}

/** Compares a password against a stored hash in constant time. */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [algorithm, salt, keyHex] = storedHash.split('$');
  if (algorithm !== ALGORITHM || !salt || !keyHex) return false;

  const expected = Buffer.from(keyHex, 'hex');
  const actual = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
  if (actual.length !== expected.length) return false;

  return timingSafeEqual(actual, expected);
}

/**
 * A hash of a value nobody knows. Verifying against it when an account does not
 * exist makes "unknown email" take about as long as "wrong password", which
 * keeps attackers from discovering which emails are registered.
 */
export const DUMMY_PASSWORD_HASH = `${ALGORITHM}$${'0'.repeat(32)}$${'0'.repeat(KEY_LENGTH * 2)}`;
