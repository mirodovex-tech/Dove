// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/media/audio/resample.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Band-limited resampling: a Kaiser-windowed sinc evaluated at arbitrary
 * fractional positions. The kernel is tabulated once in normalized time
 * (zero crossings at integers) and stretched by the cutoff, so the same
 * table serves upsampling, downsampling (with anti-alias low-pass) and
 * variable-step reads from the mixer.
 */

import { drain, type Steps } from "./steps";

/** Output samples per slice of the sliced passes (well under a ms of work each). */
const SAMPLES_PER_SLICE = 4096;
/** Zero crossings on each side of the kernel center. */
const HALF = 32;
/** Kaiser beta: ~85 dB stopband with this length. */
const BETA = 8.5;
/** Table points per zero crossing; linear lookup error stays near -100 dB. */
const RES = 512;
/** Cutoff as a fraction of the lower Nyquist, leaving room for the transition band. */
export const ROLLOFF = 0.94;

function besselI0(x: number): number {
  // Power series; converges fast for the beta range used here.
  let sum = 1;
  let term = 1;
  const q = (x * x) / 4;
  for (let k = 1; k < 64; k++) {
    term *= q / (k * k);
    sum += term;
    if (term < sum * 1e-12) break;
  }
  return sum;
}

const TABLE: Float64Array = (() => {
  const t = new Float64Array(HALF * RES + 2);
  const norm = besselI0(BETA);
  for (let i = 0; i < t.length; i++) {
    const u = i / RES;
    if (u >= HALF) continue;
    const sinc = u === 0 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
    const r = u / HALF;
    t[i] = (sinc * besselI0(BETA * Math.sqrt(1 - r * r))) / norm;
  }
  return t;
})();

/** Kernel half-width in input samples for a cutoff `fc` (fraction of input Nyquist). */
export function kernelHalfWidth(fc: number): number {
  return HALF / fc;
}

/** Cutoff for reading input at `step` input samples per output sample. */
export function cutoffForStep(step: number): number {
  return ROLLOFF * Math.min(1, 1 / step);
}

/**
 * Band-limited value of `data` at fractional index `x`, low-passed at `fc`
 * (1 = input Nyquist). Reads are confined to [lo, hi): outside is silence,
 * or wraps around the range when `wrap` is set (seamless loops).
 */
export function sampleAt(data: Float32Array, x: number, fc: number, lo = 0, hi = data.length, wrap = false): number {
  const halfW = HALF / fc;
  const len = hi - lo;
  if (len <= 0) return 0;
  let k0 = Math.ceil(x - halfW);
  let k1 = Math.floor(x + halfW);
  if (!wrap) {
    if (k0 < lo) k0 = lo;
    if (k1 > hi - 1) k1 = hi - 1;
  }
  const scale = fc * RES;
  let sum = 0;
  for (let k = k0; k <= k1; k++) {
    const p = Math.abs(x - k) * scale;
    const i = p | 0;
    if (i >= HALF * RES) continue;
    const f = p - i;
    const w = TABLE[i] + (TABLE[i + 1] - TABLE[i]) * f;
    let idx = k;
    if (wrap && (idx < lo || idx >= hi)) idx = lo + ((((idx - lo) % len) + len) % len);
    sum += data[idx] * w;
  }
  return sum * fc;
}

/** Reads every channel at `step` input samples per output sample into `outLen` samples. */
function* readAtStep(channels: Float32Array[], step: number, outLen: number): Steps<Float32Array[]> {
  const fc = cutoffForStep(step);
  const outs: Float32Array[] = [];
  for (const data of channels) {
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      out[i] = sampleAt(data, i * step, fc);
      if (i % SAMPLES_PER_SLICE === SAMPLES_PER_SLICE - 1) yield;
    }
    outs.push(out);
  }
  return outs;
}

/** Converts sample rate; length scales by toRate / fromRate. Pitch and tempo are kept. */
export function resample(channels: Float32Array[], fromRate: number, toRate: number): Float32Array[] {
  if (!(fromRate > 0) || !(toRate > 0)) throw new Error("resample: rates must be positive");
  if (fromRate === toRate) return channels.map((c) => c.slice());
  const n = channels[0]?.length ?? 0;
  return drain(readAtStep(channels, fromRate / toRate, Math.round((n * toRate) / fromRate)));
}

/** Plays `rate` times faster by resampling, so pitch shifts with speed (tape-style). */
export function changeSpeed(channels: Float32Array[], rate: number): Float32Array[] {
  return drain(changeSpeedSteps(channels, rate));
}

/** `changeSpeed` as a sliced pass (see steps.ts); same result. */
export function* changeSpeedSteps(channels: Float32Array[], rate: number): Steps<Float32Array[]> {
  if (!(rate > 0)) throw new Error("changeSpeed: rate must be positive");
  if (rate === 1) return channels.map((c) => c.slice());
  const n = channels[0]?.length ?? 0;
  return yield* readAtStep(channels, rate, Math.round(n / rate));
}
