// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/media/audio/stream-pitch.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Real-time pitch shifter for the player's first moments: while the exact
 * pitch-shifted copy (pitch.ts, the export's algorithm) is still being made,
 * the original sound is shifted live, block by block, so it starts with no
 * silence. Same factor, so the same pitch as the export; the timbre differs a
 * little (a streaming variant with its own grain size) until the player
 * crossfades to the copy.
 *
 * Method: real-time WSOLA with resampled reads. Two read heads alternate,
 * each living one grain (`STREAM_GRAIN_SEC`) under a sin^2 window, half a
 * grain apart, so the gains sum to one. A head reads the recent input at
 * `factor` samples per sample (4-point Hermite), i.e. its delay behind the
 * writer changes by (1 - factor) per sample. When a head restarts (at zero
 * gain) its start is chosen within +-12 ms of the nominal delay so that the
 * input just before it best matches the input just before the other head
 * (normalized cross-correlation, coarse then fine), like the export's WSOLA
 * frames: the heads stay in phase and do not cancel. Latency: about half a
 * grain plus the search range.
 *
 * `createStreamPitchShifter` is fully self-contained (no imports, no outer
 * names) because the browser runs its source text inside an AudioWorklet
 * (src/lib/video/pitch-bridge.ts): keep it that way.
 */

export type StreamPitchShifter = {
  /** Shift factor (2 = an octave up); 1 passes the input through unchanged. */
  setFactor(factor: number): void;
  /** Processes one block per channel: `output[c]` gets the shifted `input[c]` (missing inputs read as silence). */
  process(input: Float32Array[], output: Float32Array[]): void;
};

/** Grain length in seconds (the export's WSOLA frame is 40 ms); the source below repeats it. */
export const STREAM_GRAIN_SEC = 0.05;

export function createStreamPitchShifter(sampleRate: number, factor: number): StreamPitchShifter {
  const life = Math.max(64, Math.round(sampleRate * 0.05) & ~1); // grain length (even)
  const tol = Math.max(8, Math.round(sampleRate * 0.012)); // search range each side
  const match = Math.max(16, Math.round(sampleRate * 0.01)); // compared history length
  const coarse = 4;
  const guard = 3; // keeps Hermite reads behind the newest sample
  let size = 1;
  while (size < life * 2 + tol * 2 + match + 64) size *= 2;
  const mask = size - 1;
  const rings: Float32Array[] = [];
  const guide = new Float32Array(size);
  let write = 0;
  let f = factor > 0 && Number.isFinite(factor) ? Math.min(2, factor) : 1;
  // Head state: delay behind the sample being written, and age within its grain.
  const delay = [0, 0];
  const age = [0, life / 2];
  let started = false;

  function hermite(ring: Float32Array, pos: number): number {
    const i = Math.floor(pos);
    const t = pos - i;
    const xm = ring[(i - 1) & mask];
    const x0 = ring[i & mask];
    const x1 = ring[(i + 1) & mask];
    const x2 = ring[(i + 2) & mask];
    const c1 = 0.5 * (x1 - xm);
    const c2 = xm - 2.5 * x0 + 2 * x1 - 0.5 * x2;
    const c3 = 0.5 * (x2 - xm) + 1.5 * (x0 - x1);
    return ((c3 * t + c2) * t + c1) * t + x0;
  }

  // Lowest delay a head may start at so it stays behind the writer for its whole grain
  // (starts lie in [lowest, lowest + 2 * tol], inside the ring). No destructuring or
  // other syntax a bundler might lower to helpers: this source runs on its own.
  function lowest(): number {
    const drift = (1 - f) * life; // total delay change over a grain
    return guard + Math.max(0, -drift);
  }

  // Start delay for a head restarting at sample `at`, aligned to the other head's delay `other`.
  function chooseStart(at: number, other: number): number {
    const lo = lowest();
    const hi = lo + 2 * tol;
    const nominal = lo + tol;
    const ref = Math.round(at - other);
    const score = (d: number, stride: number): number => {
      const c = at - d;
      let dot = 0;
      let energy = 1e-9;
      for (let k = 0; k < match; k += stride) {
        const y = guide[(c - k) & mask];
        dot += guide[(ref - k) & mask] * y;
        energy += y * y;
      }
      return dot / Math.sqrt(energy);
    };
    let best = Math.round(nominal);
    let bestScore = score(best, coarse);
    for (let d = Math.ceil(lo); d <= hi; d += coarse) {
      const sc = score(d, coarse);
      if (sc > bestScore + 1e-9) {
        bestScore = sc;
        best = d;
      }
    }
    const center = best;
    bestScore = score(center, 1);
    for (let d = Math.max(Math.ceil(lo), center - coarse + 1); d <= Math.min(hi, center + coarse - 1); d++) {
      const sc = score(d, 1);
      if (sc > bestScore + 1e-9) {
        bestScore = sc;
        best = d;
      }
    }
    return best;
  }

  return {
    setFactor(next: number) {
      if (next > 0 && Number.isFinite(next)) f = Math.min(2, next);
    },
    process(input: Float32Array[], output: Float32Array[]) {
      const channels = output.length;
      if (channels === 0) return;
      const n = output[0].length;
      while (rings.length < channels) rings.push(new Float32Array(size));
      if (!started) {
        delay[0] = delay[1] = lowest() + tol;
        started = true;
      }
      for (let s = 0; s < n; s++) {
        const at = write + s;
        let g = 0;
        for (let c = 0; c < channels; c++) {
          const src = input[c] ?? input[0];
          const v = src ? src[s] : 0;
          rings[c][at & mask] = v;
          g += v;
        }
        guide[at & mask] = g / channels;
        if (f === 1) {
          for (let c = 0; c < channels; c++) output[c][s] = rings[c][at & mask];
          continue;
        }
        for (let h = 0; h < 2; h++) if (age[h] >= life) {
          age[h] = 0;
          delay[h] = chooseStart(at, delay[1 - h]);
        }
        const s0 = Math.sin((Math.PI * age[0]) / life);
        const s1 = Math.sin((Math.PI * age[1]) / life);
        const g0 = s0 * s0;
        const g1 = s1 * s1;
        const p0 = at - delay[0];
        const p1 = at - delay[1];
        for (let c = 0; c < channels; c++) {
          const ring = rings[c];
          output[c][s] = g0 * hermite(ring, p0) + g1 * hermite(ring, p1);
        }
        delay[0] += 1 - f;
        delay[1] += 1 - f;
        age[0]++;
        age[1]++;
      }
      write = (write + n) & mask;
    },
  };
}
