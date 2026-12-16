import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { sql, type SQL } from 'drizzle-orm';
import type { PGlite } from '@electric-sql/pglite';
import { createDatabase, type AppDatabase } from '../src/db/client.js';
import { initializePrivateStaging, loadStagingMigrations } from '../src/db/private-staging.js';

let db: AppDatabase | undefined;
const execute = async (query: SQL) =>
  (await db!.execute(query)) as { rows: Record<string, unknown>[] };
afterEach(async () => {
  await db?.close?.();
});
const script = readFileSync(
  new URL('../../docs/capacity/staging-v2/align-private-staging.sql', import.meta.url),
  'utf8',
);

describe('reviewed staging-only additive alignment', () => {
  it('preserves historical hashes, adds two private RLS tables, denies browser access and rejects replay', async () => {
    db = createDatabase(':memory:');
    for (const role of ['anon', 'authenticated', 'service_role'])
      await execute(sql.raw(`CREATE ROLE ${role} NOLOGIN`));
    await initializePrivateStaging(db, loadStagingMigrations().slice(0, 11));
    await execute(
      sql`CREATE ROLE dove_staging_app LOGIN INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`,
    );
    await execute(sql`GRANT dove_staging_runtime TO dove_staging_app`);
    const pglite = (db as AppDatabase & { $pglite: PGlite }).$pglite;
    const before = (
      await execute(
        sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at, id`,
      )
    ).rows;
    await pglite.exec(script);
    const history = (
      await execute(
        sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at, id`,
      )
    ).rows;
    expect(history.slice(0, 11)).toEqual(before);
    expect(history).toHaveLength(12);
    expect(
      (
        await execute(
          sql`SELECT tablename FROM pg_tables WHERE schemaname='dove_private' AND rowsecurity`,
        )
      ).rows,
    ).toHaveLength(28);
    expect(
      (await execute(sql`SELECT has_schema_privilege('anon','dove_private','USAGE') AS allowed`))
        .rows,
    ).toEqual([{ allowed: false }]);
    await execute(sql`SET ROLE dove_staging_app`);
    expect(
      (await execute(sql`SELECT count(*)::int AS n FROM dove_private.whatsapp_webhook_inbox`)).rows,
    ).toEqual([{ n: 0 }]);
    await expect(
      execute(sql`CREATE TABLE dove_private.should_not_create(id integer)`),
    ).rejects.toThrow();
    await execute(sql`RESET ROLE`);
    await expect(pglite.exec(script)).rejects.toThrow('Unexpected staging baseline');
    await pglite.exec('ROLLBACK');
    expect(
      (await execute(sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`)).rows,
    ).toEqual([{ n: 12 }]);
  });
});
