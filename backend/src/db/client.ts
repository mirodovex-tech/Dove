import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import pg from 'pg';
import { createNeonDatabase, type AppDatabase } from './neon.js';
import * as schema from './schema.js';

export type { AppDatabase };

/**
 * Opens the PostgreSQL database:
 * - If `target` is a Neon URL (`*.neon.tech`), uses `@neondatabase/serverless`.
 * - If `target` is any other PostgreSQL URL (`postgres://` or `postgresql://`, e.g. Sevalla Managed PostgreSQL),
 *   uses standard `pg.Pool` + `drizzle-orm/node-postgres`.
 * - Otherwise opens an embedded PGlite PostgreSQL instance (`:memory:` in tests, or local folder in dev).
 */
export function createDatabase(target: string = ':memory:'): AppDatabase {
  if (target.startsWith('postgres://') || target.startsWith('postgresql://')) {
    if (target.includes('.neon.tech')) {
      return createNeonDatabase(target);
    }

    const useSsl =
      target.includes('sslmode=require') ||
      (!target.includes('localhost') &&
        !target.includes('127.0.0.1') &&
        !target.includes('.svc.cluster.local') &&
        !target.includes('sslmode=disable'));

    const pool = new pg.Pool({
      connectionString: target,
      ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      max: 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      allowExitOnIdle: false,
    });
    const db = drizzlePg(pool, { schema }) as unknown as AppDatabase & { $pgPool?: pg.Pool };
    db.$pgPool = pool;
    db.close = () => pool.end();
    return db;
  }

  let dataDir: string | undefined;
  if (target !== ':memory:') {
    const resolved = resolve(target);
    mkdirSync(dirname(resolved), { recursive: true });
    dataDir = resolved;
  }

  const pglite = new PGlite(dataDir);
  const db = drizzlePglite(pglite, { schema }) as unknown as AppDatabase & { $pglite?: PGlite };
  db.$pglite = pglite;
  db.close = () => pglite.close();
  return db;
}
