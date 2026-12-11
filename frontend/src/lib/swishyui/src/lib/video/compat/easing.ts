// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/compat/easing.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Easing set with Remotion's (React Native Animated's) curve definitions,
 * so templates written against Remotion animate identically.
 */
import { measureSpring, spring, type SpringConfig } from "./spring";

export type EasingFunction = ((t: number) => number) & { readonly extendRight?: boolean; readonly remotionShouldExtendRight?: boolean };

const unit = (t: number) => Math.min(1, Math.max(0, t));
const SPRING_EASING_FPS = 30;

/**
 * Cubic bezier solved the way Remotion solves it, so values match to the bit:
 * an 11-entry float32 table of x(s) picks a start guess, then 4 Newton steps
 * (or bisection where the curve is flat). x outside [0, 1] is not clamped, so
 * interpolate's "extend" keeps following the curve.
 */
function remotionBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  if (!(x1 >= 0 && x1 <= 1 && x2 >= 0 && x2 <= 1)) throw new Error("bezier x values must be in [0, 1] range");
  if (x1 === y1 && x2 === y2) return (t) => t;
  const poly = (p1: number, p2: number) => {
    const a = 1 - 3 * p2 + 3 * p1;
    const b = 3 * p2 - 6 * p1;
    const c = 3 * p1;
    return { at: (s: number) => ((a * s + b) * s + c) * s, slope: (s: number) => 3 * a * s * s + 2 * b * s + c };
  };
  const X = poly(x1, x2);
  const Y = poly(y1, y2);
  const SIZE = 11;
  const STEP = 1 / (SIZE - 1);
  const table = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) table[i] = X.at(i * STEP);
  const solve = (x: number) => {
    let start = 0;
    let k = 1;
    for (; k !== SIZE - 1 && table[k] <= x; k++) start += STEP;
    k--;
    const guess = start + ((x - table[k]) / (table[k + 1] - table[k])) * STEP;
    const slope = X.slope(guess);
    if (slope >= 0.001) {
      let s = guess;
      for (let i = 0; i < 4; i++) {
        const d = X.slope(s);
        if (d === 0) return s;
        s -= (X.at(s) - x) / d;
      }
      return s;
    }
    if (slope === 0) return guess;
    let lo = start;
    let hi = start + STEP;
    let s = 0;
    let err = 0;
    let i = 0;
    do {
      s = lo + (hi - lo) / 2;
      err = X.at(s) - x;
      if (err > 0) hi = s;
      else lo = s;
    } while (Math.abs(err) > 1e-7 && ++i < 10);
    return s;
  };
  return (t) => (t === 0 ? 0 : t === 1 ? 1 : Y.at(solve(t)));
}

const EASE = remotionBezier(0.42, 0, 1, 1);

export const Easing = {
  step0: (n: number) => (n > 0 ? 1 : 0),
  step1: (n: number) => (n >= 1 ? 1 : 0),
  linear: (t: number) => t,
  ease: (t: number) => EASE(t),
  quad: (t: number) => t * t,
  cubic: (t: number) => t * t * t,
  poly: (n: number) => (t: number) => t ** n,
  sin: (t: number) => 1 - Math.cos((t * Math.PI) / 2),
  circle: (t: number) => {
    const u = unit(t);
    return 1 - Math.sqrt(1 - u * u);
  },
  exp: (t: number) => 2 ** (10 * (t - 1)),
  elastic: (bounciness = 1) => {
    const p = bounciness * Math.PI;
    return (t: number) => 1 - Math.cos((t * Math.PI) / 2) ** 3 * Math.cos(t * p);
  },
  back: (s = 1.70158) => (t: number) => t * t * ((s + 1) * t - s),
  bounce: (t: number) => {
    const u = t;
    if (u < 1 / 2.75) return 7.5625 * u * u;
    if (u < 2 / 2.75) {
      const v = u - 1.5 / 2.75;
      return 7.5625 * v * v + 0.75;
    }
    if (u < 2.5 / 2.75) {
      const v = u - 2.25 / 2.75;
      return 7.5625 * v * v + 0.9375;
    }
    const v = u - 2.625 / 2.75;
    return 7.5625 * v * v + 0.984375;
  },
  bezier: (x1: number, y1: number, x2: number, y2: number) => remotionBezier(x1, y1, x2, y2),
  in: (easing: (t: number) => number) => easing,
  out: (easing: (t: number) => number) => (t: number) => 1 - easing(1 - t),
  inOut: (easing: (t: number) => number) => (t: number) => (t < 0.5 ? easing(t * 2) / 2 : 1 - easing((1 - t) * 2) / 2),
  /** A spring as an easing curve. `allowTail` lets it run past t = 1 (and interpolate extends right). */
  spring: ({ allowTail = false, durationRestThreshold, ...config }: Partial<SpringConfig> & { allowTail?: boolean; durationRestThreshold?: number } = {}): EasingFunction => {
    const fn = (t: number) => {
      if (t <= 0) return 0;
      if (!allowTail && t >= 1) return 1;
      if (allowTail) {
        return spring({ fps: SPRING_EASING_FPS, frame: t * measureSpring({ fps: SPRING_EASING_FPS, config, threshold: durationRestThreshold }), config });
      }
      return spring({ fps: SPRING_EASING_FPS, frame: t * SPRING_EASING_FPS, config, durationInFrames: SPRING_EASING_FPS, durationRestThreshold });
    };
    return Object.assign(fn, { extendRight: allowTail, remotionShouldExtendRight: allowTail });
  },
};
