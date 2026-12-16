import { createHash, randomUUID } from 'node:crypto';
import { and, eq, gt, lte } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import {
  whatsAppBusinessConnections as connections,
  whatsAppWebhookInbox as inbox,
} from '../../db/schema.js';
import { validWhatsAppSignature } from './webhook-auth.js';

const assetId = z.string().regex(/^\d{1,32}$/);
const eventId = z.string().min(1).max(512);
const timestamp = z.string().regex(/^\d{1,16}$/);
const message = z
  .object({
    id: eventId,
    timestamp,
    from: z.string().min(1).max(32),
    type: z.string().min(1).max(64),
  })
  .passthrough();
const status = z
  .object({
    id: eventId,
    timestamp,
    status: z.string().min(1).max(64),
    recipient_id: z.string().min(1).max(32),
  })
  .passthrough();
const value = z
  .object({
    metadata: z.object({ phone_number_id: assetId }).passthrough(),
    messages: z.array(message).min(1).max(100).optional(),
    statuses: z.array(status).min(1).max(100).optional(),
  })
  .passthrough()
  .refine((v) => !!v.messages?.length || !!v.statuses?.length);
const envelope = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z
    .array(
      z.object({
        id: assetId,
        changes: z
          .array(z.object({ field: z.literal('messages'), value }))
          .min(1)
          .max(100),
      }),
    )
    .min(1)
    .max(100),
});
export class WhatsAppInboxError extends Error {
  constructor(readonly code: 'INVALID_SIGNATURE' | 'INVALID_PAYLOAD' | 'UNKNOWN_CONNECTION') {
    super(code);
  }
}
/** Internal service behind explicit public-webhook intake gates. Authenticates raw bytes,
 * derives owner only from locked server records, and commits the full batch or
 * nothing. Incoming content is quarantined data, never an instruction/AI trigger.
 * No assets can be connected through this helper. Caller supplies no owner ID.
 * Requires approved local migration; never runs a migration itself. */
export async function quarantineWhatsAppWebhook(
  db: AppDatabase,
  input: { raw: Uint8Array; signature?: string; appSecret: string },
  now = new Date(),
) {
  if (input.raw.byteLength > 100 * 1024) throw new WhatsAppInboxError('INVALID_PAYLOAD');
  if (!validWhatsAppSignature(input.raw, input.signature, input.appSecret))
    throw new WhatsAppInboxError('INVALID_SIGNATURE');
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input.raw));
  } catch {
    throw new WhatsAppInboxError('INVALID_PAYLOAD');
  }
  const result = envelope.safeParse(parsed);
  if (!result.success || !Number.isFinite(now.getTime()))
    throw new WhatsAppInboxError('INVALID_PAYLOAD');
  const events = result.data.entry.flatMap((entry) =>
    entry.changes.flatMap((change) => {
      const v = change.value;
      return [
        ...(v.messages ?? []).map((event) => ({
          waba: entry.id,
          phone: v.metadata.phone_number_id,
          kind: 'message' as const,
          event,
        })),
        ...(v.statuses ?? []).map((event) => ({
          waba: entry.id,
          phone: v.metadata.phone_number_id,
          kind: 'status' as const,
          event,
        })),
      ];
    }),
  );
  if (events.length > 100) throw new WhatsAppInboxError('INVALID_PAYLOAD');
  return db.transaction(async (tx) => {
    let inserted = 0;
    // Deterministic lock order avoids reversed multi-connection batch deadlocks.
    const assets = [
      ...new Map(
        events.map((e) => [`${e.waba}:${e.phone}`, { waba: e.waba, phone: e.phone }]),
      ).values(),
    ].sort((a, b) => `${a.waba}:${a.phone}`.localeCompare(`${b.waba}:${b.phone}`));
    const owners = new Map<string, { id: string; userId: string }>();
    for (const asset of assets) {
      const [owner] = await tx
        .select({ id: connections.id, userId: connections.userId })
        .from(connections)
        .where(
          and(
            eq(connections.wabaId, asset.waba),
            eq(connections.phoneNumberId, asset.phone),
            eq(connections.status, 'active'),
            gt(connections.expiresAt, now.toISOString()),
          ),
        )
        .for('share');
      if (!owner) throw new WhatsAppInboxError('UNKNOWN_CONNECTION');
      owners.set(`${asset.waba}:${asset.phone}`, owner);
    }
    for (const item of events) {
      const owner = owners.get(`${item.waba}:${item.phone}`)!;
      // Message IDs dedupe independently of batch layout. Status lifecycle steps
      // remain separate; replay/order never regresses a message state (no worker).
      const identity =
        item.kind === 'message'
          ? ['message', item.event.id]
          : [
              'status',
              item.event.id,
              'status' in item.event ? item.event.status : '',
              item.event.timestamp,
              'recipient_id' in item.event ? item.event.recipient_id : '',
            ];
      const eventKey = createHash('sha256').update(JSON.stringify(identity)).digest('hex');
      const rows = await tx
        .insert(inbox)
        .values({
          id: randomUUID(),
          userId: owner.userId,
          connectionId: owner.id,
          eventKey,
          kind: item.kind,
          payload: JSON.stringify({ kind: item.kind, event: item.event }),
          state: 'quarantined',
          receivedAt: now.toISOString(),
          expiresAt: new Date(now.getTime() + 7 * 86400000).toISOString(),
        })
        .onConflictDoNothing({ target: [inbox.connectionId, inbox.eventKey] })
        .returning({ id: inbox.id });
      inserted += rows.length;
    }
    return { inserted, duplicates: events.length - inserted };
  });
}
/** Internal maintenance primitive. No background process is started; deployment
 * must wire/run retention cleanup before event subscriptions can be enabled. */
export async function purgeExpiredWhatsAppInbox(db: AppDatabase, now = new Date()) {
  if (!Number.isFinite(now.getTime())) throw new Error('Invalid retention timestamp');
  await db.delete(inbox).where(lte(inbox.expiresAt, now.toISOString()));
}
