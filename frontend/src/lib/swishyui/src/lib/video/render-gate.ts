// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/render-gate.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Render readiness: anything still loading (fonts, images, media seeks, GPU
 * backends, user code via delayRender) holds the frame until it is done, so
 * a captured frame is never half-loaded. The frame renderer awaits
 * `waitForRender()` after every seek.
 */

type Handle = { id: number; label: string; timer?: ReturnType<typeof setTimeout> };

type GateState = {
  next: number;
  pending: Map<number, Handle>;
  waiters: Set<() => void>;
  error: Error | null;
  onError: Set<(e: Error) => void>;
};

const KEY = "__suiRenderGate";
const g = globalThis as unknown as Record<string, GateState | undefined>;
const state: GateState = (g[KEY] ??= { next: 1, pending: new Map(), waiters: new Set(), error: null, onError: new Set() });

export const DEFAULT_TIMEOUT_MS = 30_000;

export type DelayRenderOptions = {
  /** Fail the render if not continued within this time. */
  timeoutInMilliseconds?: number;
  /** Informational: how many retries the caller will make. */
  retries?: number;
};

function settle() {
  if (state.pending.size) return;
  const list = [...state.waiters];
  state.waiters.clear();
  list.forEach((w) => w());
}

/** Holds the current frame until `continueRender(handle)`. */
export function delayRender(label = "delayRender()", options: DelayRenderOptions = {}): number {
  const id = state.next++;
  const handle: Handle = { id, label };
  const ms = options.timeoutInMilliseconds ?? DEFAULT_TIMEOUT_MS;
  if (Number.isFinite(ms) && typeof setTimeout !== "undefined") {
    handle.timer = setTimeout(() => {
      if (state.pending.has(id)) cancelRender(new Error(`A delayRender() "${label}" was not cleared after ${ms}ms. Call continueRender(${id}) once it has loaded, or raise timeoutInMilliseconds.`));
    }, ms);
  }
  state.pending.set(id, handle);
  return id;
}

export function continueRender(handle: number): void {
  if (typeof handle !== "number") throw new TypeError(`continueRender() expects the number returned by delayRender(), got ${typeof handle}`);
  const h = state.pending.get(handle);
  if (!h) return;
  if (h.timer) clearTimeout(h.timer);
  state.pending.delete(handle);
  settle();
}

/** Aborts the render with an error (shown by the renderer and the player). */
export function cancelRender(error: unknown): void {
  const e = error instanceof Error ? error : new Error(String(error));
  state.error = e;
  for (const h of state.pending.values()) if (h.timer) clearTimeout(h.timer);
  state.pending.clear();
  state.onError.forEach((fn) => fn(e));
  settle();
}

export function pendingRenders(): { id: number; label: string }[] {
  return [...state.pending.values()].map(({ id, label }) => ({ id, label }));
}

export function renderError(): Error | null {
  return state.error;
}

export function resetRenderGate(): void {
  for (const h of state.pending.values()) if (h.timer) clearTimeout(h.timer);
  state.pending.clear();
  state.error = null;
}

export function onRenderError(fn: (e: Error) => void): () => void {
  state.onError.add(fn);
  return () => state.onError.delete(fn);
}

/** Resolves once nothing holds the frame; rejects if the render was cancelled. */
export function waitForRender(): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => (state.error ? reject(state.error) : resolve());
    if (!state.pending.size) return done();
    state.waiters.add(done);
  });
}
