import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { migrate as migrateNeon } from 'drizzle-orm/neon-serverless/migrator';
import type { NeonDatabase } from 'drizzle-orm/neon-serverless';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate as migrateNodePg } from 'drizzle-orm/node-postgres/migrator';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { config } from '../config.js';
import { createDatabase, type AppDatabase } from './client.js';
import type * as schema from './schema.js';

const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), '../../drizzle-pg');

/**
 * Brings the PostgreSQL database up to date by applying pending migrations in `./drizzle-pg`.
 */
export async function runMigrations(db: AppDatabase): Promise<void> {
  if ('$pglite' in db && db.$pglite) {
    await migratePglite(db as unknown as PgliteDatabase<typeof schema>, { migrationsFolder });
  } else if ('$pgPool' in db && db.$pgPool) {
    await migrateNodePg(db as unknown as NodePgDatabase<typeof schema>, { migrationsFolder });
  } else {
    await migrateNeon(db as unknown as NeonDatabase<typeof schema>, { migrationsFolder });
  }
}

// `npm run db:migrate` runs this file directly.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = createDatabase(config.databaseUrl ?? config.databasePath);
  await runMigrations(db);
  await db.close?.();
  console.log(`Migrations applied to ${config.databaseUrl ? 'PostgreSQL' : config.databasePath}`);
}
