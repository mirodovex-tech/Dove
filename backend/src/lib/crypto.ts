import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { config } from '../config.js';

const ENC_PREFIX = 'enc:v1:';

let cachedSource = '';
let cachedFieldKey: Buffer | null = null;
let cachedIndexKey: Buffer | null = null;

function getDerivedKeys(): { fieldKey: Buffer; indexKey: Buffer } {
  const source = config.dataEncryptionKey || config.jwtSecret;
  if (cachedFieldKey && cachedIndexKey && cachedSource === source) {
    return { fieldKey: cachedFieldKey, indexKey: cachedIndexKey };
  }
  cachedSource = source;
  cachedFieldKey = Buffer.from(
    hkdfSync('sha256', source, 'dove-at-rest-salt-v1', 'dove-field-aes-256-gcm', 32),
  );
  cachedIndexKey = Buffer.from(
    hkdfSync('sha256', source, 'dove-at-rest-salt-v1', 'dove-blind-index-hmac', 32),
  );
  return { fieldKey: cachedFieldKey, indexKey: cachedIndexKey };
}

/**
 * Encrypts sensitive field values at rest using AES-256-GCM with a random 96-bit IV.
 * Idempotent: values already prefixed with `enc:v1:` are returned as-is.
 */
export function encryptAtRest(plaintext: string): string {
  if (!plaintext) return plaintext;
  if (plaintext.startsWith(ENC_PREFIX)) return plaintext;
  const { fieldKey } = getDerivedKeys();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', fieldKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

/**
 * Decrypts AES-256-GCM field values (`enc:v1:<iv>:<tag>:<ciphertext>`).
 * Backward-compatible: legacy plaintext values without the prefix pass through unchanged.
 */
export function decryptAtRest(stored: string): string {
  if (!stored || !stored.startsWith(ENC_PREFIX)) return stored;
  try {
    const parts = stored.slice(ENC_PREFIX.length).split(':');
    if (parts.length !== 3) throw new Error();
    const [ivText, tagText, ciphertextText] = parts;
    if (parts.some(p => !/^[A-Za-z0-9_-]*$/.test(p))) throw new Error();
    const iv = Buffer.from(ivText, 'base64url'), tag = Buffer.from(tagText, 'base64url'), ciphertext = Buffer.from(ciphertextText, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || [iv, tag, ciphertext].some((bytes, i) => bytes.toString('base64url') !== parts[i])) throw new Error();
    const { fieldKey } = getDerivedKeys();
    const decipher = createDecipheriv('aes-256-gcm', fieldKey, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    // Never confuse failed authentication with an intentionally empty field.
    throw new Error('Protected data authentication failed.');
  }
}

export function isEncryptedAtRest(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(ENC_PREFIX);
}

/** Deterministic keyed HMAC-SHA256 blind index for normalized lookups without plaintext exposure. */
export function hmacBlindIndex(value: string): string {
  const { indexKey } = getDerivedKeys();
  return createHmac('sha256', indexKey).update(value.trim().toLowerCase()).digest('hex');
}


/** Operator key-compatibility canary: derive from the ORIGINAL source, not a fresh key. */
export function fieldKeyCompatibilityCheck(source: string): string {
  if (!source) throw new Error('An explicit encryption source is required.');
  const indexKey = Buffer.from(hkdfSync('sha256', source, 'dove-at-rest-salt-v1', 'dove-blind-index-hmac', 32));
  try { return createHmac('sha256', indexKey).update('dove-field-key-compatibility-v1').digest('hex'); }
  finally { indexKey.fill(0); }
}
export function assertFieldKeyCompatibility(expected: string, source: string): void {
  if (!/^[a-f0-9]{64}$/.test(expected) || !timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(fieldKeyCompatibilityCheck(source), 'hex'))) throw new Error('Encryption source compatibility check failed.');
}
