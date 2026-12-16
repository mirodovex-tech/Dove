import { AppError } from './errors.js';

/** Bounded local period counters. Keys include the caller's actual day/month.
 * Retention must exceed that period (including timezone differences). Never
 * evict active counters to make room, which would silently reset a quota. */
export function createPeriodCounter(retentionMs: number, maxKeys = 100_000) {
  const counts = new Map<string, { count: number; expires: number }>();
  let lastPrune = -Infinity;
  return {
    take(key: string, limit: number, now = Date.now()): boolean {
      if (now - lastPrune >= 60_000) {
        for (const [id, entry] of counts) if (entry.expires <= now) counts.delete(id);
        lastPrune = now;
      }
      if (limit <= 0) return false;
      const entry = counts.get(key);
      const current = entry && entry.expires > now ? entry : undefined;
      if (current && current.count >= limit) return false;
      if (!entry && counts.size >= maxKeys)
        throw new AppError(
          503,
          'RATE_LIMIT_CAPACITY',
          'Usage protection is at capacity. Try again shortly.',
          undefined,
          { 'Retry-After': '60' },
        );
      counts.set(key, {
        count: (current?.count ?? 0) + 1,
        expires: current?.expires ?? now + retentionMs,
      });
      return true;
    },
    snapshot() {
      return { keys: counts.size, maxKeys };
    },
  };
}
