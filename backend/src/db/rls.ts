import { sql } from 'drizzle-orm';
import type { AppDatabase } from './client.js';

/**
 * Executes a callback inside a PostgreSQL transaction with `app.current_user_id`
 * scoped for Row-Level Security (RLS) policies.
 */
export async function withRlsContext<T>(
  db: AppDatabase,
  userId: string,
  fn: (tx: AppDatabase) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.current_user_id', ${userId}, true)`);
    return fn(tx as unknown as AppDatabase);
  });
}
