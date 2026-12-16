/** One-clip lookahead, not a fan-out synthesiser. Call prefetch only after the
 * current checked clip is ready. Cancellation aborts I/O; stale values never hand
 * off for playback. A speculative failure is observed, then surfaced on take.
 */
export function createClipQueue<T>(
  texts: string[],
  load: (text: string, signal: AbortSignal) => Promise<T>,
) {
  const controller = new AbortController();
  let index = 0;
  let pending: { index: number; promise: Promise<{ text: string; value: T }> } | null = null;
  const prepare = () => {
    if (controller.signal.aborted || index >= texts.length) return null;
    if (!pending || pending.index !== index) {
      const text = texts[index];
      const promise = Promise.resolve()
        .then(() => {
          if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
          return load(text, controller.signal);
        })
        .then((value) => {
          if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
          return { text, value };
        });
      void promise.catch(() => {});
      pending = { index, promise };
    }
    return pending.promise;
  };
  return {
    take() {
      const promise = prepare();
      if (promise) {
        index++;
        pending = null;
      }
      return promise;
    },
    prefetch() {
      void prepare();
    },
    cancel() {
      controller.abort();
      pending = null;
    },
  };
}
