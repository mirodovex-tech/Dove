// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/motion/easing.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
import { ease as easeTokens, type Bezier, type EaseName } from "../tokens/motion";

export type EasingFn = (t: number) => number;
export type EaseInput = EaseName | Bezier | EasingFn;

const NEWTON_ITERATIONS = 8;
const NEWTON_EPSILON = 1e-7;
const BISECT_EPSILON = 1e-7;
const BISECT_MAX = 40;

/**
 * Builds an easing function from cubic-bezier control points, matching the
 * CSS `cubic-bezier()` timing function. Solves x(s) = t for the curve
 * parameter s (Newton, then bisection), and returns y(s).
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EasingFn {
  if (x1 === y1 && x2 === y2) return (t) => t;

  // Polynomial coefficients for B(s) = ((a s + b) s + c) s
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (s: number) => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number) => ((ay * s + by) * s + cy) * s;
  const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;

  const solveS = (x: number) => {
    let s = x;
    for (let i = 0; i < NEWTON_ITERATIONS; i++) {
      const err = sampleX(s) - x;
      if (Math.abs(err) < NEWTON_EPSILON) return s;
      const d = slopeX(s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0;
    let hi = 1;
    s = x;
    for (let i = 0; i < BISECT_MAX; i++) {
      const v = sampleX(s);
      if (Math.abs(v - x) < BISECT_EPSILON) return s;
      if (x > v) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return s;
  };

  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return sampleY(solveS(t));
  };
}

const fromBezier = ([x1, y1, x2, y2]: Bezier) => cubicBezier(x1, y1, x2, y2);
const cache = new Map<EaseName, EasingFn>();

/** Resolves a token name, bezier tuple or function to an easing function. */
export function resolveEase(input: EaseInput = "swish"): EasingFn {
  if (typeof input === "function") return input;
  if (typeof input === "string") {
    let fn = cache.get(input);
    if (!fn) {
      fn = fromBezier(easeTokens[input]);
      cache.set(input, fn);
    }
    return fn;
  }
  return fromBezier(input);
}

/** CSS `cubic-bezier(...)` string for a token name or bezier tuple. */
export function toCssEase(input: EaseName | Bezier = "swish"): string {
  const b = typeof input === "string" ? easeTokens[input] : input;
  return `cubic-bezier(${b.join(", ")})`;
}
