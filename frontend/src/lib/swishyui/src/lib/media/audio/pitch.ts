// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/media/audio/pitch.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Pitch shifting without a speed change, built from the two blocks the mixer
 * already has: a WSOLA time stretch (`stretch.ts`, keeps pitch) followed by a
 * band-limited tape-style speed change (`resample.ts`, shifts pitch with
 * speed). Stretching by 1/factor and then speeding up by factor leaves the
 * duration as it was and multiplies every frequency by `factor`.
 *
 * Limits: WSOLA frames are 40 ms, so large shifts (beyond about an octave
 * either way) smear transients and add a slight chorus on dense material;
 * formants move with the pitch (voices sound smaller / larger), there is no
 * formant correction.
 */
import { changeSpeedSteps } from "./resample";
import { drain, type Steps } from "./steps";
import { timeStretchSteps } from "./stretch";

/** Multiplies every frequency by `factor` (2 = an octave up) and keeps the length (within a sample). */
export function pitchShift(channels: Float32Array[], sampleRate: number, factor: number): Float32Array[] {
  return pitchStretch(channels, sampleRate, 1, factor);
}

/**
 * Speed by `rate` with pitch preserved, then pitch by `factor`, in one WSOLA
 * pass: output length = input / rate, frequencies x factor.
 */
export function pitchStretch(channels: Float32Array[], sampleRate: number, rate: number, factor: number): Float32Array[] {
  return drain(pitchStretchSteps(channels, sampleRate, rate, factor));
}

/** `pitchStretch` as a sliced pass (see steps.ts): the browser preview runs it between frames. Same result. */
export function* pitchStretchSteps(channels: Float32Array[], sampleRate: number, rate: number, factor: number): Steps<Float32Array[]> {
  if (!(rate > 0)) throw new Error("pitchStretch: rate must be positive");
  if (!(factor > 0)) throw new Error("pitchStretch: factor must be positive");
  if (factor === 1) return yield* timeStretchSteps(channels, sampleRate, rate);
  const n = channels[0]?.length ?? 0;
  const target = Math.round(n / rate);
  const stretched = yield* timeStretchSteps(channels, sampleRate, rate / factor);
  const out = yield* changeSpeedSteps(stretched, factor);
  // Two roundings can leave the result a sample off; pad or cut to the exact length.
  return out.map((c) => {
    if (c.length === target) return c;
    const r = new Float32Array(target);
    r.set(c.subarray(0, Math.min(target, c.length)));
    return r;
  });
}
