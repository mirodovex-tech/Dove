import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { readMigrationFiles, type MigrationMeta } from 'drizzle-orm/migrator';
import type { AppDatabase } from './client.js';

const folder = join(dirname(fileURLToPath(import.meta.url)), '../../drizzle-pg');
const quote = (value: string) => '"' + value.replaceAll('"', '""') + '"';
export const loadStagingMigrations = () => readMigrationFiles({ migrationsFolder: folder });

/**
 * Empty-staging initializer, NOT a production migrator or data-transfer tool.
 * Historical migrations explicitly reference public.users, so replay and table
 * relocation must commit together. No sensitive application table is committed
 * to public. Original migration contents, hashes and timestamps are preserved.
 */
export async function initializePrivateStaging(
  db: AppDatabase,
  migrations: MigrationMeta[] = loadStagingMigrations(),
) {
  if (!migrations.length) throw new Error('Refusing an empty migration baseline.');
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(648392, 1)`);
    await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
    await tx.execute(sql`SET LOCAL statement_timeout = '60s'`);
    const before = await tx.execute(
      sql`SELECT n.nspname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('public', 'dove_private', 'drizzle') AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')`,
    );
    if ((before as { rows: unknown[] }).rows.length)
      throw new Error(
        'Staging must be empty: existing relations or migration history found. Nothing changed.',
      );
    const roles = await tx.execute(
      sql`SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')`,
    );
    if ((roles as { rows: unknown[] }).rows.length !== 3)
      throw new Error('Expected Supabase access roles are missing.');
    await tx.execute(sql`CREATE SCHEMA IF NOT EXISTS dove_private`);
    await tx.execute(
      sql`REVOKE ALL ON SCHEMA dove_private FROM PUBLIC, anon, authenticated, service_role`,
    );
    await tx.execute(sql`CREATE SCHEMA drizzle`);
    await tx.execute(
      sql`REVOKE ALL ON SCHEMA drizzle FROM PUBLIC, anon, authenticated, service_role`,
    );
    await tx.execute(
      sql`CREATE TABLE drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)`,
    );
    await tx.execute(sql`SELECT set_config('search_path', 'public', true)`);
    const expected = new Set<string>();
    for (const migration of migrations) {
      for (const statement of migration.sql) {
        for (const match of statement.matchAll(
          /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"([a-z_]+)"/gi,
        ))
          expected.add(match[1]);
        if (statement.trim()) await tx.execute(sql.raw(statement));
      }
      await tx.execute(
        sql`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES (${migration.hash}, ${migration.folderMillis})`,
      );
    }
    const created = await tx.execute(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    const tables = (created as { rows: { tablename: string }[] }).rows.map((r) => r.tablename);
    if (!tables.length || tables.length !== expected.size || tables.some((t) => !expected.has(t)))
      throw new Error('Baseline table inventory does not match the migration source.');
    for (const table of tables)
      await tx.execute(sql.raw(`ALTER TABLE public.${quote(table)} SET SCHEMA dove_private`));
    // Existing explicit grants follow relations when moved; remove them as well.
    for (const schema of ['dove_private', 'drizzle']) {
      for (const type of ['TABLES', 'SEQUENCES', 'FUNCTIONS']) {
        await tx.execute(
          sql.raw(
            `REVOKE ALL ON ALL ${type} IN SCHEMA ${quote(schema)} FROM PUBLIC, anon, authenticated, service_role`,
          ),
        );
        await tx.execute(
          sql.raw(
            `ALTER DEFAULT PRIVILEGES IN SCHEMA ${quote(schema)} REVOKE ALL ON ${type} FROM PUBLIC, anon, authenticated, service_role`,
          ),
        );
      }
    }
    // The backend-only role cannot log in, inherit privileged roles, bypass RLS,
    // create tables, or manage auth/storage. Used for SET ROLE smoke tests only.
    const existingRuntime = await tx.execute(
      sql`SELECT 1 FROM pg_roles WHERE rolname = 'dove_staging_runtime'`,
    );
    if ((existingRuntime as { rows: unknown[] }).rows.length)
      throw new Error('Unexpected existing staging runtime role.');
    await tx.execute(
      sql`CREATE ROLE dove_staging_runtime NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`,
    );
    await tx.execute(sql`GRANT dove_staging_runtime TO CURRENT_USER WITH INHERIT FALSE, SET TRUE`);
    await tx.execute(sql`GRANT USAGE ON SCHEMA dove_private TO dove_staging_runtime`);
    await tx.execute(
      sql`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA dove_private TO dove_staging_runtime`,
    );
    await tx.execute(
      sql`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA dove_private TO dove_staging_runtime`,
    );
    await tx.execute(sql`GRANT USAGE ON SCHEMA drizzle TO dove_staging_runtime`);
    await tx.execute(sql`GRANT SELECT ON drizzle.__drizzle_migrations TO dove_staging_runtime`);
    return {
      schema: 'dove_private',
      migrations: migrations.length,
      tables,
      stagingRuntimeRole: 'dove_staging_runtime',
      productionDataCopied: false,
    };
  });
}
