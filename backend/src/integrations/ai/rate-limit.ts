import { AppError } from '../../lib/errors.js';

type Window = { count: number; resetAt: number };

/**
 * Per-user request budgets for the AI endpoints. Every AI call costs money, so
 * this stops one client (or a bug in a client) from running up the bill.
 *
 * The counters live in memory, which is enough for a single server. If the API
 * is ever run as several instances, this should move to a shared store.
 */
export function createAiRateLimiter({
  perMinute,
  perDay,
  maxKeys = 100_000,
}: {
  perMinute: number;
  perDay: number;
  maxKeys?: number;
}) {
  if (!Number.isInteger(maxKeys) || maxKeys < 1) throw Error('Invalid limiter capacity');
  let lastPrune = -Infinity;
  const minuteWindows = new Map<string, Window>();
  const dayWindows = new Map<string, Window>();

  /** Counts one request. Returns the seconds to wait if the budget is spent. */
  function take(
    windows: Map<string, Window>,
    userId: string,
    limit: number,
    durationMs: number,
    now: number,
  ): number | null {
    let window = windows.get(userId);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + durationMs };
      windows.set(userId, window);
    }
    if (window.count >= limit) {
      return Math.max(1, Math.ceil((window.resetAt - now) / 1000));
    }
    window.count += 1;
    return null;
  }

  function prune(windows: Map<string, Window>, now: number): void {
    for (const [userId, window] of windows) {
      if (window.resetAt <= now) windows.delete(userId);
    }
  }

  return {
    snapshot() {
      return { minuteKeys: minuteWindows.size, dayKeys: dayWindows.size, maxKeys };
    },
    /** Records one AI request for the user, or throws a 429 if over budget. */
    consume(
      userId: string,
      nowOrOptions: number | { now?: number; perDay?: number } = Date.now(),
    ): void {
      const now =
        typeof nowOrOptions === 'number' ? nowOrOptions : (nowOrOptions.now ?? Date.now());
      const effectivePerDay =
        typeof nowOrOptions === 'number' ? perDay : (nowOrOptions.perDay ?? perDay);

      if (now - lastPrune >= 60_000) {
        prune(minuteWindows, now);
        prune(dayWindows, now);
        lastPrune = now;
      }
      if (
        (!minuteWindows.has(userId) && minuteWindows.size >= maxKeys) ||
        (!dayWindows.has(userId) && dayWindows.size >= maxKeys)
      ) {
        // Never evict an unexpired user's quota to make space (quota bypass).
        throw new AppError(
          503,
          'RATE_LIMIT_CAPACITY',
          'Request protection is at capacity. Try again shortly.',
          undefined,
          { 'Retry-After': '60' },
        );
      }

      const minuteWait = take(minuteWindows, userId, perMinute, 60_000, now);
      if (minuteWait !== null) {
        throw new AppError(
          429,
          'AI_RATE_LIMITED',
          `Too many AI requests. Try again in ${minuteWait} seconds.`,
          undefined,
          { 'Retry-After': String(minuteWait) },
        );
      }

      const dayWait = take(dayWindows, userId, effectivePerDay, 86_400_000, now);
      if (dayWait !== null) {
        throw new AppError(
          429,
          'AI_DAILY_LIMIT',
          `The daily limit of ${effectivePerDay} AI requests has been reached. Try again tomorrow.`,
          undefined,
          { 'Retry-After': String(dayWait) },
        );
      }
    },
  };
}
