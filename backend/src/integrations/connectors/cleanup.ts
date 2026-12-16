import { and, eq, inArray, lt } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { connectionRequests, connectorActions } from '../../db/schema.js';

/** Safe on concurrent instances. No provider calls, retries, or content logging. */
export async function cleanupConnectorData(db: AppDatabase, now = new Date()) {
  const time = now.toISOString();
  await db.delete(connectionRequests).where(lt(connectionRequests.expiresAt, time));
  await db
    .update(connectorActions)
    .set({ status: 'expired', payload: '{}', updatedAt: time })
    .where(and(eq(connectorActions.status, 'pending'), lt(connectorActions.expiresAt, time)));
  // A process may have stopped after claiming a send. Never requeue it.
  await db
    .update(connectorActions)
    .set({ status: 'outcome_unknown', payload: '{}', updatedAt: time })
    .where(
      and(
        eq(connectorActions.status, 'executing'),
        lt(connectorActions.updatedAt, new Date(now.getTime() - 300_000).toISOString()),
      ),
    );
  await db
    .delete(connectorActions)
    .where(
      and(
        inArray(connectorActions.status, ['completed', 'cancelled', 'expired', 'outcome_unknown']),
        lt(connectorActions.updatedAt, new Date(now.getTime() - 30 * 86400_000).toISOString()),
      ),
    );
}
