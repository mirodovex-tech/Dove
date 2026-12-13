import { readFileSync } from 'node:fs';
import { createCipheriv, createHmac, hkdfSync } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { config } from '../src/config.js';
import { createDatabase, type AppDatabase } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { postgresPoolOptions } from '../src/db/postgres-options.js';
import { expectedApplicationTables, privatePoolOptions } from '../src/db/private-runtime.js';
import { prepareApplicationDatabase, privateSettings, startupPolicy } from '../src/db/startup.js';
import { assertFieldKeyCompatibility, decryptAtRest, encryptAtRest, fieldKeyCompatibilityCheck, hmacBlindIndex } from '../src/lib/crypto.js';
import { createMaintenanceBoundary } from '../src/maintenance.js';
import { createStagingBoundary } from '../src/staging-policy.js';

const originalKey = config.dataEncryptionKey, originalJwt = config.jwtSecret;
afterEach(() => { config.dataEncryptionKey = originalKey; config.jwtSecret = originalJwt; });
const source = 'synthetic-original-source-only-'.repeat(3);
const ca = readFileSync(new URL('../certs/supabase-prod-ca-2021.crt', import.meta.url), 'utf8');
const privateEnv = { NODE_ENV: 'production', DATABASE_RUNTIME: 'supabase-private', PRIVATE_DB_PROJECT_REF: 'a'.repeat(20), PRIVATE_DB_APPROVED_PROJECT_REF: 'a'.repeat(20), PRIVATE_DB_HOST: 'aws-1-eu-west-1.pooler.supabase.com', PRIVATE_DB_USER: `dove_candidate_app.${'a'.repeat(20)}`, PRIVATE_DB_ROLE: 'dove_candidate_app', PRIVATE_DB_PASSWORD: 'synthetic-not-a-real-password', PRIVATE_DB_CA_PEM: ca, JWT_SECRET: 'j'.repeat(64), DATA_ENCRYPTION_KEY: source, FIELD_KEY_CHECK: fieldKeyCompatibilityCheck(source) };

describe('legacy PostgreSQL transport options', () => {
  it.each(['postgres://user:localhost@remote.example/db', 'postgres://user:password@remote.example/db?application_name=localhost', 'postgres://user:localhost@remote.example/db?sslmode=require'])('uses parsed remote hostname, not credential/query substrings: %s', url => {
    const options = postgresPoolOptions(url, ca);
    expect(options.ssl).toEqual({ ca, rejectUnauthorized: true });
    expect(options.connectionString).not.toContain('sslmode=');
  });
  it.each(['sslmode=disable', 'sslmode=no-verify', 'sslmode=prefer', 'sslmode=require&sslmode=disable', 'ssl=true', 'sslrootcert=system', 'sslcert=x', 'sslkey=x'])('rejects TLS weakening/override %s', query => {
    expect(() => postgresPoolOptions(`postgres://u:p@remote.example/db?${query}`, ca)).toThrow();
  });
  it('keeps intentional local development available without silently discarding an explicit CA', () => {
    expect(postgresPoolOptions('postgres://u:p@localhost/db').ssl).toBe(false);
    expect(postgresPoolOptions('postgres://u:p@database.svc.cluster.local/db').ssl).toBe(false);
    expect(() => postgresPoolOptions('postgres://u:p@localhost/db?sslmode=disable', ca)).toThrow();
    expect(postgresPoolOptions('postgres://u:p@remote.example/db').ssl).toEqual({ rejectUnauthorized: true });
  });
  it.each(['https://remote.example/db', 'not-a-url'])('rejects non-PostgreSQL target %s', target => expect(() => postgresPoolOptions(target)).toThrow());
});

describe('authenticated field compatibility', () => {
  function legacyCiphertext() {
    // Independent encoder using the unchanged historical KDF and envelope format.
    const key = Buffer.from(hkdfSync('sha256', source, 'dove-at-rest-salt-v1', 'dove-field-aes-256-gcm', 32));
    const iv = Buffer.alloc(12, 7), cipher = createCipheriv('aes-256-gcm', key, iv);
    const bytes = Buffer.concat([cipher.update('preserved private fixture ✓'), cipher.final()]);
    return `enc:v1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${bytes.toString('base64url')}`;
  }
  it('preserves historical ciphertext and normalized blind indexes when the former JWT fallback becomes explicit', () => {
    config.dataEncryptionKey = undefined; config.jwtSecret = source;
    const ciphertext = legacyCiphertext(), index = hmacBlindIndex('  Fixture@Example.com ');
    const expectedIndex = createHmac('sha256', Buffer.from(hkdfSync('sha256', source, 'dove-at-rest-salt-v1', 'dove-blind-index-hmac', 32))).update('fixture@example.com').digest('hex');
    expect(index).toBe(expectedIndex);
    expect(decryptAtRest(ciphertext)).toBe('preserved private fixture ✓');
    config.dataEncryptionKey = source; config.jwtSecret = 'new-session-secret-only'.repeat(3);
    expect(decryptAtRest(ciphertext)).toBe('preserved private fixture ✓');
    expect(hmacBlindIndex('fixture@example.com')).toBe(index);
    expect(() => assertFieldKeyCompatibility(fieldKeyCompatibilityCheck(source), source)).not.toThrow();
  });
  it('rejects wrong sources and authenticated ciphertext tampering, never treating them as empty', () => {
    config.dataEncryptionKey = source;
    const ciphertext = legacyCiphertext(), parts = ciphertext.split(':');
    parts[3] = Buffer.alloc(16, 2).toString('base64url');
    expect(() => decryptAtRest(parts.join(':'))).toThrow('authentication failed');
    config.dataEncryptionKey = 'different-synthetic-source'.repeat(3);
    expect(() => decryptAtRest(ciphertext)).toThrow('authentication failed');
    expect(() => assertFieldKeyCompatibility(fieldKeyCompatibilityCheck(source), config.dataEncryptionKey!)).toThrow('compatibility');
    expect(() => assertFieldKeyCompatibility('invalid', source)).toThrow('compatibility');
  });
  it.each(['enc:v1:', 'enc:v1:a:b:c', 'enc:v1:AAAA:BBBB:CCCC:extra', 'enc:v1:@@@:b:c'])('rejects malformed protected value %s', value => {
    expect(() => decryptAtRest(value)).toThrow('authentication failed');
  });
  it('preserves genuine empty/legacy plaintext and current randomized round trips', () => {
    config.dataEncryptionKey = source;
    expect(decryptAtRest('')).toBe(''); expect(decryptAtRest('legacy plaintext')).toBe('legacy plaintext');
    const encrypted = encryptAtRest('round trip');
    expect(decryptAtRest(encrypted)).toBe('round trip');
    expect(encryptAtRest('round trip')).not.toBe(encrypted);
  });
});

describe('explicit private runtime and startup policy', () => {
  it('does not opt into a new target implicitly', () => {
    expect(privateSettings({})).toBeUndefined();
    expect(() => privateSettings({ PRIVATE_DB_HOST: 'accidental.example' })).toThrow('explicit');
    expect(startupPolicy({ NODE_ENV: 'production' })).toEqual({ mode: 'verify', seed: false, maintenance: false, backgroundJobs: true });
    expect(startupPolicy({ NODE_ENV: 'production', MAINTENANCE_MODE: 'true' }).backgroundJobs).toBe(false);
    expect(startupPolicy({ NODE_ENV: 'production', BACKGROUND_JOBS_ENABLED: 'false' }).backgroundJobs).toBe(false);
  });
  it.each([{ DATABASE_STARTUP_MODE: 'migrate' }, { SEED_DEMO_DATA: 'true' }, { MAINTENANCE_MODE: '1' }, { BACKGROUND_JOBS_ENABLED: 'yes' }, { DATABASE_STARTUP_MODE: 'ignore' }])('rejects unsafe production startup %j', override => expect(() => startupPolicy({ NODE_ENV: 'production', ...override })).toThrow());
  it.each([{ PRIVATE_DB_APPROVED_PROJECT_REF: '' }, { PRIVATE_DB_PROJECT_REF: 'yyueancjykiyorfmwuch', PRIVATE_DB_APPROVED_PROJECT_REF: 'yyueancjykiyorfmwuch' }, { DATABASE_URL: 'postgres://u:p@example/db' }, { DB_URL: 'legacy' }, { DATA_ENCRYPTION_KEY: '' }, { JWT_SECRET: '' }, { FIELD_KEY_CHECK: '' }, { DATABASE_RUNTIME: 'typo' }])('rejects conflicting or unapproved private runtime %j', override => expect(() => privateSettings({ ...privateEnv, ...override })).toThrow());
  it('pins strict TLS and a bounded pool with temp objects last on every connection', () => {
    const options = privatePoolOptions(privateSettings(privateEnv)!);
    expect(options.options).toContain('search_path=pg_catalog,dove_private,pg_temp');
    expect(options.ssl).toEqual({ ca, rejectUnauthorized: true });
    expect(options.max).toBe(3); expect(options.connectionString).toBeUndefined();
    expect(expectedApplicationTables()).toHaveLength(26);
    for (const poolMax of [0, 11, NaN, 1.5]) expect(() => privatePoolOptions({ ...privateSettings(privateEnv)!, poolMax })).toThrow('budget');
  });
  it('verifies an ordinary production database with no DDL or seed, and closes on mismatch', async () => {
    const db = createDatabase(':memory:'); await runMigrations(db);
    const close = vi.fn(async () => {});
    const migrate = vi.fn(async () => {}), seed = vi.fn(async () => false);
    // Keep the real verifier; inject only the connection factory and writer spies.
    const { verifyMigrationHistory, verifyPrivateRuntime, createPrivateDatabase } = await import('../src/db/private-runtime.js');
    const dependencies = { createLegacy: vi.fn(() => ({ ...db, execute: db.execute.bind(db), close } as unknown as AppDatabase)), createPrivate: createPrivateDatabase, migrate, seed, verifyHistory: verifyMigrationHistory, verifyPrivate: verifyPrivateRuntime };
    const settings = { nodeEnv: 'production' as const, databasePath: ':memory:', dataEncryptionKey: source };
    try {
      // A DML-only login can read its schema/history and start without migration privileges.
      await db.execute(sql`CREATE ROLE dove_legacy_test NOLOGIN`);
      await db.execute(sql`GRANT USAGE ON SCHEMA public, drizzle TO dove_legacy_test`);
      await db.execute(sql`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO dove_legacy_test`);
      await db.execute(sql`GRANT SELECT ON drizzle.__drizzle_migrations TO dove_legacy_test`);
      await db.execute(sql`SET ROLE dove_legacy_test`);
      const prepared = await prepareApplicationDatabase(settings, { NODE_ENV: 'production', JWT_SECRET: source, MAINTENANCE_MODE: 'true' }, dependencies);
      expect(prepared.maintenance).toBe(true); expect(prepared.backgroundJobs).toBe(false);
      expect(migrate).not.toHaveBeenCalled(); expect(seed).not.toHaveBeenCalled(); expect(close).not.toHaveBeenCalled();
      await db.execute(sql`RESET ROLE`);
      await db.execute(sql`UPDATE drizzle.__drizzle_migrations SET hash='drift' WHERE id=1`);
      await expect(prepareApplicationDatabase(settings, { NODE_ENV: 'production', JWT_SECRET: source }, dependencies)).rejects.toThrow('startup verification failed');
      expect(close).toHaveBeenCalledOnce(); expect(migrate).not.toHaveBeenCalled(); expect(seed).not.toHaveBeenCalled();
    } finally { await db.close?.(); }
  });
  it('rejects a mismatched preserved source before opening any candidate connection', async () => {
    const settings = { nodeEnv: 'production' as const, databasePath: ':memory:', dataEncryptionKey: source };
    await expect(prepareApplicationDatabase(settings, { ...privateEnv, FIELD_KEY_CHECK: '0'.repeat(64) })).rejects.toThrow('compatibility');
  });
  it('blocks the generic migrator for a private search path before executing any DDL', async () => {
    const execute = vi.fn(async () => ({ rows: [{ path: 'pg_catalog,dove_private,pg_temp' }] }));
    await expect(runMigrations({ execute } as unknown as AppDatabase)).rejects.toThrow('schema-aware');
    expect(execute).toHaveBeenCalledOnce();
  });
});

describe('server-side staging session lifetime', () => {
  const secret = 'synthetic-gate-password-'.repeat(3);
  async function login(app: ReturnType<typeof createStagingBoundary>) {
    const response = await app.request('/__staging', { method: 'POST', body: new URLSearchParams({ password: secret }) });
    expect(response.status).toBe(303);
    return response.headers.get('set-cookie')!.split(';')[0];
  }
  it('expires replayed cookies at the server even when the browser retains them', async () => {
    let now = 1_000_000;
    const app = createStagingBoundary(secret, { now: () => now, sessionTtlSeconds: 60 }); app.get('/private', c => c.text('ok'));
    const cookie = await login(app);
    expect((await app.request('/private', { headers: { cookie } })).status).toBe(200);
    now += 60_000;
    expect((await app.request('/private', { headers: { cookie } })).status).toBe(401);
  });
  it('revokes on logout, rejects replay/tampering and invalidates sessions on restart', async () => {
    const app = createStagingBoundary(secret); app.get('/private', c => c.text('ok'));
    const cookie = await login(app), otherCookie = await login(app);
    expect(cookie).not.toBe(otherCookie);
    expect((await app.request('/private', { headers: { cookie: cookie + 'tampered' } })).status).toBe(401);
    expect((await createStagingBoundary(secret).request('/private', { headers: { cookie } })).status).toBe(401);
    expect((await app.request('/__staging/logout', { method: 'POST', headers: { cookie, host: 'stage.example', origin: 'https://attacker.example' } })).status).toBe(403);
    expect((await app.request('/private', { headers: { cookie } })).status).toBe(200);
    expect((await app.request('/__staging/logout', { method: 'POST', headers: { cookie } })).status).toBe(303);
    expect((await app.request('/private', { headers: { cookie } })).status).toBe(401);
    expect((await app.request('/private', { headers: { cookie: otherCookie } })).status).toBe(200);
  });
  it('bounds server-side session memory and rejects invalid session limits', async () => {
    const app = createStagingBoundary(secret, { maxSessions: 1 });
    await login(app);
    expect((await app.request('/__staging', { method: 'POST', body: new URLSearchParams({ password: secret }) })).status).toBe(503);
    expect(() => createStagingBoundary(secret, { sessionTtlSeconds: 3601 })).toThrow();
    expect(() => createStagingBoundary(secret, { maxSessions: 0 })).toThrow();
  });
});


describe('maintenance request boundary', () => {
  it('serves health/readiness only; blocks UI, API and webhooks before their handlers run', async () => {
    const app = createMaintenanceBoundary(true), handler = vi.fn();
    app.get('/health', c => c.text('ok')); app.get('/ready', c => c.text('ready'));
    app.all('*', c => { handler(); return c.text('must not run'); });
    expect((await app.request('/health')).status).toBe(200);
    expect((await app.request('/ready')).status).toBe(200);
    for (const [path, method] of [['/', 'GET'], ['/api/v1/auth/me', 'GET'], ['/api/v1/habits', 'POST'], ['/api/v1/subscriptions/stripe/webhook', 'POST'], ['/api/v1/connectors/google/callback', 'GET'], ['/health', 'POST']]) {
      const response = await app.request(path, { method });
      expect(response.status).toBe(503); expect(response.headers.get('retry-after')).toBe('60');
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    expect(handler).not.toHaveBeenCalled();
  });
  it('does not intercept normal service when maintenance is disabled', async () => {
    const app = createMaintenanceBoundary(false); app.post('/api/v1/habits', c => c.text('normal', 201));
    expect((await app.request('/api/v1/habits', { method: 'POST' })).status).toBe(201);
  });
});
