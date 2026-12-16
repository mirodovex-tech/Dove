import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase, type AppDatabase } from '../src/db/client.js';
import { verifyMigrationHistory } from '../src/db/private-runtime.js';
import { initializePrivateStaging, loadStagingMigrations } from '../src/db/private-staging.js';
let db: AppDatabase;
beforeEach(async () => {
  db = createDatabase(':memory:');
  for (const role of ['anon', 'authenticated', 'service_role'])
    await db.execute(sql.raw(`CREATE ROLE ${role} NOLOGIN`));
  await db.execute(sql`CREATE SCHEMA dove_private`);
});
afterEach(async () => {
  await db.close?.();
});
async function rows(query: string) {
  return ((await db.execute(sql.raw(query))) as { rows: Record<string, any>[] }).rows;
}

describe('empty Supabase staging initializer', () => {
  it('atomically installs private baseline and preserves original Drizzle migration hashes', async () => {
    const result = await initializePrivateStaging(db);
    expect(result.tables).toHaveLength(28);
    expect(result.migrations).toBe(12);
    expect(await rows("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).toEqual([]);
    const journal = await rows(
      'SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at',
    );
    expect(journal.map((r) => r.hash)).toEqual(loadStagingMigrations().map((m) => m.hash));
    expect(journal.map((r) => Number(r.created_at))).toEqual(
      loadStagingMigrations().map((m) => m.folderMillis),
    );
    const externalForeignKeys = await rows(
      "SELECT conname FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace JOIN pg_class referenced ON referenced.oid = c.confrelid JOIN pg_namespace rn ON rn.oid = referenced.relnamespace WHERE n.nspname = 'dove_private' AND c.contype = 'f' AND rn.nspname <> 'dove_private'",
    );
    expect(externalForeignKeys).toEqual([]);
    await db.execute(sql`SET search_path TO dove_private, public`);
    // Read-only history verification replaces generic migration replay for private schemas.
    expect(await verifyMigrationHistory(db)).toBe(12);
    expect(
      await rows('SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at'),
    ).toEqual(journal);
    expect(
      (await rows("SELECT count(*) AS count FROM pg_tables WHERE schemaname = 'dove_private'"))[0]
        .count,
    ).toBe(28);
  });
  it('denies browser roles, including explicit grants that followed relocated tables', async () => {
    await initializePrivateStaging(db);
    for (const role of ['anon', 'authenticated', 'service_role']) {
      expect(
        (await rows(`SELECT has_schema_privilege('${role}', 'dove_private', 'USAGE') AS access`))[0]
          .access,
      ).toBe(false);
      expect(
        (
          await rows(
            `SELECT has_table_privilege('${role}', 'dove_private.connected_apps', 'SELECT') AS access`,
          )
        )[0].access,
      ).toBe(false);
    }
    await db.execute(sql`SET ROLE anon`);
    await expect(db.execute(sql`SELECT * FROM dove_private.users`)).rejects.toThrow();
    await db.execute(sql`RESET ROLE`);
    const role = (
      await rows(
        "SELECT rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = 'dove_staging_runtime'",
      )
    )[0];
    expect(Object.values(role).every((v) => v === false)).toBe(true);
  });
  it('refuses an existing database without changing any table or data', async () => {
    await db.execute(sql`CREATE TABLE public.do_not_touch (id integer)`);
    await db.execute(sql`INSERT INTO public.do_not_touch VALUES (7)`);
    await expect(initializePrivateStaging(db)).rejects.toThrow('must be empty');
    expect(await rows('SELECT * FROM public.do_not_touch')).toEqual([{ id: 7 }]);
    expect(await rows("SELECT tablename FROM pg_tables WHERE schemaname = 'dove_private'")).toEqual(
      [],
    );
  });
  it('refuses to replay a baseline on an already initialized staging project', async () => {
    await initializePrivateStaging(db);
    await expect(initializePrivateStaging(db)).rejects.toThrow('must be empty');
    expect(await rows('SELECT count(*) AS count FROM drizzle.__drizzle_migrations')).toEqual([
      { count: 12 },
    ]);
  });
  it('rolls back tables and journal together if a later migration fails', async () => {
    const migrations = loadStagingMigrations();
    migrations[migrations.length - 1] = {
      ...migrations.at(-1)!,
      sql: [...migrations.at(-1)!.sql, 'SELECT * FROM nonexistent_rehearsal_table'],
    };
    await expect(initializePrivateStaging(db, migrations)).rejects.toThrow();
    expect(
      await rows(
        "SELECT tablename FROM pg_tables WHERE schemaname IN ('public', 'dove_private', 'drizzle')",
      ),
    ).toEqual([]);
    expect(
      await rows("SELECT rolname FROM pg_roles WHERE rolname = 'dove_staging_runtime'"),
    ).toEqual([]);
  });
  it('runs existing registration/login/profile APIs against private tables under restricted server role', async () => {
    await initializePrivateStaging(db);
    await db.execute(sql`SET search_path TO dove_private, public`);
    await db.execute(sql`SET ROLE dove_staging_runtime`);
    const app = createApp({ db, ai: null, ttsConfig: { provider: null } });
    const signup = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Staging fixture',
        email: 'private-staging@example.com',
        password: 'StagingFixture123!',
        isAtLeast13: true,
        acceptedTerms: true,
      }),
    });
    expect(signup.status).toBe(201);
    const session = (await signup.json()) as { accessToken: string };
    expect(
      (
        await app.request('/api/v1/auth/me', {
          headers: { Authorization: `Bearer ${session.accessToken}` },
        })
      ).status,
    ).toBe(200);
    const login = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'private-staging@example.com',
        password: 'StagingFixture123!',
      }),
    });
    expect(login.status).toBe(200);
    await expect(
      db.execute(sql`CREATE TABLE dove_private.unauthorized_ddl (id integer)`),
    ).rejects.toThrow();
    await db.execute(sql`RESET ROLE`);
  });
});
