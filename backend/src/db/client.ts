import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';

export type AppDatabase = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

/**
 * Opens the SQLite database, creating the file and its folder if needed.
 * Pass ':memory:' (in tests) for an isolated database that disappears on close.
 */
export function createDatabase(path: string): AppDatabase {
  if (path !== ':memory:') {
    mkdirSync(dirname(resolve(path)), { recursive: true });
  }

  const sqlite = new Database(path);
  // Readers no longer block the writer, which keeps the API responsive.
  sqlite.pragma('journal_mode = WAL');
  // SQLite ignores foreign keys unless this is switched on per connection.
  sqlite.pragma('foreign_keys = ON');
  // Wait for a lock to clear instead of failing immediately.
  sqlite.pragma('busy_timeout = 5000');

  return drizzle(sqlite, { schema });
}
