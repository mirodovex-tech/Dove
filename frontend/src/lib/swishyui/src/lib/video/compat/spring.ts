// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/compat/spring.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Frame-based spring with Remotion's semantics (defaults damping 10, mass 1,
 * stiffness 100; integrated frame by frame from rest; over-damped configs use
 * the critically damped solution). Our own implementation of the damped
 * harmonic oscillator; `src/lib/motion/spring.ts` remains the native API.
 */

export type SpringConfig = { damping: number; mass: number; stiffness: number; overshootClamping: boolean };

export const DEFAULT_SPRING: SpringConfig = { damping: 10, mass: 1, stiffness: 100, overshootClamping: false };

type State = { t: number; x: number; v: number };

function resolve(config: Partial<SpringConfig> = {}): SpringConfig {
  return {
    damping: config.damping ?? DEFAULT_SPRING.damping,
    mass: config.mass ?? DEFAULT_SPRING.mass,
    stiffness: config.stiffness ?? DEFAULT_SPRING.stiffness,
    overshootClamping: config.overshootClamping ?? DEFAULT_SPRING.overshootClamping,
  };
}

/** Advances position/velocity toward 1 by `ms` milliseconds (capped at 64ms per step). */
function step(s: State, nowMs: number, c: SpringConfig): State {
  if (c.damping <= 0) throw new Error("spring damping must be greater than 0, otherwise the spring never settles");
  const dt = Math.min(nowMs - s.t, 64) / 1000;
  const x0 = 1 - s.x; // distance to target
  const v0 = -s.v;
  const w0 = Math.sqrt(c.stiffness / c.mass);
  const zeta = c.damping / (2 * Math.sqrt(c.stiffness * c.mass));
  if (zeta < 1) {
    const w1 = w0 * Math.sqrt(1 - zeta * zeta);
    const env = Math.exp(-zeta * w0 * dt);
    const a = (v0 + zeta * w0 * x0) / w1;
    const offset = env * (a * Math.sin(w1 * dt) + x0 * Math.cos(w1 * dt));
    const vel = zeta * w0 * offset - env * (Math.cos(w1 * dt) * (v0 + zeta * w0 * x0) - w1 * x0 * Math.sin(w1 * dt));
    return { t: nowMs, x: 1 - offset, v: vel };
  }
  const env = Math.exp(-w0 * dt);
  return { t: nowMs, x: 1 - env * (x0 + (v0 + w0 * x0) * dt), v: env * (v0 * (dt * w0 - 1) + dt * x0 * w0 * w0) };
}

const cache = new Map<string, State>();

/** Raw unit spring (0 → 1) at a possibly fractional frame. */
export function springState(frame: number, fps: number, config: Partial<SpringConfig> = {}): { value: number; velocity: number } {
  const c = resolve(config);
  const key = `${frame}|${fps}|${c.damping}|${c.mass}|${c.stiffness}`;
  let s = cache.get(key);
  if (!s) {
    s = { t: 0, x: 0, v: 0 };
    const f = Math.max(0, frame);
    // Integer steps up to floor(f); the last step lands on f itself (Remotion's order).
    const last = Math.floor(f);
    for (let i = 0; i <= last; i++) s = step(s, ((i === last ? f : i) / fps) * 1000, c);
    if (cache.size > 20000) cache.clear();
    cache.set(key, s);
  }
  return { value: s.x, velocity: s.v };
}

/** Frames until the spring stays within `threshold` of 1 for 20 consecutive frames. */
export function measureSpring({ fps, config = {}, threshold = 0.005 }: { fps: number; config?: Partial<SpringConfig>; threshold?: number }): number {
  if (typeof threshold !== "number" || Number.isNaN(threshold) || threshold < 0) throw new TypeError(`invalid threshold ${threshold}`);
  if (threshold === 0) return Infinity;
  if (threshold === 1) return 0;
  let frame = 0;
  const off = () => Math.abs(springState(frame, fps, config).value - 1);
  while (off() >= threshold) frame++;
  let finished = frame;
  for (let i = 0; i < 20; i++) {
    frame++;
    if (off() >= threshold) {
      i = 0;
      finished = frame + 1;
    }
  }
  return finished;
}

export type SpringOptions = {
  frame: number;
  fps: number;
  config?: Partial<SpringConfig>;
  from?: number;
  to?: number;
  /** Stretch or squash the natural duration to exactly this many frames. */
  durationInFrames?: number;
  durationRestThreshold?: number;
  delay?: number;
  reverse?: boolean;
};

export function spring({ frame, fps, config = {}, from = 0, to = 1, durationInFrames, durationRestThreshold, delay = 0, reverse = false }: SpringOptions): number {
  if (durationInFrames !== undefined && (!(durationInFrames > 0) || !Number.isFinite(durationInFrames))) {
    throw new TypeError(`durationInFrames must be a positive number, got ${durationInFrames}`);
  }
  if (!(fps > 0)) throw new TypeError(`fps must be positive, got ${fps}`);
  const natural = reverse || durationInFrames !== undefined ? measureSpring({ fps, config, threshold: durationRestThreshold }) : 0;
  const reversed = reverse ? (durationInFrames ?? natural) - frame : frame;
  const delayed = reversed + (reverse ? delay : -delay);
  const scaled = durationInFrames === undefined ? delayed : delayed / (durationInFrames / natural);
  if (durationInFrames && delayed > durationInFrames) return to;
  const raw = springState(scaled, fps, config).value;
  const inner = config.overshootClamping ? (to >= from ? Math.min(raw, to) : Math.max(raw, to)) : raw;
  return from === 0 && to === 1 ? inner : from + (to - from) * inner;
}
