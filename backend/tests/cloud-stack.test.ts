import { describe, expect, it, vi } from 'vitest';
import { createTestApp, registerTestUser, request } from './helpers.js';
import { sendWelcomeEmail } from '../src/integrations/email/resend.js';

function createMemoryR2Bucket() {
  const store = new Map<
    string,
    { body: Uint8Array; httpMetadata?: { contentType?: string } }
  >();
  return {
    async put(
      key: string,
      value: ArrayBuffer | Uint8Array | string,
      opts?: { httpMetadata?: { contentType?: string } },
    ) {
      const bytes =
        typeof value === 'string'
          ? new TextEncoder().encode(value)
          : value instanceof Uint8Array
            ? value
            : new Uint8Array(value);
      store.set(key, { body: bytes, httpMetadata: opts?.httpMetadata });
      return { key };
    },
    async get(key: string) {
      const item = store.get(key);
      if (!item) return null;
      return {
        key,
        httpMetadata: item.httpMetadata,
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(item.body);
            controller.close();
          },
        }),
      };
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

describe('Cloudflare + Neon + Clerk + Resend + R2 stack endpoints', () => {
  it('reports live stack capabilities on GET /api/v1/system/stack and /api/v1/auth/config', async () => {
    const { app } = await createTestApp();

    const stack = await request(app, '/api/v1/system/stack');
    expect(stack.status).toBe(200);
    expect(stack.body).toMatchObject({
      hosting: { runtime: 'node' },
      database: { connected: true },
      auth: { provider: 'jwt', clerkConfigured: false },
      email: { provider: 'resend', configured: false },
      storage: { provider: 'cloudflare-r2', configured: false },
    });
    expect(['node', 'sevalla', 'cloudflare-workers']).toContain(
      (stack.body as { hosting: { provider: string } }).hosting.provider,
    );
    // Provider is environment-dependent: pglite locally, neon-postgres in the cloud.
    expect(['pglite-postgres', 'neon-postgres']).toContain(
      (stack.body as { database: { provider: string } }).database.provider,
    );

    const authCfg = await request(app, '/api/v1/auth/config');
    expect(authCfg.status).toBe(200);
    expect(authCfg.body).toEqual({
      clerkEnabled: false,
      clerkPublishableKey: null,
      legacyAuthEnabled: true,
      googleEnabled: false,
    });
  });

  it('sends Resend welcome emails cleanly and fails gracefully when unconfigured', async () => {
    const unconfigured = await sendWelcomeEmail('test@example.com', 'Ada Lovelace', {
      apiKey: undefined,
    });
    expect(unconfigured.sent).toBe(false);

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'email_123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    try {
      const sent = await sendWelcomeEmail('ada@example.com', 'Ada Lovelace', {
        apiKey: 're_test_123',
        fromEmail: 'Dove <hello@dove.test>',
      });
      expect(sent).toEqual({ sent: true, id: 'email_123' });
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://api.resend.com/emails',
        expect.objectContaining({ method: 'POST' }),
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('uploads, retrieves, deletes, and isolates user files on Cloudflare R2', async () => {
    const { app } = await createTestApp();
    const alice = await registerTestUser(app, { email: 'alice@r2.test' });
    const bob = await registerTestUser(app, { email: 'bob@r2.test' });
    const bucket = createMemoryR2Bucket();

    // Unbound R2 returns 503 cleanly
    const unbound = await request(app, '/api/v1/storage/upload', {
      method: 'POST',
      token: alice.token,
      body: {
        folder: 'avatars',
        contentType: 'image/png',
        base64: Buffer.from('pngbytes').toString('base64'),
      },
    });
    expect(unbound.status).toBe(503);

    // Bound R2 upload via Worker env (real PNG magic bytes)
    const pngBytes = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from('r2-test'),
    ]);
    const uploadRes = await app.request(
      '/api/v1/storage/upload',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${alice.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          folder: 'avatars',
          contentType: 'image/png',
          base64: pngBytes.toString('base64'),
        }),
      },
      { STORAGE: bucket as never },
    );
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { key: string; url: string; size: number };
    expect(uploaded.key).toMatch(new RegExp(`^users/${alice.user.id}/avatars/`));
    expect(uploaded.size).toBe(pngBytes.byteLength);

    // Alice can download her own file
    const getAlice = await app.request(
      uploaded.url,
      { headers: { Authorization: `Bearer ${alice.token}` } },
      { STORAGE: bucket as never },
    );
    expect(getAlice.status).toBe(200);
    expect(Buffer.from(await getAlice.arrayBuffer())).toEqual(pngBytes);

    // Bob cannot read or delete Alice's file
    const getBob = await app.request(
      uploaded.url,
      { headers: { Authorization: `Bearer ${bob.token}` } },
      { STORAGE: bucket as never },
    );
    expect(getBob.status).toBe(404);

    // Alice can delete her file
    const delAlice = await app.request(
      uploaded.url,
      { method: 'DELETE', headers: { Authorization: `Bearer ${alice.token}` } },
      { STORAGE: bucket as never },
    );
    expect(delAlice.status).toBe(204);
  });
});
