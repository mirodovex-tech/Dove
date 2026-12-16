type Frame = { event: string; data: string };
type Transport = { writeSSE(frame: Frame): Promise<unknown>; abort(): void };

/** One outstanding write, no growing queue. Optional progress is lossy under
 * backpressure; checked terminal results are bounded/awaited. A slow browser
 * must not pin a finished AI worker or create unlimited pending write promises. */
export function createBoundedSse(
  transport: Transport,
  options: { writeTimeoutMs?: number; maxFrameBytes?: number } = {},
) {
  const { writeTimeoutMs = 5000, maxFrameBytes = 256 * 1024 } = options;
  let pending: Promise<boolean> | null = null;
  let closed = false,
    dropped = 0;
  const stop = () => {
    if (!closed) {
      closed = true;
      transport.abort();
    }
  };
  const write = (frame: Frame): Promise<boolean> => {
    if (closed || Buffer.byteLength(frame.data) > maxFrameBytes) {
      stop();
      return Promise.resolve(false);
    }
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => {
        stop();
        resolve(false);
      }, writeTimeoutMs);
      timer.unref?.();
    });
    const operation = Promise.race([
      Promise.resolve()
        .then(() => transport.writeSSE(frame))
        .then(
          () => !closed,
          () => {
            stop();
            return false;
          },
        ),
      timeout,
    ]).finally(() => {
      clearTimeout(timer);
      if (pending === operation) pending = null;
    });
    pending = operation;
    return operation;
  };
  return {
    optional(frame: Frame): boolean {
      if (closed || pending) {
        dropped++;
        return false;
      }
      void write(frame);
      return true;
    },
    async required(frame: Frame): Promise<boolean> {
      if (pending && !(await pending)) return false;
      if (closed) return false;
      return write(frame);
    },
    stop,
    snapshot() {
      return { closed, pending: pending !== null, dropped };
    },
  };
}
