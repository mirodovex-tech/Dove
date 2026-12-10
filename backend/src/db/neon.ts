import ws from 'ws';
import { Pool, neonConfig } from '@neondatabase/serverless';

// Node < 22 has no global WebSocket; Neon's serverless driver needs one.
// This only matters outside edge runtimes (Vercel/CF provide it natively).
if (typeof (globalThis as { WebSocket?: unknown }).WebSocket === 'undefined') {
  (neonConfig as { webSocketConstructor?: unknown }).webSocketConstructor = ws;
}
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema.js';

export type AppDatabase = PgDatabase<PgQueryResultHKT, typeof schema> & {
  close?: () => Promise<void>;
};

export type NeonAppDatabase = NeonDatabase<typeof schema> & {
  close: () => Promise<void>;
};

export function createNeonDatabase(databaseUrl: string): NeonAppDatabase {
  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool, { schema }) as unknown as NeonAppDatabase;
  db.close = () => pool.end();
  return db;
}
