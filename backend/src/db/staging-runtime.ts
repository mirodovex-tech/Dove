import { X509Certificate } from 'node:crypto';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { loadStagingMigrations } from './private-staging.js';
import * as schema from './schema.js';

export const STAGING_PROJECT = 'yyueancjykiyorfmwuch';
export const STAGING_LOGIN = 'dove_staging_app';
export const SUPABASE_CA_FINGERPRINT = '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA';
export type StagingConnection = { host: string; port: number; database: string; user: string; password: string; ca: string };

/** No connection string: URL sslmode/options cannot override TLS or search_path. */
export function stagingPoolOptions(input: StagingConnection): pg.PoolConfig {
  if (input.host !== 'aws-1-eu-west-1.pooler.supabase.com' || input.port !== 5432 || input.database !== 'postgres' || input.user !== `${STAGING_LOGIN}.${STAGING_PROJECT}` || !input.password) {
    throw new Error('Refusing connection outside the named staging project/restricted login.');
  }
  const certificate = new X509Certificate(input.ca);
  if (!certificate.ca || certificate.fingerprint256 !== SUPABASE_CA_FINGERPRINT || Date.parse(certificate.validFrom) > Date.now() || Date.parse(certificate.validTo) <= Date.now()) {
    throw new Error('Invalid staging database trust root.');
  }
  return { host: input.host, port: input.port, database: input.database, user: input.user, password: input.password,
    ssl: { ca: input.ca, rejectUnauthorized: true },
    options: '-c search_path=pg_catalog,dove_private -c statement_timeout=15000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=30000',
    max: 3, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, application_name: 'dove-isolated-staging' };
}

export function createStagingDatabase(input: StagingConnection): AppDatabase {
  const pool = new pg.Pool(stagingPoolOptions(input));
  // Never log raw driver errors; they can include parameterized SQL context.
  pool.on('error', () => console.error('Staging database idle connection failed.'));
  const db = drizzle(pool, { schema }) as unknown as AppDatabase & { $pgPool: pg.Pool };
  db.$pgPool = pool;
  db.close = () => pool.end();
  return db;
}

/** Runtime is a reader of migration history, never a DDL/migration owner. */
export async function verifyStagingRuntime(db: AppDatabase) {
  const role = (await db.execute(sql`SELECT current_user AS name, r.rolsuper, r.rolbypassrls, r.rolcreatedb, r.rolcreaterole,
    has_schema_privilege(current_user, 'dove_private', 'CREATE') AS private_create,
    has_schema_privilege(current_user, 'public', 'CREATE') AS public_create,
    has_database_privilege(current_user, current_database(), 'CREATE') AS database_create
    FROM pg_roles r WHERE r.rolname = current_user`) as { rows: Record<string, unknown>[] }).rows[0];
  if (role?.name !== STAGING_LOGIN || Object.entries(role).some(([k, v]) => k !== 'name' && v !== false)) throw new Error('Unsafe staging runtime privileges.');
  const history = (await db.execute(sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at, id`) as { rows: { hash: string; created_at: string }[] }).rows;
  const source = loadStagingMigrations();
  if (history.length !== source.length || history.some((r, i) => r.hash !== source[i].hash || Number(r.created_at) !== source[i].folderMillis)) throw new Error('Staging migration history mismatch; run a separately reviewed privileged migration.');
  const tables = (await db.execute(sql`SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'dove_private'`) as { rows: { tablename: string; rowsecurity: boolean }[] }).rows;
  if (tables.length !== 26 || tables.some(t => !t.rowsecurity)) throw new Error('Unexpected staging schema/RLS inventory.');
  return { restrictedLogin: true, migrationHashes: history.length, privateTables: tables.length, startupDDL: false };
}
