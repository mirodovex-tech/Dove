import { X509Certificate } from 'node:crypto';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { loadStagingMigrations } from './private-staging.js';
import * as schema from './schema.js';

export const SUPABASE_CA_FINGERPRINT =
  '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA';
export type PrivateConnection = {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ca: string;
  projectRef: string;
  role: string;
  poolMax?: number;
};

/** Explicit fields only: no connection-string option can replace TLS or search_path. */
export function privatePoolOptions(input: PrivateConnection): pg.PoolConfig {
  if (
    !/^[a-z0-9]{20}$/.test(input.projectRef) ||
    !/^dove_[a-z0-9_]+$/.test(input.role) ||
    input.user !== `${input.role}.${input.projectRef}` ||
    !/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(input.host) ||
    input.port !== 5432 ||
    input.database !== 'postgres' ||
    !input.password
  )
    throw new Error('Invalid private database target/restricted role.');
  const max = input.poolMax ?? 3;
  if (!Number.isInteger(max) || max < 1 || max > 10)
    throw new Error('Private connection budget must be between 1 and 10.');
  const cert = new X509Certificate(input.ca);
  if (
    !cert.ca ||
    cert.fingerprint256 !== SUPABASE_CA_FINGERPRINT ||
    Date.parse(cert.validFrom) > Date.now() ||
    Date.parse(cert.validTo) <= Date.now()
  )
    throw new Error('Invalid private database trust root.');
  return {
    host: input.host,
    port: input.port,
    database: input.database,
    user: input.user,
    password: input.password,
    ssl: { ca: input.ca, rejectUnauthorized: true },
    options:
      '-c search_path=pg_catalog,dove_private,pg_temp -c statement_timeout=15000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=30000',
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    application_name: 'dove-private-runtime',
  };
}

export function createPrivateDatabase(input: PrivateConnection): AppDatabase {
  const pool = new pg.Pool(privatePoolOptions(input));
  pool.on('error', () => console.error('Private database idle connection failed.'));
  const db = drizzle(pool, { schema }) as unknown as AppDatabase & { $pgPool: pg.Pool };
  db.$pgPool = pool;
  db.close = () => pool.end();
  return db;
}

export const expectedApplicationTables = () =>
  [
    ...new Set(
      loadStagingMigrations().flatMap((m) =>
        m.sql.flatMap((s) =>
          [...s.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"([a-z_]+)"/gi)].map(
            (match) => match[1],
          ),
        ),
      ),
    ),
  ].sort();

/** Read-only journal check. No CREATE SCHEMA / migration lock / journal write. */
export async function verifyMigrationHistory(db: AppDatabase) {
  const history = (
    (await db.execute(
      sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at, id`,
    )) as { rows: { hash: string; created_at: string }[] }
  ).rows;
  const source = loadStagingMigrations();
  if (
    history.length !== source.length ||
    history.some(
      (r, i) => r.hash !== source[i].hash || Number(r.created_at) !== source[i].folderMillis,
    )
  )
    throw new Error(
      'Database migration history mismatch; a reviewed operator migration is required.',
    );
  return history.length;
}

export async function verifyPrivateRuntime(db: AppDatabase, expectedRole: string) {
  if (!/^dove_[a-z0-9_]+$/.test(expectedRole)) throw new Error('Invalid restricted role.');
  const role = (
    (await db.execute(sql`SELECT current_user AS name, r.rolsuper, r.rolbypassrls, r.rolcreatedb, r.rolcreaterole, r.rolreplication,
    has_schema_privilege(current_user, 'dove_private', 'CREATE') AS private_create,
    has_schema_privilege(current_user, 'public', 'CREATE') AS public_create,
    has_schema_privilege(current_user, 'drizzle', 'CREATE') AS journal_create,
    has_database_privilege(current_user, current_database(), 'CREATE') AS database_create,
    has_table_privilege(current_user, 'drizzle.__drizzle_migrations', 'INSERT,UPDATE,DELETE,TRUNCATE') AS journal_write
    FROM pg_roles r WHERE r.rolname = current_user`)) as { rows: Record<string, unknown>[] }
  ).rows[0];
  if (
    role?.name !== expectedRole ||
    Object.entries(role).some(([k, v]) => k !== 'name' && v !== false)
  )
    throw new Error('Unsafe private runtime privileges.');
  // Check the complete membership closure, not only privileges inherited today:
  // a NOINHERIT membership can still grant a dangerous SET ROLE path.
  const reachable = (
    (await db.execute(sql`WITH RECURSIVE reachable(oid) AS (
    SELECT oid FROM pg_roles WHERE rolname=current_user
    UNION SELECT m.roleid FROM pg_auth_members m JOIN reachable r ON m.member=r.oid
  ) SELECT r.rolname FROM reachable a JOIN pg_roles r ON r.oid=a.oid
    WHERE r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication
      OR EXISTS (SELECT 1 FROM pg_namespace n WHERE n.nspowner=r.oid AND n.nspname IN ('public','dove_private','drizzle','auth','storage'))
      OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relowner=r.oid AND n.nspname IN ('public','dove_private','drizzle','auth','storage'))
      OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proowner=r.oid AND n.nspname IN ('public','dove_private','drizzle','auth','storage'))
      OR has_schema_privilege(r.oid,'dove_private','CREATE') OR has_schema_privilege(r.oid,'public','CREATE')
      OR has_schema_privilege(r.oid,'drizzle','CREATE')
      OR has_table_privilege(r.oid,'drizzle.__drizzle_migrations','INSERT,UPDATE,DELETE,TRUNCATE')`)) as {
      rows: unknown[];
    }
  ).rows;
  if (reachable.length) throw new Error('Unsafe private runtime role membership/ownership.');
  const path = (
    (await db.execute(sql`SELECT current_setting('search_path') AS path`)) as {
      rows: { path: string }[];
    }
  ).rows[0]?.path.replaceAll(' ', '');
  if (path !== 'pg_catalog,dove_private,pg_temp')
    throw new Error('Unsafe private runtime search path.');
  const misplaced = (
    (await db.execute(sql`SELECT tablename FROM pg_tables WHERE schemaname='public'`)) as {
      rows: { tablename: string }[];
    }
  ).rows;
  if (misplaced.some((t) => expectedApplicationTables().includes(t.tablename)))
    throw new Error('Application tables found in public schema.');
  for (const managed of ['auth', 'storage']) {
    const accessible = (
      (await db.execute(
        sql`SELECT has_schema_privilege(current_user, oid, 'USAGE') AS access FROM pg_namespace WHERE nspname=${managed}`,
      )) as { rows: { access: boolean }[] }
    ).rows;
    if (accessible.some((r) => r.access))
      throw new Error('Unexpected runtime access to managed schemas.');
  }
  const migrationHashes = await verifyMigrationHistory(db);
  const tables = (
    (await db.execute(
      sql`SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname='dove_private' ORDER BY tablename`,
    )) as { rows: { tablename: string; rowsecurity: boolean }[] }
  ).rows;
  const expected = expectedApplicationTables();
  if (
    tables.length !== expected.length ||
    [...tables]
      .map((t) => t.tablename)
      .sort()
      .some((t, i) => t !== expected[i]) ||
    tables.some((t) => !t.rowsecurity)
  )
    throw new Error('Unexpected private schema/RLS inventory.');
  for (const browser of ['anon', 'authenticated', 'service_role']) {
    const result = (
      (await db.execute(
        sql`SELECT has_schema_privilege(${browser}, 'dove_private', 'USAGE') AS access`,
      )) as { rows: { access: boolean }[] }
    ).rows[0];
    if (result.access) throw new Error('Unexpected browser access to private schema.');
  }
  return {
    restrictedLogin: true,
    migrationHashes,
    privateTables: tables.length,
    startupDDL: false,
  };
}
