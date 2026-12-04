import { Pool } from '@neondatabase/serverless';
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
