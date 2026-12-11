// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/media-timing.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Pure media timing shared by <Video>, <OffthreadVideo> and <Audio>: which
 * media second a layer shows at a given local film frame, how drift is judged
 * in the player, and how a rotated frame is laid out on a canvas. No DOM,
 * no React: runs under `node --test`.
 */

export type MediaVolume = number | ((frame: number) => number);

export type MediaTimingOptions = {
  /** Media frames (at film fps) skipped at the start. */
  trimBefore?: number;
  /** Media frame (at film fps) where playback ends. */
  trimAfter?: number;
  playbackRate?: number;
  loop?: boolean;
  /** Media duration in seconds, once known. */
  duration?: number | null;
};

export type MediaTiming = {
  /** Media second to show (clamped to the last frame once ended). */
  time: number;
  /** True when a non-looping layer has run past its end. */
  ended: boolean;
  /** End of the playable span in seconds (Infinity while unknown). */
  end: number;
};

/** Resolves the Remotion-era aliases: `startFrom` = `trimBefore`, `endAt` = `trimAfter`. */
export function resolveTrim(p: { trimBefore?: number; startFrom?: number; trimAfter?: number; endAt?: number }): { trimBefore: number; trimAfter: number | undefined } {
  return { trimBefore: p.trimBefore ?? p.startFrom ?? 0, trimAfter: p.trimAfter ?? p.endAt };
}

/**
 * Media time for local film `frame`. The media's `trimBefore` point plays at
 * local frame 0 and advances `playbackRate` media frames per film frame. With
 * `loop` it wraps inside [trimBefore, end); without, it ends at `end` and holds
 * the last frame (end - 1 frame). Negative (premount) frames show the
 * trimBefore frame, the first one the layer will play, rather than wrapping to
 * the loop end or seeking before the media start.
 */
export function mediaTiming(frame: number, fps: number, o: MediaTimingOptions = {}): MediaTiming {
  frame = Math.max(0, frame);
  const trimBefore = o.trimBefore ?? 0;
  const rate = o.playbackRate ?? 1;
  const start = trimBefore / fps;
  let time = (trimBefore + frame * rate) / fps;
  const end = o.trimAfter !== undefined ? o.trimAfter / fps : (o.duration ?? Infinity);
  if (o.loop && Number.isFinite(end) && end > start) {
    const span = end - start;
    time = start + ((((time - start) % span) + span) % span);
  }
  const ended = !o.loop && time >= end;
  return { time: ended ? Math.max(0, end - 1 / fps) : time, ended, end };
}

/** Media second shown at local film `frame` (see `mediaTiming`). */
export function mediaTimeAt(frame: number, fps: number, o: MediaTimingOptions = {}): number {
  return mediaTiming(frame, fps, o).time;
}

/** Volume (0..1) at a local frame; functions allow fades. */
export function volumeAt(v: MediaVolume | undefined, frame: number): number {
  const raw = typeof v === "function" ? v(frame) : (v ?? 1);
  return Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 1;
}

/** Element playbackRate for a combined rate, clamped to the range browsers accept. */
export function elementPlaybackRate(rate: number): number {
  return Math.max(0.0625, Math.min(16, rate));
}

/** Default drift the player allows before re-seeking (seconds). */
export const DEFAULT_TIME_SHIFT = 0.45;

/** Player: re-seek only once the shown media time drifts past `tolerance` seconds. */
export function exceedsDrift(actual: number, target: number, tolerance: number = DEFAULT_TIME_SHIFT): boolean {
  return Math.abs(actual - target) > tolerance;
}

/** Renders: a paused element already shows the target frame if within half a film frame. */
export function onTargetFrame(current: number, target: number, fps: number): boolean {
  return Math.abs(current - target) <= 0.5 / fps;
}

export type RotatedDraw = {
  /** Canvas size in px (display orientation). */
  width: number;
  height: number;
  /** Translate to the canvas center, rotate by `radians`, then draw the frame at (-drawWidth/2, -drawHeight/2). */
  radians: number;
  drawWidth: number;
  drawHeight: number;
};

/** Normalizes a rotation to 0, 90, 180 or 270 degrees clockwise. */
export function normalizeRotation(deg: number): 0 | 90 | 180 | 270 {
  const r = ((Math.round((deg || 0) / 90) * 90) % 360 + 360) % 360;
  return r as 0 | 90 | 180 | 270;
}

/**
 * Layout for drawing a coded-orientation frame into a canvas of the display
 * size `width` x `height` (already swapped for 90/270), rotated clockwise.
 */
export function rotatedDraw(width: number, height: number, rotation: number): RotatedDraw {
  const r = normalizeRotation(rotation);
  const swap = r === 90 || r === 270;
  return { width, height, radians: (r * Math.PI) / 180, drawWidth: swap ? height : width, drawHeight: swap ? width : height };
}

/** Readings older than this (in media seconds since presentation) fall back to currentTime. */
const PRESENTED_MAX_AGE = 1;

/**
 * Most the presented frame may trail (or lead) currentTime at the moment of
 * the reading: a few frames of compositor latency. Larger gaps mean the
 * reading straddles a seek (an old frame reported after currentTime moved).
 */
export const PRESENTED_MAX_LAG = 0.15;

/**
 * Media time actually on screen, from the last requestVideoFrameCallback
 * reading (`presented` media time, taken when the element's currentTime was
 * `at`) aged by how far currentTime has moved since. Falls back to
 * `currentTime` when there is no reading, it is stale, from before a seek, or
 * straddles one (presented far from `at`).
 */
export function presentedMediaTime(presented: number | null, at: number | null, currentTime: number, maxLag: number = PRESENTED_MAX_LAG): number {
  if (presented === null || at === null) return currentTime;
  if (!(Math.abs(at - presented) <= maxLag)) return currentTime;
  const age = currentTime - at;
  if (!(age >= 0 && age <= PRESENTED_MAX_AGE)) return currentTime;
  return presented + age;
}

/**
 * CSS length for a `width`/`height` prop given to a media element. On <video>
 * these set the display size in px; the canvas path keeps its backing store at
 * the decoded size and applies them as CSS instead. Numbers and numeric
 * strings are px; other strings ("50%", "10rem") pass through.
 */
export function cssLength(v: unknown): number | string | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  if (t === "") return undefined;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : t;
}
