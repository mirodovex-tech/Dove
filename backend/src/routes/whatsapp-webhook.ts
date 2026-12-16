import { createHash, timingSafeEqual } from 'node:crypto';
import { OpenAPIHono } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import type { AppBindings } from '../types.js';
import type { AppDatabase } from '../db/client.js';
import { validWhatsAppSignature } from '../integrations/whatsapp/webhook-auth.js';
import { quarantineWhatsAppWebhook, WhatsAppInboxError } from '../integrations/whatsapp/inbox.js';
export { validWhatsAppSignature } from '../integrations/whatsapp/webhook-auth.js';

export type WhatsAppWebhookOptions = {
  verificationEnabled: boolean;
  verifyToken?: string;
  appSecret?: string;
  intakeEnabled?: boolean;
  retentionEnabled?: boolean;
};
function equalSecret(left: string, right: string): boolean {
  return timingSafeEqual(
    createHash('sha256').update(left).digest(),
    createHash('sha256').update(right).digest(),
  );
}
/** Public Meta transport endpoint, not a user-authenticated messaging endpoint.
 * Handshake and quarantined intake are independently opt-in. Events are only
 * acknowledged after a durable, tenant-bound transaction commits. Never ack/drop.
 * No payload, query string, token, signature or secret may be logged here. */
export function createWhatsAppWebhookRoutes(
  options: WhatsAppWebhookOptions = {
    verificationEnabled: process.env.WHATSAPP_WEBHOOK_VERIFICATION_ENABLED === 'true',
    verifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
    appSecret: process.env.WHATSAPP_APP_SECRET,
    intakeEnabled: process.env.WHATSAPP_WEBHOOK_INTAKE_ENABLED === 'true',
    retentionEnabled: process.env.WHATSAPP_INBOX_RETENTION_ENABLED === 'true',
  },
  db?: AppDatabase,
) {
  const app = new OpenAPIHono<AppBindings>();
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.use('*', bodyLimit({ maxSize: 100 * 1024 }));
  app.get('/', (c) => {
    const token = options.verifyToken;
    if (!options.verificationEnabled || !token || !/^[A-Za-z0-9_-]{32,256}$/.test(token)) {
      return c.json({ error: 'WHATSAPP_WEBHOOK_NOT_CONFIGURED' }, 503);
    }
    const query = new URL(c.req.url).searchParams;
    const mode = query.get('hub.mode');
    const supplied = query.get('hub.verify_token') ?? '';
    const challenge = query.get('hub.challenge') ?? '';
    if (
      ['hub.mode', 'hub.verify_token', 'hub.challenge'].some(
        (key) => query.getAll(key).length !== 1,
      ) ||
      mode !== 'subscribe' ||
      supplied.length > 256 ||
      !equalSecret(supplied, token) ||
      !/^\d{1,128}$/.test(challenge)
    ) {
      return c.json({ error: 'WHATSAPP_WEBHOOK_VERIFICATION_FAILED' }, 403);
    }
    return c.text(challenge, 200);
  });
  app.post('/', async (c) => {
    if (!options.verificationEnabled || !options.appSecret) {
      return c.json({ error: 'WHATSAPP_WEBHOOK_NOT_CONFIGURED' }, 503);
    }
    const raw = new Uint8Array(await c.req.arrayBuffer());
    if (!validWhatsAppSignature(raw, c.req.header('x-hub-signature-256'), options.appSecret)) {
      return c.json({ error: 'WHATSAPP_WEBHOOK_INVALID_SIGNATURE' }, 401);
    }
    if (!options.intakeEnabled || !options.retentionEnabled || !db) {
      return c.json({ error: 'WHATSAPP_EVENT_INGESTION_NOT_READY' }, 503);
    }
    try {
      await quarantineWhatsAppWebhook(db, {
        raw,
        signature: c.req.header('x-hub-signature-256'),
        appSecret: options.appSecret,
      });
      return c.json({ received: true }, 200);
    } catch (error) {
      // No exception details/payloads can escape through global SQL-error logs.
      if (error instanceof WhatsAppInboxError && error.code === 'INVALID_PAYLOAD') {
        return c.json({ error: 'WHATSAPP_WEBHOOK_INVALID_PAYLOAD' }, 400);
      }
      if (error instanceof WhatsAppInboxError && error.code === 'INVALID_SIGNATURE') {
        return c.json({ error: 'WHATSAPP_WEBHOOK_INVALID_SIGNATURE' }, 401);
      }
      return c.json({ error: 'WHATSAPP_EVENT_NOT_ACCEPTED' }, 503);
    }
  });
  return app;
}
