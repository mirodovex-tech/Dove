// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/media-gain.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Per-frame gain and pitch for media layers: `fadeIn` / `fadeOut` (frames),
 * `volumeCurve` (a rubber band of frame:gain points) and `toneFrequency`
 * (pitch factor), plus the paused-scrub grain rule. Pure, no DOM: the same
 * numbers drive the preview element's volume, the browser export mixer and
 * the server render mixer (both read the per-frame gain <Audio>/<Video>
 * register), so preview and export stay identical.
 */

import { volumeAt, type MediaVolume } from "./media-timing";

/** One rubber-band point: local frame and gain (0..1). */
export type VolumePoint = readonly [frame: number, gain: number];

/**
 * A volume envelope: points as `"frame:gain"` pairs separated by spaces or
 * commas (`"0:0 15:1 120:1 150:0"`), or an array of `[frame, gain]`.
 * Frames are local to the layer (0 = where it starts playing), gains 0..1,
 * linear between points and held before the first and after the last.
 */
export type VolumeCurve = string | readonly VolumePoint[];

export type MediaGainProps = {
  volume?: MediaVolume;
  /** Frames to ramp in from silence at the layer's start. */
  fadeIn?: number;
  /** Frames to ramp out to silence before the layer's end. */
  fadeOut?: number;
  volumeCurve?: VolumeCurve;
};

const POINT = /^(-?\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/;

/** Parses a curve string; null when any token is malformed. Points come back sorted by frame. */
export function parseVolumeCurve(curve: VolumeCurve | undefined | null): VolumePoint[] | null {
  if (curve === undefined || curve === null) return null;
  let pts: VolumePoint[];
  if (typeof curve === "string") {
    const tokens = curve.split(/[\s,]+/).filter(Boolean);
    if (!tokens.length) return null;
    pts = [];
    for (const t of tokens) {
      const m = POINT.exec(t);
      if (!m) return null;
      pts.push([Number(m[1]), Number(m[2])]);
    }
  } else {
    if (!Array.isArray(curve) || !curve.length) return null;
    pts = [];
    for (const p of curve) {
      if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
      pts.push([p[0], p[1]]);
    }
  }
  return pts.map((p, i) => ({ p, i })).sort((a, b) => a.p[0] - b.p[0] || a.i - b.i).map((x) => [x.p[0], clamp01(x.p[1])] as const);
}

/** Canonical string for points (what editors write): `"0:0 15:1 120:0.5"`, gains to 3 decimals. */
export function formatVolumeCurve(points: readonly VolumePoint[]): string {
  return [...points]
    .sort((a, b) => a[0] - b[0])
    .map(([f, g]) => `${Math.round(f)}:${trimNum(clamp01(g))}`)
    .join(" ");
}

/** Gain of a parsed curve at `frame` (1 when there is no curve). */
export function curveGainAt(points: readonly VolumePoint[] | null, frame: number): number {
  if (!points || !points.length) return 1;
  if (frame <= points[0][0]) return points[0][1];
  const last = points[points.length - 1];
  if (frame >= last[0]) return last[1];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (frame >= a[0] && frame <= b[0]) {
      const span = b[0] - a[0];
      return span > 0 ? a[1] + ((b[1] - a[1]) * (frame - a[0])) / span : b[1];
    }
  }
  return last[1];
}

/**
 * Fade multiplier at local `frame` for a layer that plays local frames
 * [0, end). Fade in: frame 0 is silent, full at `fadeIn`. Fade out: the last
 * frame (end - 1) is silent, full `fadeOut` frames before it. With an unknown
 * (infinite) end the fade out is skipped.
 */
export function fadeGainAt(frame: number, fadeIn: number | undefined, fadeOut: number | undefined, end: number): number {
  let g = 1;
  const fi = Number(fadeIn);
  const fo = Number(fadeOut);
  if (fi > 0) g *= clamp01(frame / fi);
  if (fo > 0 && Number.isFinite(end)) g *= clamp01((end - 1 - frame) / fo);
  return g;
}

/**
 * Local frames a media layer plays: the enclosing sequence's length or the
 * media's end (not looping, once its duration is known), whichever is first.
 * `trimBefore`/`trimAfter` are media frames at film fps, `duration` seconds.
 */
export function layerEndFrame(o: { sequenceFrames: number; fps: number; trimBefore?: number; trimAfter?: number; playbackRate?: number; loop?: boolean; duration?: number | null }): number {
  const rate = o.playbackRate && o.playbackRate > 0 ? o.playbackRate : 1;
  let end = Number.isFinite(o.sequenceFrames) ? o.sequenceFrames : Infinity;
  if (!o.loop) {
    const mediaEnd = o.trimAfter !== undefined ? o.trimAfter : o.duration != null && Number.isFinite(o.duration) ? o.duration * o.fps : Infinity;
    if (Number.isFinite(mediaEnd)) end = Math.min(end, Math.max(0, (mediaEnd - (o.trimBefore ?? 0)) / rate));
  }
  return end;
}

/** Layer gain (0..1) at local `frame`: volume x curve x fades. */
export function mediaGainAt(p: MediaGainProps, frame: number, end: number, curve: readonly VolumePoint[] | null = parseVolumeCurve(p.volumeCurve)): number {
  return clamp01(volumeAt(p.volume, frame) * curveGainAt(curve, frame) * fadeGainAt(frame, p.fadeIn, p.fadeOut, end));
}

/** Remotion's accepted range for `toneFrequency`. */
export const TONE_MIN = 0.01;
export const TONE_MAX = 2;

/** Pitch factor from a `toneFrequency` prop: 1 when absent or invalid, else clamped to 0.01..2. */
export function toneFactor(v: unknown): number {
  const n = typeof v === "number" ? v : Number.NaN;
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(TONE_MAX, Math.max(TONE_MIN, n));
}

/**
 * Preview pitch: an <audio>/<video> element can only shift pitch together
 * with speed (preservesPitch = false). That matches the export exactly when
 * the pitch factor equals the element's playback rate; otherwise the preview
 * keeps the original pitch. The player only uses this as a fallback: it plays a
 * pitch-shifted copy (src/lib/video/pitched-preview.ts) so preview and export match.
 */
export function previewPreservesPitch(tone: number, elementRate: number): boolean {
  return !(tone !== 1 && Math.abs(tone - elementRate) < 1e-3);
}

/** Default length of the sound grain played while scrubbing a paused film. */
export const SCRUB_GRAIN_MS = 80;

/** A paused element plays a scrub grain when the target moved by at least half a frame since the last sync. */
export function shouldScrub(prev: number | undefined, next: number, fps: number): boolean {
  return prev !== undefined && Number.isFinite(prev) && Math.abs(next - prev) >= 0.5 / fps;
}

function clamp01(x: number): number {
  return Number.isFinite(x) ? (x < 0 ? 0 : x > 1 ? 1 : x) : 0;
}

function trimNum(x: number): string {
  return String(Math.round(x * 1000) / 1000);
}
