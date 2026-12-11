// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/keyframes.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Keyframable props: a prop is either a static value or a list of keyframes
 * evaluated at a film frame. Values can be numbers, colors (any string
 * `parseColor` understands) or number tuples (`[x, y]`, `[r, g, b, a]`...).
 *
 * Each keyframe's `easing` shapes the segment that LEAVES it (towards the
 * next keyframe). Before the first keyframe the first value holds; after the
 * last, the last value holds. Pure and deterministic.
 */

import { interpolateColors } from "./compat/colors";
import { Easing } from "./compat/easing";
import { spring } from "./compat/spring";

export type KeyframeEasing =
  | "linear"
  | "step"
  | { bezier: readonly [number, number, number, number] }
  | { spring: { damping?: number; stiffness?: number; mass?: number } };

export type KeyframeValue = number | string | readonly number[];

export type Keyframe<V extends KeyframeValue = KeyframeValue> = { frame: number; value: V; easing?: KeyframeEasing };

export type StaticProp<V extends KeyframeValue = KeyframeValue> = { type: "static"; value: V };
export type KeyframedProp<V extends KeyframeValue = KeyframeValue> = { type: "keyframed"; keyframes: readonly Keyframe<V>[] };
export type Keyframable<V extends KeyframeValue = KeyframeValue> = StaticProp<V> | KeyframedProp<V>;

export function staticProp<V extends KeyframeValue>(value: V): StaticProp<V> {
  return { type: "static", value };
}

export function keyframed<V extends KeyframeValue>(keyframes: readonly Keyframe<V>[]): KeyframedProp<V> {
  return { type: "keyframed", keyframes };
}

export function isKeyframable(v: unknown): v is Keyframable {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const t = (v as { type?: unknown }).type;
  if (t === "static") return "value" in v;
  return t === "keyframed" && Array.isArray((v as { keyframes?: unknown }).keyframes);
}

/** Treats a bare value as static, so props can be written either way. */
export function toKeyframable<V extends KeyframeValue>(v: V | Keyframable<V>): Keyframable<V> {
  return isKeyframable(v) ? (v as Keyframable<V>) : staticProp(v as V);
}

/** Maps segment progress (0..1 by time) to eased progress. May overshoot for springs. */
export function easeProgress(easing: KeyframeEasing | undefined, t: number, segmentFrames: number, fps: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (easing === undefined || easing === "linear") return t;
  if (easing === "step") return 0;
  if ("bezier" in easing) {
    const [x1, y1, x2, y2] = easing.bezier;
    return Easing.bezier(x1, y1, x2, y2)(t);
  }
  if ("spring" in easing) {
    // The spring is stretched to settle exactly at the next keyframe.
    return spring({ frame: t * segmentFrames, fps, config: easing.spring, durationInFrames: segmentFrames });
  }
  return t;
}

function kindOf(v: KeyframeValue): "number" | "color" | "tuple" {
  if (typeof v === "number") return "number";
  if (typeof v === "string") return "color";
  if (Array.isArray(v)) return "tuple";
  throw new TypeError(`unsupported keyframe value ${JSON.stringify(v)}`);
}

function mix(a: KeyframeValue, b: KeyframeValue, p: number): KeyframeValue {
  const kind = kindOf(a);
  if (kind !== kindOf(b)) throw new TypeError("keyframes must all hold the same kind of value");
  if (kind === "number") return (a as number) + ((b as number) - (a as number)) * p;
  if (kind === "color") {
    // interpolateColors clamps, so spring overshoot settles on the end colors.
    return interpolateColors(p, [0, 1], [a as string, b as string]);
  }
  const ta = a as readonly number[];
  const tb = b as readonly number[];
  if (ta.length !== tb.length) throw new TypeError(`tuple keyframes differ in length (${ta.length} vs ${tb.length})`);
  return ta.map((x, i) => x + (tb[i] - x) * p);
}

/** Keyframes sorted by frame (stable for equal frames). */
export function sortKeyframes<V extends KeyframeValue>(keyframes: readonly Keyframe<V>[]): Keyframe<V>[] {
  return keyframes
    .map((k, i) => ({ k, i }))
    .sort((x, y) => x.k.frame - y.k.frame || x.i - y.i)
    .map((x) => x.k);
}

/**
 * Value of a keyframable prop at `frame`. Exact keyframe frames and the
 * held regions return the keyframe's own value untouched (colors keep their
 * original notation); in-between colors come back as `rgba(...)`. A NaN
 * frame holds the first keyframe.
 */
export function evaluateKeyframes<V extends KeyframeValue>(prop: Keyframable<V> | V, frame: number, fps = 30): V {
  const p = toKeyframable(prop);
  if (p.type === "static") return p.value;
  const keys = sortKeyframes(p.keyframes);
  if (keys.length === 0) throw new Error("keyframed prop needs at least one keyframe");
  // NaN compares false everywhere; hold the first keyframe (±Infinity clamp below).
  if (Number.isNaN(frame) || frame <= keys[0].frame) return keys[0].value;
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return last.value;
  // Last segment whose start is <= frame.
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].frame <= frame) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const span = b.frame - a.frame;
  if (span <= 0) return b.value;
  const t = (frame - a.frame) / span;
  const eased = easeProgress(a.easing, t, span, fps);
  if (eased === 0) return a.value;
  if (eased === 1) return b.value;
  return mix(a.value, b.value, eased) as V;
}

/** Evaluates every keyframable entry of a props object; other entries pass through. */
export function evaluateProps<T extends Record<string, unknown>>(props: T, frame: number, fps = 30): { [K in keyof T]: T[K] extends Keyframable<infer V> ? V : T[K] } {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) out[k] = isKeyframable(v) ? evaluateKeyframes(v, frame, fps) : v;
  return out as { [K in keyof T]: T[K] extends Keyframable<infer V> ? V : T[K] };
}
