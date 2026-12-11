// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/motion/clock.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Every engine reads time from a Clock and never from the wall clock
 * directly. That is what lets one animation run in real time, scrubbed by
 * scroll, or rendered frame by frame for video.
 */
export interface Clock {
  /** Seconds since the clock started. */
  now(): number;
  /** 0..1 progress for clocks that have a natural span (scroll, video). */
  progress?(): number;
  /** Normalized pointer position, 0..1 on each axis. */
  pointer?(): readonly [number, number];
}

/** Clock for video: time is a pure function of the frame number. */
export function frameClock(frame: number, fps: number, durationInFrames?: number): Clock {
  const clock: Clock = { now: () => frame / fps };
  if (durationInFrames && durationInFrames > 1) {
    clock.progress = () => Math.min(1, Math.max(0, frame / (durationInFrames - 1)));
  }
  return clock;
}

/** Clock frozen at time `t`. Used for reduced motion and posters. */
export function staticClock(t = 0, pointer: readonly [number, number] = [0.5, 0.5]): Clock {
  return { now: () => t, progress: () => 0, pointer: () => pointer };
}

/** Wraps a clock so its time runs `rate` times as fast, shifted by `offset` seconds. */
export function scaleClock(clock: Clock, rate: number, offset = 0): Clock {
  return { ...clock, now: () => clock.now() * rate + offset };
}
