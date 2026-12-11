// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/media/decode/frame-cache.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Small LRU keyed by timestamp. Decoded VideoFrames pin decoder memory (and
 * often a slot in a fixed hardware pool), so evicted entries are closed the
 * moment they fall out instead of waiting for GC.
 */

export type Closable = { close(): void };

export class FrameCache<T extends Closable = Closable> {
  private cap: number;
  // Map iteration order is insertion order, so the first key is the oldest.
  private map = new Map<number, T>();

  constructor(capacity = 8) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error(`FrameCache capacity must be a positive integer, got ${capacity}`);
    this.cap = capacity;
  }

  get capacity(): number {
    return this.cap;
  }

  /**
   * Changes the capacity, closing the oldest entries past it. Zero is allowed
   * (nothing is kept): a hardware decoder whose output pool is smaller than
   * the cache may need every slot back.
   */
  resize(capacity: number): void {
    if (!Number.isInteger(capacity) || capacity < 0) throw new Error(`FrameCache capacity must be a non-negative integer, got ${capacity}`);
    this.cap = capacity;
    this.trim();
  }

  /** Closes the least recently used entry; false when empty. */
  evictOldest(): boolean {
    const first = this.map.entries().next();
    if (first.done) return false;
    const [k, v] = first.value;
    this.map.delete(k);
    v.close();
    return true;
  }

  get size(): number {
    return this.map.size;
  }

  has(key: number): boolean {
    return this.map.has(key);
  }

  /** Returns the entry and marks it most recently used. */
  get(key: number): T | undefined {
    const v = this.map.get(key);
    if (v === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, v);
    return v;
  }

  /** Reads without touching recency. */
  peek(key: number): T | undefined {
    return this.map.get(key);
  }

  /** Inserts (replacing and closing any previous value under `key`), evicting the oldest past capacity. */
  set(key: number, value: T): void {
    const prev = this.map.get(key);
    if (prev !== undefined) {
      this.map.delete(key);
      if (prev !== value) prev.close();
    }
    this.map.set(key, value);
    this.trim();
  }

  private trim(): void {
    while (this.map.size > this.cap) this.evictOldest();
  }

  delete(key: number): boolean {
    const v = this.map.get(key);
    if (v === undefined) return false;
    this.map.delete(key);
    v.close();
    return true;
  }

  /** Keys from least to most recently used. */
  keys(): number[] {
    return [...this.map.keys()];
  }

  clear(): void {
    for (const v of this.map.values()) v.close();
    this.map.clear();
  }
}
