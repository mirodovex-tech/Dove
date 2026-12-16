import { beforeEach, describe, it, expect } from 'vitest';
import { createHmac, randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { createTestApp, registerTestUser } from './helpers.js';
import type { AppDatabase } from '../src/db/client.js';
import {
  whatsAppBusinessConnections as connections,
  whatsAppWebhookInbox as inbox,
} from '../src/db/schema.js';
import { createWhatsAppWebhookRoutes } from '../src/routes/whatsapp-webhook.js';
import {
  purgeExpiredWhatsAppInbox,
  quarantineWhatsAppWebhook,
} from '../src/integrations/whatsapp/inbox.js';
const secret = 'synthetic-inbox-signature-key';
const clock = new Date('2026-12-03T10:00:00Z');
const msg = (id = 'wamid.synthetic') => ({
  id,
  from: '260970000000',
  timestamp: '1796292000',
  type: 'text',
  text: { body: 'Synthetic private message' },
});
function entry(waba = '100', phone = '200', messages = [msg()], statuses?: unknown[]) {
  return {
    id: waba,
    changes: [
      {
        field: 'messages',
        value: {
          metadata: { phone_number_id: phone },
          ...(messages.length ? { messages } : {}),
          ...(statuses ? { statuses } : {}),
        },
      },
    ],
  };
}
function signed(entries = [entry()]) {
  const raw = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: entries }));
  return {
    raw,
    signature: 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex'),
    appSecret: secret,
  };
}
let db: AppDatabase, ownerA: string, ownerB: string, connectionA: string;
async function addConnection(
  userId: string,
  wabaId: string,
  phoneNumberId: string,
  status = 'active',
) {
  const id = randomUUID();
  await db.insert(connections).values({
    id,
    userId,
    wabaId,
    phoneNumberId,
    status,
    approvedAt: clock.toISOString(),
    expiresAt: '2099-01-01T00:00:00Z',
    createdAt: clock.toISOString(),
  });
  return id;
}
describe('durable quarantined WhatsApp inbox — isolated database only', () => {
  beforeEach(async () => {
    const setup = await createTestApp();
    db = setup.db;
    ownerA = (await registerTestUser(setup.app)).user.id;
    ownerB = (await registerTestUser(setup.app, { email: 'second-inbox@example.com' })).user.id;
    connectionA = await addConnection(ownerA, '100', '200');
  });
  it('derives ownership from exact server assets and encrypts only the individual event', async () => {
    expect(await quarantineWhatsAppWebhook(db, signed(), clock)).toEqual({
      inserted: 1,
      duplicates: 0,
    });
    const [row] = await db.select().from(inbox);
    expect(row.userId).toBe(ownerA);
    expect(row.connectionId).toBe(connectionA);
    expect(row.state).toBe('quarantined');
    expect(JSON.parse(row.payload).event.text.body).toBe('Synthetic private message');
    expect(row.expiresAt).toBe('2026-12-10T10:00:00.000Z');
    const raw = await db.execute(sql`SELECT payload FROM whatsapp_webhook_inbox`);
    const stored = String((raw as { rows: Array<{ payload: string }> }).rows[0].payload);
    expect(stored.startsWith('enc:v1:')).toBe(true);
    expect(stored).not.toContain('Synthetic private message');
  });
  it('deduplicates retries and differently grouped batches', async () => {
    await quarantineWhatsAppWebhook(db, signed(), clock);
    expect(
      await quarantineWhatsAppWebhook(
        db,
        signed([entry('100', '200', [msg(), msg('wamid.second')])]),
        clock,
      ),
    ).toEqual({ inserted: 1, duplicates: 1 });
    expect((await db.select().from(inbox)).length).toBe(2);
  });
  it('handles concurrent replay without duplicate inserts', async () => {
    const results = await Promise.all([
      quarantineWhatsAppWebhook(db, signed(), clock),
      quarantineWhatsAppWebhook(db, signed(), clock),
    ]);
    expect(results.reduce((sum, r) => sum + r.inserted, 0)).toBe(1);
    expect((await db.select().from(inbox)).length).toBe(1);
  });
  it('stores delivery lifecycle events independently, never acts on text', async () => {
    const statuses = ['read', 'delivered', 'sent'].map((status) => ({
      id: 'wamid.sent',
      timestamp: '1796292000',
      recipient_id: '260970000000',
      status,
    }));
    expect(
      await quarantineWhatsAppWebhook(db, signed([entry('100', '200', [], statuses)]), clock),
    ).toEqual({ inserted: 3, duplicates: 0 });
    expect(
      await quarantineWhatsAppWebhook(
        db,
        signed([entry('100', '200', [], statuses.reverse())]),
        clock,
      ),
    ).toEqual({ inserted: 0, duplicates: 3 });
  });
  it('maps each entry independently and ignores any owner fields in untrusted payloads', async () => {
    await addConnection(ownerB, '101', '201');
    const a = entry();
    Object.assign(a.changes[0].value, { userId: ownerB });
    await quarantineWhatsAppWebhook(db, signed([a, entry('101', '201')]), clock);
    const rows = await db.select().from(inbox);
    expect(rows.map((r) => r.userId).sort()).toEqual([ownerA, ownerB].sort());
  });
  it('rejects unknown or mismatched WABA/phone pairs atomically', async () => {
    await addConnection(ownerB, '101', '201');
    for (const bad of [entry('999', '200'), entry('100', '201'), entry('101', '999')]) {
      await expect(
        quarantineWhatsAppWebhook(db, signed([entry(), bad]), clock),
      ).rejects.toMatchObject({ code: 'UNKNOWN_CONNECTION' });
      expect((await db.select().from(inbox)).length).toBe(0);
    }
  });
  it('rejects revoked or disabled connections', async () => {
    for (const state of ['revoked', 'disabled']) {
      await db.update(connections).set({ status: state }).where(eq(connections.id, connectionA));
      await expect(quarantineWhatsAppWebhook(db, signed(), clock)).rejects.toMatchObject({
        code: 'UNKNOWN_CONNECTION',
      });
    }
  });
  it('rejects events after the receive-only authorization expires', async () => {
    await db.update(connections).set({ expiresAt: '2020-01-01T00:00:00Z' });
    await expect(quarantineWhatsAppWebhook(db, signed(), clock)).rejects.toMatchObject({
      code: 'UNKNOWN_CONNECTION',
    });
    expect((await db.select().from(inbox)).length).toBe(0);
  });
  it('requires authentic exact bytes before accepting data', async () => {
    await expect(
      quarantineWhatsAppWebhook(db, { ...signed(), signature: undefined }, clock),
    ).rejects.toMatchObject({ code: 'INVALID_SIGNATURE' });
    await expect(
      quarantineWhatsAppWebhook(db, { ...signed(), raw: Buffer.from('{}') }, clock),
    ).rejects.toMatchObject({ code: 'INVALID_SIGNATURE' });
    expect((await db.select().from(inbox)).length).toBe(0);
  });
  it('rejects unsupported envelopes, oversized batches and malformed payloads', async () => {
    for (const entries of [
      [],
      [entry('100', '200', [])],
      [
        entry(
          '100',
          '200',
          Array.from({ length: 101 }, (_, i) => msg(String(i))),
        ),
      ],
    ]) {
      await expect(quarantineWhatsAppWebhook(db, signed(entries), clock)).rejects.toMatchObject({
        code: 'INVALID_PAYLOAD',
      });
    }
    const raw = Buffer.from('{');
    const signature = 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex');
    await expect(
      quarantineWhatsAppWebhook(db, { raw, signature, appSecret: secret }, clock),
    ).rejects.toMatchObject({ code: 'INVALID_PAYLOAD' });
    expect((await db.select().from(inbox)).length).toBe(0);
  });
  it('purges only expired rows and cascades removal on disconnect deletion', async () => {
    await quarantineWhatsAppWebhook(db, signed(), clock);
    await purgeExpiredWhatsAppInbox(db, new Date('2026-12-10T09:59:59Z'));
    expect((await db.select().from(inbox)).length).toBe(1);
    await purgeExpiredWhatsAppInbox(db, new Date('2026-12-10T10:00:00Z'));
    expect((await db.select().from(inbox)).length).toBe(0);
    await quarantineWhatsAppWebhook(db, signed(), clock);
    await db.delete(connections).where(eq(connections.id, connectionA));
    expect((await db.select().from(inbox)).length).toBe(0);
  });
  it('enforces connection-owner consistency at the database boundary', async () => {
    await expect(
      db.insert(inbox).values({
        id: randomUUID(),
        userId: ownerB,
        connectionId: connectionA,
        eventKey: 'invalid-owner',
        kind: 'message',
        payload: '{}',
        state: 'quarantined',
        receivedAt: clock.toISOString(),
        expiresAt: clock.toISOString(),
      }),
    ).rejects.toThrow();
  });
  it('HTTP route acknowledges only after durable tenant-bound insertion', async () => {
    const data = signed();
    const app = createWhatsAppWebhookRoutes(
      {
        verificationEnabled: true,
        verifyToken: 'synthetic-long-enough-verification-token',
        appSecret: secret,
        intakeEnabled: true,
        retentionEnabled: true,
      },
      db,
    );
    const send = () =>
      app.request('/', {
        method: 'POST',
        body: data.raw,
        headers: { 'x-hub-signature-256': data.signature },
      });
    expect((await send()).status).toBe(200);
    expect((await db.select().from(inbox)).length).toBe(1);
    expect((await send()).status).toBe(200);
    expect((await db.select().from(inbox)).length).toBe(1);
  });
  it('HTTP route does not acknowledge or store unknown businesses', async () => {
    const data = signed([entry('999', '888')]);
    const app = createWhatsAppWebhookRoutes(
      { verificationEnabled: true, appSecret: secret, intakeEnabled: true, retentionEnabled: true },
      db,
    );
    const response = await app.request('/', {
      method: 'POST',
      body: data.raw,
      headers: { 'x-hub-signature-256': data.signature },
    });
    expect(response.status).toBe(503);
    expect(await response.text()).toBe('{"error":"WHATSAPP_EVENT_NOT_ACCEPTED"}');
    expect((await db.select().from(inbox)).length).toBe(0);
  });
  it('HTTP intake requires both independent rollout gates', async () => {
    const data = signed();
    for (const flags of [
      { intakeEnabled: false, retentionEnabled: true },
      { intakeEnabled: true, retentionEnabled: false },
    ]) {
      const app = createWhatsAppWebhookRoutes(
        { verificationEnabled: true, appSecret: secret, ...flags },
        db,
      );
      expect(
        (
          await app.request('/', {
            method: 'POST',
            body: data.raw,
            headers: { 'x-hub-signature-256': data.signature },
          })
        ).status,
      ).toBe(503);
    }
    expect((await db.select().from(inbox)).length).toBe(0);
  });
  it('HTTP route sanitizes storage failures without acknowledging an event', async () => {
    const data = signed();
    const broken = {
      transaction: async () => {
        throw new Error('private SQL payload must not escape');
      },
    } as unknown as AppDatabase;
    const app = createWhatsAppWebhookRoutes(
      { verificationEnabled: true, appSecret: secret, intakeEnabled: true, retentionEnabled: true },
      broken,
    );
    const response = await app.request('/', {
      method: 'POST',
      body: data.raw,
      headers: { 'x-hub-signature-256': data.signature },
    });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('private');
  });
  it('enforces unique server phone ownership', async () => {
    await expect(addConnection(ownerB, '101', '200')).rejects.toThrow();
  });
});
