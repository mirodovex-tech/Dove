// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/audio-registry.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Audio scheduling for renders. In render mode, <Audio> and unmuted <Video>
 * don't play: they register what should sound when (source, start frame,
 * trim, rate, loop, per-frame volume) and the export mixer reads the list.
 */

export type AudioAsset = {
  id: string;
  src: string;
  /** Absolute film frame at which the media's trimBefore point plays. */
  start: number;
  /** Media frames skipped at the start (at film fps). */
  trimBefore: number;
  /** Media frame where playback stops, if trimmed. */
  trimAfter?: number;
  playbackRate: number;
  loop: boolean;
  /** Pitch factor (`toneFrequency`), independent of speed; absent = 1. */
  toneFrequency?: number;
  /** Volume at absolute film frames (0..1). Frames between firstFrame and lastFrame that are missing were inaudible (silent). */
  volume: Record<number, number>;
  /** First and last absolute film frames during which it is mounted. */
  firstFrame: number;
  lastFrame: number;
};

const KEY = "__suiAudioAssets";
const g = globalThis as unknown as Record<string, Map<string, AudioAsset> | undefined>;
const assets: Map<string, AudioAsset> = (g[KEY] ??= new Map());

/** Records that `asset` is audible at absolute frame `frame` with `volume`. */
export function registerAudioFrame(asset: Omit<AudioAsset, "volume" | "firstFrame" | "lastFrame">, frame: number, volume: number): void {
  const existing = assets.get(asset.id);
  if (!existing) {
    assets.set(asset.id, { ...asset, volume: { [frame]: volume }, firstFrame: frame, lastFrame: frame });
    return;
  }
  Object.assign(existing, asset);
  existing.volume[frame] = volume;
  existing.firstFrame = Math.min(existing.firstFrame, frame);
  existing.lastFrame = Math.max(existing.lastFrame, frame);
}

export function audioAssets(): AudioAsset[] {
  return [...assets.values()];
}

export function clearAudioAssets(): void {
  assets.clear();
}
