import { sql } from 'drizzle-orm';
import type { Config } from '../config.js';
import { assertFieldKeyCompatibility } from '../lib/crypto.js';
import { createDatabase } from './client.js';
import { runMigrations } from './migrate.js';
import { seedDatabase } from './seed.js';
import { createPrivateDatabase, expectedApplicationTables, verifyMigrationHistory, verifyPrivateRuntime, type PrivateConnection } from './private-runtime.js';

type Env = Record<string, string | undefined>;
function booleanFlag(env: Env, key: string, fallback: boolean) {
  if (env[key] === undefined) return fallback;
  if (!['true', 'false'].includes(env[key]!)) throw new Error(`Invalid ${key} flag.`);
  return env[key] === 'true';
}
export function startupPolicy(env: Env) {
  const production = env.NODE_ENV === 'production';
  const mode = env.DATABASE_STARTUP_MODE ?? (production ? 'verify' : 'migrate');
  if (!['verify', 'migrate'].includes(mode) || (production && mode !== 'verify')) throw new Error('Production startup must verify history; run migrations separately.');
  const seed = booleanFlag(env, 'SEED_DEMO_DATA', !production);
  if (production && seed) throw new Error('Demo seeding is forbidden in production.');
  const maintenance = booleanFlag(env, 'MAINTENANCE_MODE', false);
  if (maintenance && (mode !== 'verify' || seed)) throw new Error('Maintenance startup must not migrate or seed.');
  return { mode, seed, maintenance, backgroundJobs: booleanFlag(env, 'BACKGROUND_JOBS_ENABLED', true) && !maintenance };
}

/** Only loaded by explicit opt-in. No target is inferred or created. */
export function privateSettings(env: Env): PrivateConnection | undefined {
  const mode = env.DATABASE_RUNTIME ?? 'legacy';
  if (!['legacy', 'supabase-private'].includes(mode)) throw new Error('Invalid database runtime selection.');
  if (mode === 'legacy') {
    if (Object.keys(env).some(k => k.startsWith('PRIVATE_DB_') && env[k])) throw new Error('Private database fields require explicit runtime selection.');
    return undefined;
  }
  if (env.DATABASE_URL || env.DB_URL || env.DATABASE_STARTUP_MODE === 'migrate' || env.SEED_DEMO_DATA === 'true') throw new Error('Conflicting legacy URL/migration/seed settings for private runtime.');
  if (!env.PRIVATE_DB_PROJECT_REF || env.PRIVATE_DB_APPROVED_PROJECT_REF !== env.PRIVATE_DB_PROJECT_REF || env.PRIVATE_DB_PROJECT_REF === 'yyueancjykiyorfmwuch') throw new Error('An explicitly selected non-staging production target is required.');
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 48 || !env.DATA_ENCRYPTION_KEY || env.DATA_ENCRYPTION_KEY.length < 32 || !/^[a-f0-9]{64}$/.test(env.FIELD_KEY_CHECK ?? '')) throw new Error('Stable JWT, preserved field key and compatibility check are required.');
  return { host: env.PRIVATE_DB_HOST ?? '', port: Number(env.PRIVATE_DB_PORT ?? 5432), database: 'postgres', user: env.PRIVATE_DB_USER ?? '', password: env.PRIVATE_DB_PASSWORD ?? '', ca: env.PRIVATE_DB_CA_PEM ?? '', projectRef: env.PRIVATE_DB_PROJECT_REF, role: env.PRIVATE_DB_ROLE ?? '', poolMax: Number(env.PRIVATE_DB_POOL_MAX ?? 3) };
}

type StartupConfig = Pick<Config, 'nodeEnv' | 'databaseUrl' | 'databasePath' | 'dataEncryptionKey'>;
const defaults = { createLegacy: createDatabase, createPrivate: createPrivateDatabase, migrate: runMigrations, seed: seedDatabase, verifyHistory: verifyMigrationHistory, verifyPrivate: verifyPrivateRuntime };
export async function prepareApplicationDatabase(settings: StartupConfig, env: Env = process.env, dependencies = defaults) {
  env = { ...env, NODE_ENV: env.NODE_ENV ?? settings.nodeEnv };
  if (env.NODE_ENV !== settings.nodeEnv) throw new Error('Inconsistent startup environment.');
  const policy = startupPolicy(env), privateTarget = privateSettings(env);
  if (settings.nodeEnv === 'production' && !env.JWT_SECRET) throw new Error('A stable production JWT secret is required.');
  if (privateTarget) {
    if (policy.mode !== 'verify' || policy.seed) throw new Error('Private runtime must not migrate or seed at startup.');
    if (settings.databaseUrl || settings.dataEncryptionKey !== env.DATA_ENCRYPTION_KEY) throw new Error('Private runtime configuration conflict.');
    assertFieldKeyCompatibility(env.FIELD_KEY_CHECK!, settings.dataEncryptionKey!);
  }
  const db = privateTarget ? dependencies.createPrivate(privateTarget) : dependencies.createLegacy(settings.databaseUrl ?? settings.databasePath, { ca: env.DATABASE_SSL_CA_PEM });
  try {
    if (privateTarget) await dependencies.verifyPrivate(db, privateTarget.role);
    else if (policy.mode === 'verify') {
      await dependencies.verifyHistory(db);
      const rows = (await db.execute(sql`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`) as { rows: { tablename: string }[] }).rows;
      if (JSON.stringify(rows.map(r => r.tablename).sort()) !== JSON.stringify(expectedApplicationTables())) throw new Error('Unexpected legacy/public application inventory.');
    } else await dependencies.migrate(db);
    if (policy.seed) await dependencies.seed(db);
    return { db, ...policy };
  } catch {
    await db.close?.();
    throw new Error('Database startup verification failed; no fallback migration/seed was attempted.');
  }
}
