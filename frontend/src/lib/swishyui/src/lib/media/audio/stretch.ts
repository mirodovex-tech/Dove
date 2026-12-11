// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/media/audio/stretch.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Pitch-preserving tempo change by WSOLA (waveform-similarity overlap-add).
 * Output frames are laid down at a fixed synthesis hop; each one is read from
 * the input near its nominal position, nudged within a small tolerance to the
 * offset whose waveform best continues the previous frame. Hann frames at 50%
 * overlap sum to one in the steady state; the output is still divided by the
 * window weight of the samples actually read, so edge frames that hang off
 * the input renormalize instead of fading out.
 */
import { changeSpeedSteps } from "./resample";
import { drain, type Steps } from "./steps";

/** Frame length in seconds: long enough to hold a few periods of low notes. */
const FRAME_SEC = 0.04;
/** Search tolerance in seconds each side; at least half a period of ~40 Hz. */
const TOLERANCE_SEC = 0.012;
/** Decimation of the coarse search, refined at full resolution afterwards. */
const COARSE = 4;
/** Frames per slice of the sliced pass (a few ms of work at 48 kHz). */
const FRAMES_PER_SLICE = 16;

export function timeStretch(channels: Float32Array[], sampleRate: number, rate: number): Float32Array[] {
  return drain(timeStretchSteps(channels, sampleRate, rate));
}

/** `timeStretch` as a sliced pass (see steps.ts); same result. */
export function* timeStretchSteps(channels: Float32Array[], sampleRate: number, rate: number): Steps<Float32Array[]> {
  if (!(rate > 0)) throw new Error("timeStretch: rate must be positive");
  const n = channels[0]?.length ?? 0;
  if (rate === 1 || n === 0) return channels.map((c) => c.slice());
  const outLen = Math.round(n / rate);

  const hs = Math.max(16, Math.round((FRAME_SEC * sampleRate) / 2));
  const frame = hs * 2;
  const tol = Math.max(COARSE, Math.round(TOLERANCE_SEC * sampleRate));
  // Shorter than one frame there is nothing to overlap; a tape-style speed
  // change of a few tens of ms is inaudible as a pitch shift.
  if (n < frame) return yield* changeSpeedSteps(channels, rate);
  const win = new Float32Array(frame);
  for (let i = 0; i < frame; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frame);

  // Mono guide signal, zero-padded so reads near the edges need no bounds checks.
  const pad = frame + tol + COARSE * 2;
  const guide = new Float32Array(n + pad * 2);
  for (const c of channels) for (let i = 0; i < n; i++) guide[pad + i] += c[i] / channels.length;

  const out = channels.map(() => new Float32Array(outLen + frame * 2));
  const wsum = new Float32Array(outLen + frame * 2);
  // Output index o maps to out[o + hs]: frame 0 starts half a frame early so
  // the head of the result is already in overlap steady state.
  let prev = -hs; // input start of the previous frame
  for (let k = 0; ; k++) {
    const outStart = k * hs - hs;
    if (outStart >= outLen) break;
    // Frame 0 is the lead-in: it reads [-hs, hs) so output 0 lines up with input 0.
    const pos = k === 0 ? -hs : bestOffset(guide, pad, prev + hs, Math.round(outStart * rate), hs, tol, n);
    for (let c = 0; c < channels.length; c++) {
      const src = channels[c];
      const dst = out[c];
      for (let i = 0; i < frame; i++) {
        const s = pos + i;
        if (s >= 0 && s < n) dst[outStart + hs + i] += src[s] * win[i];
      }
    }
    // Only weight that carried real input counts, else silence past the edges
    // would be averaged in as signal.
    for (let i = Math.max(0, -pos); i < frame && pos + i < n; i++) wsum[outStart + hs + i] += win[i];
    prev = pos;
    if (k % FRAMES_PER_SLICE === FRAMES_PER_SLICE - 1) yield;
  }

  return out.map((buf) => {
    const res = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const w = wsum[i + hs];
      // Tiny weights only occur at a frame's tapered edge, where dividing
      // would amplify rounding; those samples are near-silent anyway.
      res[i] = w > 1e-3 ? buf[i + hs] / w : buf[i + hs];
    }
    return res;
  });
}

/**
 * Input start near `nominal` whose first `len` samples best match the
 * natural continuation at `target` (normalized cross-correlation). Coarse
 * decimated search first, then a full-resolution refine around the winner.
 */
function bestOffset(guide: Float32Array, pad: number, target: number, nominal: number, len: number, tol: number, n: number): number {
  // Frames stay inside the input (2 * len long, ending by n). Past the end the
  // window is clamped there but still searched, so slow-downs keep a matched
  // continuation instead of reading zeros or stacking identical frames.
  const last = n - 2 * len;
  const c = Math.max(-len, Math.min(nominal, last));
  const lo = Math.max(c - tol, -len);
  const hi = Math.min(c + tol, last);
  if (hi <= lo) return c;
  const score = (p: number, stride: number): number => {
    let dot = 0;
    let energy = 1e-9;
    const a = pad + target;
    const b = pad + p;
    for (let i = 0; i < len; i += stride) {
      const y = guide[b + i];
      dot += guide[a + i] * y;
      energy += y * y;
    }
    return dot / Math.sqrt(energy);
  };
  let best = nominal < lo ? lo : nominal > hi ? hi : nominal;
  let bestScore = -Infinity;
  for (let p = lo; p <= hi; p += COARSE) {
    const s = score(p, COARSE);
    if (s > bestScore) {
      bestScore = s;
      best = p;
    }
  }
  const center = best;
  bestScore = -Infinity;
  for (let p = Math.max(lo, center - COARSE + 1); p <= Math.min(hi, center + COARSE - 1); p++) {
    const s = score(p, 1);
    if (s > bestScore) {
      bestScore = s;
      best = p;
    }
  }
  return best;
}
