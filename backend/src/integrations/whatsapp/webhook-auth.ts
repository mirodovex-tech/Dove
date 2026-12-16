import { createHmac, timingSafeEqual } from 'node:crypto';

/** Verify exact raw bytes, never JSON.stringify(parsedBody). This does not
 * authorize an event's tenant or prevent replay; durable ingestion must do both. */
export function validWhatsAppSignature(
  raw: Uint8Array,
  signature: string | undefined,
  appSecret: string,
): boolean {
  if (!appSecret || !signature || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', appSecret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}
