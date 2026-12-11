// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/shared-source.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Ref-counted cache of async resources keyed by string. <OffthreadVideo> uses
 * it so layers with the same src (several layers, Loop iterations, remounting
 * Sequences) share one fetched, demuxed VideoSource instead of each loading
 * the whole file. The last release schedules the close; acquiring again before
 * it runs keeps the resource. Pure: the scheduler is injected, so it runs
 * under `node --test`.
 */

export type Lease<T> = {
  /** Resolves with the shared resource (rejects if opening failed). */
  value: Promise<T>;
  /** Gives the lease back. Safe to call more than once. */
  release: () => void;
};

/** Runs `fn` later; returns a canceller. */
export type Schedule = (fn: () => void) => () => void;

type Entry<T> = {
  value: Promise<T>;
  refs: number;
  cancelClose: (() => void) | null;
};

export type SharedCache<T> = {
  acquire: (key: string) => Lease<T>;
  /** Live entries (held or awaiting their delayed close). */
  size: () => number;
};

export function createSharedCache<T>(open: (key: string) => Promise<T>, close: (value: T) => void, schedule: Schedule): SharedCache<T> {
  const entries = new Map<string, Entry<T>>();

  const dispose = (key: string, e: Entry<T>) => {
    if (entries.get(key) === e) entries.delete(key);
    e.value.then(close, () => {});
  };

  return {
    acquire(key) {
      let e = entries.get(key);
      if (!e) {
        const created: Entry<T> = { value: open(key), refs: 0, cancelClose: null };
        // A failed open is not cached: the next acquire retries.
        created.value.catch(() => {
          if (entries.get(key) === created) entries.delete(key);
        });
        entries.set(key, created);
        e = created;
      }
      const entry = e;
      entry.refs++;
      if (entry.cancelClose) {
        entry.cancelClose();
        entry.cancelClose = null;
      }
      let released = false;
      return {
        value: entry.value,
        release() {
          if (released) return;
          released = true;
          entry.refs--;
          if (entry.refs > 0) return;
          entry.cancelClose = schedule(() => {
            entry.cancelClose = null;
            if (entry.refs === 0) dispose(key, entry);
          });
        },
      };
    },
    size: () => entries.size,
  };
}

/** Default scheduler: a short timer, enough to bridge a remount. */
export const delayedSchedule =
  (ms: number): Schedule =>
  (fn) => {
    const t = setTimeout(fn, ms);
    return () => clearTimeout(t);
  };
