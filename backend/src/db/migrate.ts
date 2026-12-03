import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { config } from '../config.js';
import { createDatabase, type AppDatabase } from './client.js';

const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), '../../drizzle');

/**
 * Brings the database up to date by applying any migration files it has not
 * seen yet. Safe to call on every start: already-applied migrations are skipped.
 */
export function runMigrations(db: AppDatabase): void {
  migrate(db, { migrationsFolder });
}

// `npm run db:migrate` runs this file directly.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = createDatabase(config.databasePath);
  runMigrations(db);
  db.$client.close();
  console.log(`Migrations applied to ${config.databasePath}`);
}
