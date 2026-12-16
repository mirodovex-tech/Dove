import { mkdtemp, mkdir, copyFile, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql, type SQL } from 'drizzle-orm';
import { it, expect } from 'vitest';
import { createDatabase } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { createApp } from '../src/app.js';
import { createTestHabit, registerTestUser, request } from './helpers.js';
import { todayInTimezone } from '../src/lib/dates.js';

it('upgrades populated production public baseline 12→13 once, retaining historical receipts and existing data', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'dove-public-upgrade-'));
  const db = createDatabase(':memory:');
  try {
    const source = fileURLToPath(new URL('../drizzle-pg/', import.meta.url));
    const journal = JSON.parse(await readFile(join(source, 'meta/_journal.json'), 'utf8'));
    journal.entries = journal.entries.slice(0, 12);
    await mkdir(join(folder, 'meta'));
    await writeFile(join(folder, 'meta/_journal.json'), JSON.stringify(journal));
    for (const entry of journal.entries) await copyFile(join(source, `${entry.tag}.sql`), join(folder, `${entry.tag}.sql`));
    await migrate(db as never, { migrationsFolder: folder });
    const app = createApp({ db, ai: null, ttsConfig: { provider: null } });
    const owner = await registerTestUser(app, { email: 'upgrade@example.invalid' });
    await createTestHabit(app, owner.token, { name: 'Keep existing reading' });
    const rows = async (query: SQL) => ((await db.execute(query)) as { rows: unknown[] }).rows;
    const snapshot = async () => ({
      users: (await rows(sql`SELECT * FROM users ORDER BY id`)),
      habits: (await rows(sql`SELECT * FROM habits ORDER BY id`)),
      ledger: (await rows(sql`SELECT * FROM token_ledger ORDER BY id`)),
      checkins: (await rows(sql`SELECT * FROM checkins ORDER BY id`)),
    });
    const before = await snapshot();
    const hashes = (await rows(sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`));
    expect(hashes).toHaveLength(12);
    await runMigrations(db);
    expect(await snapshot()).toEqual(before);
    const after = (await rows(sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`));
    expect(after).toHaveLength(13); expect(after.slice(0,12)).toEqual(hashes);
    const saved = await request(app, '/api/v1/day-plans', { method: 'POST', token: owner.token, body: {
      requestId: randomUUID(), confirmed: true, plan: { date: todayInTimezone('UTC'), items: [{ kind: 'task', name: 'One new focus', durationMinutes: 15, startTime: null }] },
    } });
    expect(saved.status).toBe(200);
    await runMigrations(db);
    expect((await rows(sql`SELECT hash FROM drizzle.__drizzle_migrations`))).toHaveLength(13);
    expect(((await request(app, '/api/v1/day-plans', { token: owner.token })).body.plan).id).toBe(saved.body.id);
    expect(await snapshot()).toEqual(before);
  } finally { await db.close?.(); await rm(folder, { recursive: true, force: true }); }
});
