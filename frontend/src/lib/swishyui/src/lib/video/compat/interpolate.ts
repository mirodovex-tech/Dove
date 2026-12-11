// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/compat/interpolate.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * interpolate() with Remotion's defaults and options: extrapolation defaults
 * to `extend`, per-segment easing arrays, `wrap`, `posterize`, and tuple or
 * string outputs ("0px" → "120px", "rotate(0deg) scale(1)" → ...). The native
 * `src/lib/motion/interpolate.ts` clamps by default and stays as is.
 */
import { Easing, type EasingFunction } from "./easing";

export type ExtrapolateType = "extend" | "identity" | "clamp" | "wrap";

/** `perceptual-scale` interpolates scale factors in signed-area space (Remotion 4.0.4xx+). */
export type InterpolateOutputOption = "linear" | "perceptual-scale";
export type InterpolateOutputType = "font-weight" | "scale" | "translate" | "rotate" | "transform-origin";

export type InterpolateOptions = Partial<{
  easing: EasingFunction | ((t: number) => number) | readonly ((t: number) => number)[];
  extrapolateLeft: ExtrapolateType;
  extrapolateRight: ExtrapolateType;
  posterize: number;
  output: InterpolateOutputOption;
  outputType: InterpolateOutputType;
}>;

type Seg = { easing: (t: number) => number; left: ExtrapolateType; right: ExtrapolateType; output?: InterpolateOutputOption };

const toSignedArea = (s: number) => Math.sign(s) * s * s;
const fromSignedArea = (a: number) => Math.sign(a) * Math.sqrt(Math.abs(a));

function segment(input: number, [i0, i1]: [number, number], [o0, o1]: [number, number], s: Seg): number {
  let x = input;
  if (x < i0) {
    if (s.left === "identity") return x;
    if (s.left === "clamp") x = i0;
    else if (s.left === "wrap") x = ((((x - i0) % (i1 - i0)) + (i1 - i0)) % (i1 - i0)) + i0;
  }
  if (x > i1) {
    if (s.right === "identity") return x;
    if (s.right === "clamp") x = i1;
    else if (s.right === "wrap") x = ((((x - i0) % (i1 - i0)) + (i1 - i0)) % (i1 - i0)) + i0;
  }
  if (o0 === o1) return o0;
  const t = s.easing((x - i0) / (i1 - i0));
  if (s.output === "perceptual-scale") {
    const a0 = toSignedArea(o0);
    return fromSignedArea(t * (toSignedArea(o1) - a0) + a0);
  }
  return t * (o1 - o0) + o0;
}

function findRange(input: number, range: readonly number[]): number {
  let i = 1;
  for (; i < range.length - 1; i++) if (range[i] >= input) break;
  return i - 1;
}

const extendsRight = (e: (t: number) => number) => (e as EasingFunction).extendRight === true || (e as { remotionShouldExtendRight?: boolean }).remotionShouldExtendRight === true;

function validate(inputRange: readonly number[], outputLength: number) {
  if (inputRange.length !== outputLength) throw new Error(`inputRange (${inputRange.length}) and outputRange (${outputLength}) must have the same length`);
  if (inputRange.length < 1) throw new Error("inputRange must have at least one value");
  for (let i = 1; i < inputRange.length; i++) {
    if (!(inputRange[i] > inputRange[i - 1])) throw new Error(`inputRange must be strictly increasing, got [${inputRange.join(", ")}]`);
  }
  for (const v of inputRange) if (!Number.isFinite(v)) throw new Error(`inputRange must contain finite numbers, got ${v}`);
}

function interpolateNumber(input: number, inputRange: readonly number[], outputRange: readonly number[], options: InterpolateOptions = {}): number {
  if (inputRange.length === 1) return outputRange[0];
  const left = options.extrapolateLeft ?? "extend";
  const right = options.extrapolateRight ?? "extend";
  const easingAt = (i: number): ((t: number) => number) => {
    const e = options.easing;
    if (!e) return (t) => t;
    return typeof e === "function" ? e : e[i];
  };
  const x = options.posterize === undefined ? input : Math.floor(input / options.posterize) * options.posterize;
  const r = findRange(x, inputRange);
  const run = (i: number, rightMode: ExtrapolateType) => {
    const e = easingAt(i);
    const mode = x > inputRange[i + 1] && rightMode === "clamp" && extendsRight(e) ? "extend" : rightMode;
    return segment(x, [inputRange[i], inputRange[i + 1]], [outputRange[i], outputRange[i + 1]], { easing: e, left, right: mode, output: options.output });
  };
  let result = run(r, right);
  // Spring easings with a tail keep moving after their segment ends.
  for (let i = 0; i < r; i++) {
    const e = easingAt(i);
    if (!extendsRight(e) || x <= inputRange[i + 1]) continue;
    result += run(i, "extend") - outputRange[i + 1];
  }
  return result;
}

const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const NUMBER_TEST = /[-+]?(?:\d+\.?\d*|\.\d+)/;

function interpolateString(input: number, inputRange: readonly number[], outputRange: readonly string[], options?: InterpolateOptions): string {
  const parts = outputRange.map((s) => ({ nums: (s.match(NUMBER) ?? []).map(Number), template: s.split(NUMBER) }));
  const shape = parts[0].template.join("\u0000");
  if (!parts.every((p) => p.template.join("\u0000") === shape && p.nums.length === parts[0].nums.length)) {
    throw new Error(`string outputRange values must share the same shape, got ${JSON.stringify(outputRange)}`);
  }
  const values = parts[0].nums.map((_, k) => interpolateNumber(input, inputRange, parts.map((p) => p.nums[k]), options));
  return parts[0].template.reduce((out, chunk, k) => out + chunk + (k < values.length ? String(Math.round(values[k] * 1e6) / 1e6) : ""), "");
}

/** Throws like Remotion when an easing array does not have one entry per segment. */
export function assertValidInterpolateEasingOption(easing: InterpolateOptions["easing"], inputRangeLength: number): void {
  if (easing === undefined || typeof easing === "function") return;
  const expected = inputRangeLength - 1;
  if (easing.length !== expected) {
    throw new Error(`When easing is an array, it must have one entry per segment between keyframes (length inputRange.length - 1 = ${expected}), but got length ${easing.length}`);
  }
  easing.forEach((e, i) => {
    if (typeof e !== "function") throw new Error(`easing[${i}] must be a function`);
  });
}

export function assertValidInterpolatePosterizeOption(posterize: number | undefined): void {
  if (posterize === undefined) return;
  if (typeof posterize !== "number" || !Number.isFinite(posterize) || posterize <= 0) throw new Error(`posterize must be a positive finite number, but got ${posterize}`);
}

const OUTPUT_TYPES: readonly string[] = ["font-weight", "scale", "translate", "rotate", "transform-origin"];

/** Booleans and non-numeric strings step at each keyframe; like Remotion, every segment must use Easing.step1. */
function interpolateDiscrete<V>(input: number, inputRange: readonly number[], outputRange: readonly V[], options: InterpolateOptions = {}): V {
  if (inputRange.length === 1) return outputRange[0];
  const what = typeof outputRange[0] === "boolean" ? "booleans" : "non-numeric strings";
  const list = options.easing;
  for (let i = 0; i < inputRange.length - 1; i++) {
    const e = typeof list === "function" ? list : list?.[i];
    if (e !== Easing.step1) {
      throw new TypeError(typeof outputRange[0] === "boolean" ? "Booleans can only be interpolated using Easing.step1" : "Non-numeric strings can only be interpolated using Easing.step1");
    }
  }
  let x = options.posterize === undefined ? input : Math.floor(input / options.posterize) * options.posterize;
  const lo = inputRange[0];
  const hi = inputRange[inputRange.length - 1];
  const wrap = (v: number) => ((((v - lo) % (hi - lo)) + (hi - lo)) % (hi - lo)) + lo;
  if (x < lo) {
    if (options.extrapolateLeft === "identity") throw new TypeError(`extrapolateLeft: "identity" is not supported for ${what}`);
    if (options.extrapolateLeft !== "wrap") return outputRange[0];
    x = wrap(x);
  }
  if (x > hi) {
    if (options.extrapolateRight === "identity") throw new TypeError(`extrapolateRight: "identity" is not supported for ${what}`);
    if (options.extrapolateRight !== "wrap") return outputRange[outputRange.length - 1];
    x = wrap(x);
  }
  const r = findRange(x, inputRange);
  return x >= inputRange[r + 1] ? outputRange[r + 1] : outputRange[r];
}

function fontWeight(v: number | string): number {
  if (typeof v === "string") {
    const l = v.trim().toLowerCase();
    if (l === "normal") return 400;
    if (l === "bold") return 700;
  }
  const n = typeof v === "number" ? v : /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(v.trim()) ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < 1 || n > 1000) throw new TypeError(`Cannot interpolate font weight "${v}". Expected "normal", "bold", or a number between 1 and 1000`);
  return n;
}

export function interpolate(input: number, inputRange: readonly number[], outputRange: readonly number[], options?: InterpolateOptions): number;
export function interpolate(input: number, inputRange: readonly number[], outputRange: readonly (number | string)[], options: InterpolateOptions & { outputType: "font-weight" }): number;
export function interpolate(input: number, inputRange: readonly number[], outputRange: readonly string[], options?: InterpolateOptions): string;
export function interpolate(input: number, inputRange: readonly number[], outputRange: readonly boolean[], options?: InterpolateOptions): boolean;
export function interpolate<T extends readonly number[]>(input: number, inputRange: readonly number[], outputRange: readonly T[], options?: InterpolateOptions): number[];
export function interpolate(input: number, inputRange: readonly number[], outputRange: readonly unknown[], options?: InterpolateOptions): unknown {
  if (typeof input !== "number" || Number.isNaN(input)) throw new TypeError(`interpolate() input must be a number, got ${input}`);
  validate(inputRange, outputRange.length);
  assertValidInterpolateEasingOption(options?.easing, inputRange.length);
  assertValidInterpolatePosterizeOption(options?.posterize);
  if (options?.output !== undefined && options.output !== "linear" && options.output !== "perceptual-scale") throw new Error(`output must be "linear" or "perceptual-scale", but got ${String(options.output)}`);
  const outputType = options?.outputType;
  if (outputType !== undefined && !OUTPUT_TYPES.includes(outputType)) throw new Error(`outputType must be "font-weight", "scale", "translate", "rotate", or "transform-origin", but got ${String(outputType)}`);
  const first = outputRange[0];
  if (outputRange.some((v) => typeof v === "boolean")) {
    if (!outputRange.every((v) => typeof v === "boolean")) throw new TypeError("Boolean outputRange must contain only booleans");
    if (outputType !== undefined) throw new TypeError("Boolean outputRange cannot use outputType");
    return interpolateDiscrete(input, inputRange, outputRange, options);
  }
  if (outputType === "font-weight") return interpolateNumber(input, inputRange, (outputRange as (number | string)[]).map(fontWeight), options);
  if (outputRange.every((v) => typeof v === "number")) return interpolateNumber(input, inputRange, outputRange as number[], options);
  if (outputRange.some((v) => typeof v === "string")) {
    const strings = outputRange.map((v) => (typeof v === "number" ? String(v) : v)) as string[];
    // Strings with no number at all (keywords) step like Remotion's discrete strings.
    if (strings.some((v) => !NUMBER_TEST.test(v))) return interpolateDiscrete(input, inputRange, strings, options);
    return interpolateString(input, inputRange, strings, options);
  }
  if (Array.isArray(first)) {
    return first.map((_: unknown, k: number) => interpolateNumber(input, inputRange, (outputRange as number[][]).map((t) => t[k]), options));
  }
  throw new TypeError("outputRange must contain numbers, strings or number tuples");
}
