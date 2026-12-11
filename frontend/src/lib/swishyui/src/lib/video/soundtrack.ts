// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/soundtrack.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Live soundtrack of a film: which audio sources are mounted and audible at
 * the current frame, in every mode (player, render, still). <Audio> and
 * unmuted <Video> publish themselves here (`useMediaAudioRegistration`);
 * audio-reactive visuals (shader audio driver) read it and analyse the PCM
 * around the frame, so preview and export see the same sound.
 *
 * Unlike `audio-registry.ts` (render-only, accumulates for the mixer) this
 * holds only the current state and never grows.
 */

export type LiveSound = {
  /** Resolved media URL. */
  src: string;
  /** Absolute film frame at which media frame `trimBefore` plays. */
  start: number;
  /** Media frames skipped at the start (film fps). */
  trimBefore: number;
  trimAfter?: number;
  /** Combined playback rate. */
  playbackRate: number;
  loop: boolean;
  /** Layer gain at this frame (fades and volume curves; ignores the player's mute). */
  gain: number;
};

const KEY = "__suiLiveSoundtrack";
const g = globalThis as unknown as Record<string, Map<string, Map<string, LiveSound>> | undefined>;
const films: Map<string, Map<string, LiveSound>> = (g[KEY] ??= new Map());

/** Publishes (or with null removes) sound `id` of film `filmId`. */
export function setLiveSound(filmId: string, id: string, sound: LiveSound | null): void {
  let m = films.get(filmId);
  if (!sound) {
    m?.delete(id);
    if (m && !m.size) films.delete(filmId);
    return;
  }
  if (!m) films.set(filmId, (m = new Map()));
  m.set(id, sound);
}

/** The sounds film `filmId` plays now. */
export function liveSounds(filmId: string): LiveSound[] {
  return [...(films.get(filmId)?.values() ?? [])];
}
