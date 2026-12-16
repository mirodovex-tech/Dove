import { createHmac } from 'node:crypto';
import { AppError } from '../../lib/errors.js';
export type WhatsAppTestOptions = {
  enabled: boolean;
  receiveReady?: boolean;
  ownerUserId?: string;
  appId?: string;
  appSecret?: string;
  phoneNumberId?: string;
  wabaId?: string;
  accessToken?: string;
  graphVersion?: string;
  fetchImpl?: typeof fetch;
};
export function testOptionsFromEnvironment(): WhatsAppTestOptions {
  return {
    enabled: process.env.WHATSAPP_TEST_CONNECTION_ENABLED === 'true',
    receiveReady:
      process.env.WHATSAPP_WEBHOOK_VERIFICATION_ENABLED === 'true' &&
      process.env.WHATSAPP_WEBHOOK_INTAKE_ENABLED === 'true' &&
      process.env.WHATSAPP_INBOX_RETENTION_ENABLED === 'true' &&
      /^[A-Za-z0-9_-]{32,256}$/.test(process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? ''),
    ownerUserId: process.env.WHATSAPP_TEST_OWNER_USER_ID,
    appId: process.env.WHATSAPP_META_APP_ID,
    appSecret: process.env.WHATSAPP_APP_SECRET,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    wabaId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID,
    accessToken: process.env.WHATSAPP_TEST_ACCESS_TOKEN,
    graphVersion: process.env.WHATSAPP_GRAPH_API_VERSION,
  };
}
export function missingTestSettings(o: WhatsAppTestOptions) {
  const missing: string[] = [];
  for (const key of [
    'ownerUserId',
    'appId',
    'appSecret',
    'phoneNumberId',
    'wabaId',
    'accessToken',
    'graphVersion',
  ] as const)
    if (!o[key]?.trim()) missing.push(key);
  if (o.appId && !/^\d{1,32}$/.test(o.appId)) missing.push('valid appId');
  if (o.phoneNumberId && !/^\d{1,32}$/.test(o.phoneNumberId)) missing.push('valid phoneNumberId');
  if (o.wabaId && !/^\d{1,32}$/.test(o.wabaId)) missing.push('valid wabaId');
  if (o.graphVersion && !/^v\d{1,3}\.0$/.test(o.graphVersion)) missing.push('valid graphVersion');
  return missing;
}
/** Read-only Meta checks. Fixed origin, no redirects, bounded responses/timeouts.
 * Never register a number, subscribe the app, send, or put provider errors in logs.
 * Explicit Graph version is required from operator's dashboard; no guessed version.
 */
export async function verifyTestAssetAccess(
  o: WhatsAppTestOptions,
  now = Date.now(),
): Promise<Date> {
  if (missingTestSettings(o).length)
    throw new AppError(
      503,
      'WHATSAPP_TEST_SETUP_REQUIRED',
      'Test connection settings are incomplete.',
    );
  const fetchImpl = o.fetchImpl ?? fetch;
  async function get(path: string, authorization: string, params: Record<string, string>) {
    const url = new URL(`https://graph.facebook.com/${o.graphVersion}/${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${authorization}` },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw Error();
      const reader = res.body?.getReader();
      if (!reader) throw Error();
      const chunks: Uint8Array[] = [];
      let total = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > 131072) throw Error();
          chunks.push(value);
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
    } catch {
      throw new AppError(
        502,
        'WHATSAPP_META_VERIFICATION_FAILED',
        'Meta access verification failed. Check the test token, permissions, app and asset IDs in server settings.',
      );
    }
  }
  const debug = await get('debug_token', `${o.appId}|${o.appSecret}`, {
    input_token: o.accessToken!,
  });
  const data = debug.data as Record<string, unknown> | undefined;
  if (
    !data ||
    data.is_valid !== true ||
    String(data.app_id) !== o.appId ||
    !Array.isArray(data.scopes) ||
    !data.scopes.includes('whatsapp_business_management')
  )
    throw new AppError(
      403,
      'WHATSAPP_META_ACCESS_DENIED',
      'The test token is not valid for the configured Meta app and management permission.',
    );
  let expiry = now + 24 * 60 * 60 * 1000; // short receive-only test authorization; no permanent grant
  for (const key of ['expires_at', 'data_access_expires_at']) {
    const value = data[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0))
      throw new AppError(403, 'WHATSAPP_META_ACCESS_DENIED', 'Meta returned invalid token expiry.');
    if (typeof value === 'number' && value !== 0) expiry = Math.min(expiry, value * 1000);
  }
  if (expiry <= now + 60000)
    throw new AppError(
      403,
      'WHATSAPP_META_TOKEN_EXPIRING',
      'Generate a fresh test token directly into server settings before connecting.',
    );
  const proof = createHmac('sha256', o.appSecret!).update(o.accessToken!).digest('hex');
  const phones = await get(`${o.wabaId}/phone_numbers`, o.accessToken!, {
    fields: 'id',
    limit: '100',
    appsecret_proof: proof,
  });
  if (
    !Array.isArray(phones.data) ||
    !phones.data.some(
      (row) => row && typeof row === 'object' && 'id' in row && String(row.id) === o.phoneNumberId,
    )
  )
    throw new AppError(
      403,
      'WHATSAPP_META_ASSET_MISMATCH',
      'The configured test phone asset was not found in that WhatsApp Business Account.',
    );
  return new Date(expiry);
}
