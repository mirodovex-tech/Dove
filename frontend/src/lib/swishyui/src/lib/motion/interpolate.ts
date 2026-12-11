// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/motion/interpolate.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
import { resolveEase, type EaseInput } from "./easing";

export type Extrapolate = "clamp" | "extend" | "identity";

export type InterpolateOptions = {
  ease?: EaseInput;
  extrapolateLeft?: Extrapolate;
  extrapolateRight?: Extrapolate;
};

/**
 * Maps `value` through piecewise-linear `input` to `output` ranges, with an
 * optional easing applied inside each segment. Clamps both ends by default.
 */
export function interpolate(
  value: number,
  input: readonly number[],
  output: readonly number[],
  options: InterpolateOptions = {},
): number {
  if (input.length !== output.length || input.length < 2) {
    throw new Error("interpolate: input and output need the same length (at least 2)");
  }
  for (let i = 1; i < input.length; i++) {
    if (input[i] < input[i - 1]) throw new Error("interpolate: input must be ascending");
  }
  const { extrapolateLeft = "clamp", extrapolateRight = "clamp" } = options;
  const easeFn = options.ease ? resolveEase(options.ease) : (t: number) => t;
  const last = input.length - 1;

  if (value < input[0]) {
    if (extrapolateLeft === "clamp") return output[0];
    if (extrapolateLeft === "identity") return value;
  }
  if (value > input[last]) {
    if (extrapolateRight === "clamp") return output[last];
    if (extrapolateRight === "identity") return value;
  }

  let seg = 0;
  while (seg < last - 1 && value > input[seg + 1]) seg++;
  const i0 = input[seg];
  const i1 = input[seg + 1];
  const o0 = output[seg];
  const o1 = output[seg + 1];
  const span = i1 - i0;
  const raw = span === 0 ? 1 : (value - i0) / span;
  // Easing only applies inside the segment; extension past the ends stays linear.
  const t = raw >= 0 && raw <= 1 ? easeFn(raw) : raw;
  return o0 + (o1 - o0) * t;
}

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
