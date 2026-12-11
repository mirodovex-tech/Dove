// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/media/audio/steps.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Sliced DSP: the long offline passes (WSOLA stretch, band-limited resampling)
 * are written as generators that yield every few thousand samples of work.
 * `drain` runs one to completion in a single call (the export mixer, tests);
 * `runSliced` runs it in time-boxed slices so a browser can keep drawing
 * frames while a long sound is processed. Both give the same samples.
 */

/** A pass that yields between slices of work and returns its result. */
export type Steps<T> = Generator<void, T, void>;

/** Runs a sliced pass synchronously. */
export function drain<T>(g: Steps<T>): T {
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

/**
 * Runs a sliced pass, giving the thread back (`pause`) whenever a slice has
 * taken `budgetMs` by `now`. Pure: the caller supplies the clock and the pause.
 */
export async function runSliced<T>(g: Steps<T>, budgetMs: number, now: () => number, pause: () => Promise<void>): Promise<T> {
  let start = now();
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
    if (now() - start >= budgetMs) {
      await pause();
      start = now();
    }
  }
}
