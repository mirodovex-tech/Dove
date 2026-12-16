import { AppError } from './errors.js';

/** Process-local, non-queuing admission. Release in the actual worker's finally,
 * never just because a browser disconnected or response headers were sent. */
export function createWorkGate(
  maxActive: number,
  maxPerKey: number,
  code: string,
  message: string,
) {
  if (
    !Number.isInteger(maxActive) ||
    maxActive < 1 ||
    !Number.isInteger(maxPerKey) ||
    maxPerKey < 1
  )
    throw Error('Invalid work gate');
  const keys = new Map<string, number>();
  let active = 0,
    peak = 0,
    rejected = 0;
  return {
    acquire(key: string) {
      if (active >= maxActive || (keys.get(key) ?? 0) >= maxPerKey) {
        rejected++;
        throw new AppError(503, code, message, undefined, { 'Retry-After': '2' });
      }
      active++;
      peak = Math.max(peak, active);
      keys.set(key, (keys.get(key) ?? 0) + 1);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        active--;
        const remaining = (keys.get(key) ?? 1) - 1;
        if (remaining > 0) keys.set(key, remaining);
        else keys.delete(key);
      };
    },
    snapshot() {
      return {
        active,
        peak,
        rejected,
        keys: keys.size,
        maxActive,
        maxPerKey,
        scope: 'process-local' as const,
      };
    },
  };
}

/** Bound local stream resources and hold a permit until reading or cancellation
 * settles. Cancellation is not proof that a remote provider stopped billing.
 * A broken source that refuses cancellation deliberately retains its permit. */
export function holdStreamLease(
  source: ReadableStream<Uint8Array>,
  release: () => void,
  options: { idleMs?: number; lifetimeMs?: number; maxBytes?: number } = {},
): ReadableStream<Uint8Array> {
  const { idleMs = 15_000, lifetimeMs = 60_000, maxBytes = 8 * 1024 * 1024 } = options;
  const reader = source.getReader();
  let stopped = false,
    bytes = 0,
    idle: ReturnType<typeof setTimeout>,
    lifetime: ReturnType<typeof setTimeout>;
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const cleanup = () => {
    clearTimeout(idle);
    clearTimeout(lifetime);
  };
  const cancel = async (reason?: unknown) => {
    if (stopped) return;
    stopped = true;
    cleanup();
    try {
      await reader.cancel(reason);
    } finally {
      release();
    }
  };
  const expire = () => {
    if (stopped) return;
    controller.error(
      new AppError(503, 'VOICE_STREAM_LIMIT', 'Voice streaming stopped at its resource limit.'),
    );
    void cancel('voice stream resource limit').catch(() => {});
  };
  const resetIdle = () => {
    clearTimeout(idle);
    idle = setTimeout(expire, idleMs);
    idle.unref?.();
  };
  return new ReadableStream<Uint8Array>(
    {
      start(target) {
        controller = target;
        resetIdle();
        lifetime = setTimeout(expire, lifetimeMs);
        lifetime.unref?.();
      },
      async pull(target) {
        resetIdle();
        try {
          const item = await reader.read();
          if (stopped) return;
          if (item.done) {
            stopped = true;
            cleanup();
            release();
            target.close();
            return;
          }
          bytes += item.value.byteLength;
          if (bytes > maxBytes) {
            expire();
            return;
          }
          target.enqueue(item.value);
          resetIdle();
        } catch (error) {
          if (stopped) return;
          stopped = true;
          cleanup();
          release();
          target.error(error);
        }
      },
      cancel,
    },
    { highWaterMark: 0 },
  );
}
