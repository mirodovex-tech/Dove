import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { createDatabase, type AppDatabase } from '../src/db/client.js';
import { initializePrivateStaging } from '../src/db/private-staging.js';
import { verifyPrivateRuntime, verifyMigrationHistory } from '../src/db/private-runtime.js';
import { prepareApplicationDatabase } from '../src/db/startup.js';
import { fieldKeyCompatibilityCheck } from '../src/lib/crypto.js';

let db: AppDatabase;
beforeAll(async () => {
  db = createDatabase(':memory:');
  for (const role of ['anon', 'authenticated', 'service_role']) await db.execute(sql.raw(`CREATE ROLE ${role} NOLOGIN`));
  await initializePrivateStaging(db);
  await db.execute(sql`CREATE ROLE dove_staging_app LOGIN INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`);
  await db.execute(sql`GRANT dove_staging_runtime TO dove_staging_app`);
});
afterAll(async () => { await db?.close?.(); });

async function rollbackScenario(setup: string, check: (tx: AppDatabase) => Promise<void>) {
  await expect(db.transaction(async tx => {
    for (const statement of setup.split(';').map(s => s.trim()).filter(Boolean)) await tx.execute(sql.raw(statement));
    await tx.execute(sql`SET LOCAL ROLE dove_staging_app`);
    await tx.execute(sql`SET LOCAL search_path=pg_catalog,dove_private,pg_temp`);
    await check(tx as unknown as AppDatabase);
    throw new Error('synthetic rollback complete');
  })).rejects.toThrow('synthetic rollback complete');
}

describe('private runtime read-only privilege verifier (isolated PostgreSQL)', () => {
  it('accepts a restricted DML-only runtime with exact inventory/history', async () => {
    await rollbackScenario('', async tx => {
      expect(await verifyPrivateRuntime(tx, 'dove_staging_app')).toMatchObject({ restrictedLogin: true, privateTables: 26, migrationHashes: 11, startupDDL: false });
    });
  });
  it.each([
    ['CREATE ROLE synthetic_admin CREATEROLE NOINHERIT; GRANT synthetic_admin TO dove_staging_app WITH INHERIT FALSE', 'membership/ownership'],
    ['CREATE ROLE synthetic_owner NOINHERIT; ALTER SCHEMA dove_private OWNER TO synthetic_owner; GRANT synthetic_owner TO dove_staging_app WITH INHERIT FALSE', 'membership/ownership'],
    ['CREATE ROLE synthetic_writer NOINHERIT; GRANT USAGE ON SCHEMA drizzle TO synthetic_writer; GRANT UPDATE ON drizzle.__drizzle_migrations TO synthetic_writer; GRANT synthetic_writer TO dove_staging_app WITH INHERIT FALSE', 'membership/ownership'],
    ['GRANT UPDATE ON drizzle.__drizzle_migrations TO dove_staging_app', 'privileges'],
    ['GRANT USAGE ON SCHEMA dove_private TO anon', 'browser access'],
    ['CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO dove_staging_app', 'managed schemas'],
    ['ALTER TABLE dove_private.users DISABLE ROW LEVEL SECURITY', 'RLS inventory'],
    ['CREATE TABLE public.users (id text)', 'public schema'],
    ['UPDATE drizzle.__drizzle_migrations SET hash=\'mismatch\' WHERE id=1', 'history mismatch'],
  ])('rejects synthetic unsafe grant/schema state: %s', async (setup, expected) => {
    await rollbackScenario(setup, async tx => { await expect(verifyPrivateRuntime(tx, 'dove_staging_app')).rejects.toThrow(expected); });
  });
  it('rejects a public search path, even with otherwise restricted permissions', async () => {
    await rollbackScenario('', async tx => {
      await tx.execute(sql`SET LOCAL search_path=public`);
      await expect(verifyPrivateRuntime(tx, 'dove_staging_app')).rejects.toThrow('search path');
    });
  });
  it('runs the explicit production-candidate startup with no fallback migration, seed or secret-bearing URL', async () => {
    await rollbackScenario('', async tx => {
      const source = 'synthetic-private-preserved-source'.repeat(3);
      const env = { NODE_ENV: 'production', DATABASE_RUNTIME: 'supabase-private', PRIVATE_DB_PROJECT_REF: 'b'.repeat(20), PRIVATE_DB_APPROVED_PROJECT_REF: 'b'.repeat(20), PRIVATE_DB_ROLE: 'dove_staging_app', PRIVATE_DB_USER: `dove_staging_app.${'b'.repeat(20)}`, PRIVATE_DB_HOST: 'aws-1-eu-west-1.pooler.supabase.com', PRIVATE_DB_PASSWORD: 'synthetic-only', PRIVATE_DB_CA_PEM: readFileSync(new URL('../certs/supabase-prod-ca-2021.crt', import.meta.url), 'utf8'), JWT_SECRET: 'j'.repeat(64), DATA_ENCRYPTION_KEY: source, FIELD_KEY_CHECK: fieldKeyCompatibilityCheck(source), MAINTENANCE_MODE: 'true' };
      const migrate = vi.fn(async () => {}), seed = vi.fn(async () => false), createLegacy = vi.fn(() => { throw new Error('Legacy fallback must not run.'); });
      const createPrivate = vi.fn(() => tx);
      const result = await prepareApplicationDatabase({ nodeEnv: 'production', databasePath: ':memory:', dataEncryptionKey: source }, env, { createLegacy, createPrivate, migrate, seed, verifyHistory: verifyMigrationHistory, verifyPrivate: verifyPrivateRuntime });
      expect(result.backgroundJobs).toBe(false); expect(result.maintenance).toBe(true);
      expect(createPrivate).toHaveBeenCalledOnce(); expect(createLegacy).not.toHaveBeenCalled(); expect(migrate).not.toHaveBeenCalled(); expect(seed).not.toHaveBeenCalled();
    });
  });
});
