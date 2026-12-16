import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createDatabase, type AppDatabase } from '../src/db/client.js';
import { initializePrivateStaging } from '../src/db/private-staging.js';
import {
  stagingPoolOptions,
  verifyStagingRuntime,
  STAGING_LOGIN,
  STAGING_PROJECT,
} from '../src/db/staging-runtime.js';
import {
  createStagingBoundary,
  disableStagingFetch,
  validateStagingEnvironment,
} from '../src/staging-policy.js';

const connection = {
  host: 'aws-1-eu-west-1.pooler.supabase.com',
  port: 5432,
  database: 'postgres',
  user: `${STAGING_LOGIN}.${STAGING_PROJECT}`,
  password: 'synthetic-only',
  ca: readFileSync(new URL('../certs/supabase-prod-ca-2021.crt', import.meta.url), 'utf8'),
};
const environment = {
  DOVE_ISOLATED_STAGING: 'true',
  NODE_ENV: 'production',
  JWT_SECRET: 'j'.repeat(64),
  DATA_ENCRYPTION_KEY: 'e'.repeat(64),
  STAGING_GATE_SECRET: 'g'.repeat(40),
  TTS_PROVIDER: 'browser',
  AI_ENABLE_FREE_FLEET: 'false',
};
let db: AppDatabase | undefined;
afterEach(async () => {
  await db?.close?.();
  db = undefined;
});

describe('isolated staging runtime connection', () => {
  it('pins TLS, host/project/login and private search path on every pooled connection', () => {
    const options = stagingPoolOptions(connection);
    expect(options.ssl).toEqual({ ca: connection.ca, rejectUnauthorized: true });
    expect(options.options).toContain('search_path=pg_catalog,dove_private');
    expect(options.max).toBe(3);
    expect(options.connectionString).toBeUndefined();
  });
  it.each([
    { host: 'production.example.com' },
    { user: `postgres.${STAGING_PROJECT}` },
    { user: 'dove_staging_app.wrongproject' },
    { port: 6543 },
    { password: '' },
    { database: 'other' },
    { ca: 'not a certificate' },
  ])('rejects unsafe connection override %j', (override) => {
    expect(() => stagingPoolOptions({ ...connection, ...override })).toThrow();
  });
  it('verifies restricted login without DDL and fails closed for history drift', async () => {
    db = createDatabase(':memory:');
    for (const role of ['anon', 'authenticated', 'service_role'])
      await db.execute(sql.raw(`CREATE ROLE ${role} NOLOGIN`));
    await initializePrivateStaging(db);
    await db.execute(
      sql`CREATE ROLE dove_staging_app LOGIN INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`,
    );
    await db.execute(sql`GRANT dove_staging_runtime TO dove_staging_app`);
    await db.execute(sql`SET ROLE dove_staging_app`);
    await db.execute(sql`SET search_path=pg_catalog,dove_private,pg_temp`);
    expect(await verifyStagingRuntime(db)).toMatchObject({
      restrictedLogin: true,
      migrationHashes: 12,
      startupDDL: false,
    });
    await expect(db.execute(sql`CREATE TABLE dove_private.denied(id integer)`)).rejects.toThrow();
    await expect(
      db.execute(sql`UPDATE drizzle.__drizzle_migrations SET hash='invalid'`),
    ).rejects.toThrow();
    await db.execute(sql`RESET ROLE`);
    await db.execute(sql`UPDATE drizzle.__drizzle_migrations SET hash='invalid' WHERE id=1`);
    await db.execute(sql`SET ROLE dove_staging_app`);
    await expect(verifyStagingRuntime(db)).rejects.toThrow('history mismatch');
    await db.execute(sql`RESET ROLE`);
    await expect(verifyStagingRuntime(db)).rejects.toThrow('Unsafe');
  });
});

describe('staging side-effect and access boundaries', () => {
  it('requires separate strong keys and denies live integration settings', () => {
    expect(() => validateStagingEnvironment(environment)).not.toThrow();
    for (const override of [
      { GOOGLE_CLIENT_SECRET: 'live' },
      { RESEND_API_KEY: 'live' },
      { AI_SLOT_1_API_KEY: 'live' },
      { STRIPE_SECRET_KEY: 'live' },
      { DATABASE_URL: 'production' },
      { AWS_PROFILE: 'live' },
      { TTS_PROVIDER: 'edge' },
      { STAGING_GATE_SECRET: 'short' },
      { NODE_ENV: 'test' },
    ])
      expect(() => validateStagingEnvironment({ ...environment, ...override })).toThrow();
  });
  it('keeps only health public and protects both static UI and API', async () => {
    const app = createStagingBoundary(environment.STAGING_GATE_SECRET);
    app.get('/api/v1/auth/me', (c) => c.json({ ok: true }));
    app.get('/', (c) => c.text('Synthetic app'));
    expect((await app.request('/health')).status).toBe(200);
    expect((await app.request('/api/v1/auth/me')).status).toBe(401);
    expect(
      (await app.request('/', { headers: { accept: 'text/html' } })).headers.get('location'),
    ).toBe('/__staging');
    expect((await app.request('/__staging')).headers.get('x-robots-tag')).toContain('noindex');
    const login = await app.request('/__staging', {
      method: 'POST',
      body: new URLSearchParams({ password: environment.STAGING_GATE_SECRET }),
    });
    expect(login.status).toBe(303);
    const cookie = login.headers.get('set-cookie')!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).not.toContain(environment.STAGING_GATE_SECRET);
    const headers = { Cookie: cookie.split(';')[0], Authorization: 'Bearer separate-api-token' };
    expect((await app.request('/api/v1/auth/me', { headers })).status).toBe(200);
    for (const path of [
      '/api/v1/whatsapp/status',
      '/api/v1/connectors/google/start',
      '/api/v1/auth/google/start',
      '/api/v1/subscriptions/stripe/webhook',
      '/api/v1/system/aws',
      '/api/v1/storage/foo',
    ])
      expect((await app.request(path, { headers })).status).toBe(503);
    expect(
      (await app.request('/', { headers: { Cookie: '__Host-dove_staging=forged' } })).status,
    ).toBe(401);
    expect((await app.request('/', { headers })).headers.get('cache-control')).toBe('no-store');
  });
  it('rejects cross-origin gate login, oversized input, incorrect passwords and rate floods', async () => {
    const app = createStagingBoundary(environment.STAGING_GATE_SECRET);
    expect(
      (
        await app.request('https://stage.example/__staging', {
          method: 'POST',
          headers: { host: 'stage.example', origin: 'https://attacker.example' },
          body: 'password=x',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request('/__staging', {
          method: 'POST',
          headers: { origin: 'not-a-url' },
          body: 'password=x',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request('/__staging', {
          method: 'POST',
          headers: { origin: 'null', 'sec-fetch-site': 'cross-site' },
          body: 'password=x',
        })
      ).status,
    ).toBe(403);
    expect(
      (await app.request('/__staging', { method: 'POST', body: 'x'.repeat(3000) })).status,
    ).toBe(413);
    for (let i = 0; i < 10; i++)
      expect(
        (await app.request('/__staging', { method: 'POST', body: 'password=wrong' })).status,
      ).toBe(401);
    expect(
      (await app.request('/__staging', { method: 'POST', body: 'password=wrong' })).status,
    ).toBe(429);
  });
  it('blocks accidental application fetch calls regardless of provider URL', async () => {
    const original = globalThis.fetch;
    try {
      disableStagingFetch();
      await expect(fetch('https://example.com')).rejects.toThrow('disabled');
    } finally {
      globalThis.fetch = original;
    }
  });
});
