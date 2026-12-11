// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/motion/dom/ticker.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * One shared requestAnimationFrame loop for the whole page. Subscribers get
 * the frame timestamp in seconds and the delta since the previous frame.
 * The loop only runs while someone is subscribed.
 */
type TickFn = (time: number, delta: number) => void;

const subscribers = new Set<TickFn>();
let frame = 0;
let last = 0;

function loop(ms: number) {
  const time = ms / 1000;
  const delta = last ? Math.min(time - last, 0.1) : 0;
  last = time;
  for (const fn of subscribers) fn(time, delta);
  frame = subscribers.size ? requestAnimationFrame(loop) : 0;
  if (!frame) last = 0;
}

export function onFrame(fn: TickFn): () => void {
  subscribers.add(fn);
  if (!frame && typeof requestAnimationFrame !== "undefined") {
    frame = requestAnimationFrame(loop);
  }
  return () => {
    subscribers.delete(fn);
    if (!subscribers.size && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    }
  };
}

/** Current time in seconds on the same timeline the ticker uses. */
export function nowSeconds(): number {
  return typeof performance !== "undefined" ? performance.now() / 1000 : 0;
}
