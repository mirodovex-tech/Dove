import { beforeEach, describe, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  createTestApp,
  registerTestUser,
  request,
  type TestApp,
  type TestSession,
} from './helpers.js';
import type { AppDatabase } from '../src/db/client.js';
import { users, whatsAppBusinessConnections as connections } from '../src/db/schema.js';
import {
  verifyTestAssetAccess,
  type WhatsAppTestOptions,
} from '../src/integrations/whatsapp/test-provider.js';
const approve = { approveReceiveOnly: true, phoneNumberId: '200', wabaId: '100' };
let options: WhatsAppTestOptions,
  app: TestApp,
  db: AppDatabase,
  owner: TestSession,
  other: TestSession;
let fake: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  fake = vi.fn(
    async (input: URL) =>
      new Response(
        JSON.stringify(
          input.pathname.endsWith('/debug_token')
            ? {
                data: {
                  is_valid: true,
                  app_id: '300',
                  scopes: ['whatsapp_business_management'],
                  expires_at: Math.floor(Date.now() / 1000) + 3600,
                },
              }
            : { data: [{ id: '200' }] },
        ),
        { headers: { 'content-type': 'application/json' } },
      ),
  );
  options = {
    enabled: true,
    receiveReady: true,
    appId: '300',
    appSecret: 'synthetic-app-secret',
    phoneNumberId: '200',
    wabaId: '100',
    accessToken: 'synthetic-token',
    graphVersion: 'v99.0',
    fetchImpl: fake as unknown as typeof fetch,
  };
  const setup = await createTestApp({ whatsAppTestOptions: options });
  app = setup.app;
  db = setup.db;
  owner = await registerTestUser(app);
  other = await registerTestUser(app, { email: 'other-test-owner@example.com' });
  options.ownerUserId = owner.user.id;
  await db.update(users).set({ subscriptionTier: 'mid' }).where(eq(users.id, owner.user.id));
});
const connect = (token: string, body: unknown = approve) =>
  request(app, '/api/v1/whatsapp/connect', { method: 'POST', token, body });
describe('operator-pinned receive-only test connection', () => {
  it('requires signed-in auth and exact pinned server ID', async () => {
    expect(
      (await request(app, '/api/v1/whatsapp/connect', { method: 'POST', body: approve })).status,
    ).toBe(401);
    expect((await connect(other.token)).status).toBe(403);
    expect(fake).not.toHaveBeenCalled();
  });
  it('requires exact explicit approval and never accepts client tokens or owner IDs', async () => {
    for (const body of [
      { ...approve, approveReceiveOnly: false },
      { ...approve, phoneNumberId: '999' },
      { ...approve, ownerId: other.user.id },
      { ...approve, accessToken: 'not-accepted' },
    ])
      expect((await connect(owner.token, body)).status).toBe(400);
    expect(fake).not.toHaveBeenCalled();
  });
  it('enforces Free tier without Meta calls', async () => {
    await db.update(users).set({ subscriptionTier: 'free' }).where(eq(users.id, owner.user.id));
    expect((await connect(owner.token)).status).toBe(403);
    expect(fake).not.toHaveBeenCalled();
  });
  it('requires complete operator config and intake readiness', async () => {
    options.receiveReady = false;
    expect((await connect(owner.token)).status).toBe(503);
    options.receiveReady = true;
    options.graphVersion = undefined;
    expect((await connect(owner.token)).status).toBe(503);
    expect(fake).not.toHaveBeenCalled();
  });
  it('verifies app and WABA/phone access using only read calls then saves exact ownership', async () => {
    const result = await connect(owner.token);
    expect(result.status).toBe(200);
    expect(result.body.sendingEnabled).toBe(false);
    expect(fake).toHaveBeenCalledTimes(2);
    for (const [url, init] of fake.mock.calls as unknown as Array<[URL, RequestInit]>) {
      expect(url.origin).toBe('https://graph.facebook.com');
      expect(init.method).toBe('GET');
      expect(init.redirect).toBe('error');
    }
    const [row] = await db.select().from(connections);
    expect(row.userId).toBe(owner.user.id);
    expect(row.phoneNumberId).toBe('200');
    expect(row.approvedAt).toBeTruthy();
    expect(new Date(row.expiresAt!).getTime() - Date.now()).toBeLessThan(3600000);
    const status = await request(app, '/api/v1/whatsapp/status', { token: owner.token });
    expect(status.body.state).toBe('test_receive_only');
    expect(status.body.connected).toBe(true);
    expect(status.body.schedulingEnabled).toBe(false);
    expect(JSON.stringify(status.body)).not.toContain('synthetic-token');
    expect(JSON.stringify(status.body)).not.toContain('synthetic-app-secret');
  });
  it('hides configured assets and receipt details from other users', async () => {
    await connect(owner.token);
    const status = await request(app, '/api/v1/whatsapp/status', { token: other.token });
    expect(status.body.connected).toBe(false);
    expect(status.body.testSetup.assets).toBeNull();
    expect(status.body.testSetup.connections).toEqual([]);
    expect(status.body.testSetup.userId).toBe(other.user.id);
  });
  it('does not steal assets already bound to another owner', async () => {
    await db.insert(connections).values({
      id: randomUUID(),
      userId: other.user.id,
      wabaId: '100',
      phoneNumberId: '200',
      status: 'active',
      approvedAt: new Date().toISOString(),
      expiresAt: '2099-01-01T00:00:00Z',
      createdAt: new Date().toISOString(),
    });
    expect((await connect(owner.token)).status).toBe(409);
    expect((await db.select().from(connections))[0].userId).toBe(other.user.id);
  });
  it('enforces number slots transactionally', async () => {
    await db.insert(connections).values({
      id: randomUUID(),
      userId: owner.user.id,
      wabaId: '101',
      phoneNumberId: '201',
      status: 'active',
      expiresAt: '2099-01-01T00:00:00Z',
      createdAt: new Date().toISOString(),
    });
    expect((await connect(owner.token)).status).toBe(403);
    expect((await db.select().from(connections)).length).toBe(1);
  });
  it('bounds verification attempts', async () => {
    expect((await connect(owner.token)).status).toBe(200);
    expect((await connect(owner.token)).status).toBe(429);
    expect(fake).toHaveBeenCalledTimes(2);
  });
  it('allows only owner disconnect even after downgrade and operator disablement', async () => {
    await connect(owner.token);
    await db.update(users).set({ subscriptionTier: 'free' }).where(eq(users.id, owner.user.id));
    options.enabled = false;
    expect(
      (
        await request(app, '/api/v1/whatsapp/disconnect', {
          method: 'POST',
          token: other.token,
          body: {},
        })
      ).status,
    ).toBe(200);
    expect((await db.select().from(connections))[0].status).toBe('active');
    expect(
      (
        await request(app, '/api/v1/whatsapp/disconnect', {
          method: 'POST',
          token: owner.token,
          body: {},
        })
      ).status,
    ).toBe(200);
    expect((await db.select().from(connections))[0].status).toBe('revoked');
  });
  it('does not resurrect an approval revoked while Meta verification is in flight', async () => {
    const original = options.fetchImpl!;
    let revoked = false;
    options.fetchImpl = (async (input: URL, init: RequestInit) => {
      if (!revoked) {
        revoked = true;
        expect(
          (
            await request(app, '/api/v1/whatsapp/disconnect', {
              method: 'POST',
              token: owner.token,
              body: {},
            })
          ).status,
        ).toBe(200);
      }
      return original(input, init);
    }) as typeof fetch;
    const response = await connect(owner.token);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('WHATSAPP_APPROVAL_REVOKED');
    expect((await db.select().from(connections))[0].status).toBe('revoked');
  });
  it('reports expired authorization as disconnected', async () => {
    await connect(owner.token);
    await db.update(connections).set({ expiresAt: '2020-01-01T00:00:00Z' });
    const status = await request(app, '/api/v1/whatsapp/status', { token: owner.token });
    expect(status.body.connected).toBe(false);
    expect(status.body.testSetup.connections[0].status).toBe('expired');
  });
});
describe('Meta read-only access checks fail closed', () => {
  it('rejects invalid tokens, wrong apps, missing scopes, expiry and mismatched phone assets', async () => {
    const base = {
      is_valid: true,
      app_id: '300',
      scopes: ['whatsapp_business_management'],
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    };
    for (const data of [
      { ...base, is_valid: false },
      { ...base, app_id: '999' },
      { ...base, scopes: [] },
      { ...base, expires_at: 1 },
      { ...base, expires_at: 'bad' },
    ]) {
      options.fetchImpl = vi.fn(
        async () => new Response(JSON.stringify({ data })),
      ) as unknown as typeof fetch;
      await expect(verifyTestAssetAccess(options)).rejects.toMatchObject({ status: 403 });
    }
    options.fetchImpl = vi.fn(
      async (input: URL) =>
        new Response(
          JSON.stringify(
            input.pathname.endsWith('/debug_token') ? { data: base } : { data: [{ id: '999' }] },
          ),
        ),
    ) as unknown as typeof fetch;
    await expect(verifyTestAssetAccess(options)).rejects.toMatchObject({
      code: 'WHATSAPP_META_ASSET_MISMATCH',
    });
  });
  it('bounds authorization to at most 24 hours', async () => {
    options.fetchImpl = vi.fn(
      async (input: URL) =>
        new Response(
          JSON.stringify(
            input.pathname.endsWith('/debug_token')
              ? {
                  data: {
                    is_valid: true,
                    app_id: '300',
                    scopes: ['whatsapp_business_management'],
                    expires_at: 0,
                  },
                }
              : { data: [{ id: '200' }] },
          ),
        ),
    ) as unknown as typeof fetch;
    const now = Date.now();
    expect((await verifyTestAssetAccess(options, now)).getTime()).toBe(now + 86400000);
  });
  it('sanitizes provider exceptions and oversized responses', async () => {
    options.fetchImpl = vi.fn(async () => {
      throw Error('synthetic-token private-network-info');
    }) as unknown as typeof fetch;
    await expect(verifyTestAssetAccess(options)).rejects.toMatchObject({
      code: 'WHATSAPP_META_VERIFICATION_FAILED',
    });
    options.fetchImpl = vi.fn(
      async () => new Response('x'.repeat(131073)),
    ) as unknown as typeof fetch;
    await expect(verifyTestAssetAccess(options)).rejects.toMatchObject({
      code: 'WHATSAPP_META_VERIFICATION_FAILED',
    });
  });
});
