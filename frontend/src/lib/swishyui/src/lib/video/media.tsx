// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/media.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useFilm, useTimeState } from "./film";
import { resolveSrc } from "./assets";
import { registerAudioFrame } from "./audio-registry";
import { setLiveSound } from "./soundtrack";
import { cancelRender, continueRender, delayRender } from "./render-gate";
import { DEFAULT_TIME_SHIFT, elementPlaybackRate, exceedsDrift, mediaTiming, onTargetFrame, presentedMediaTime, resolveTrim, type MediaVolume } from "./media-timing";
import { usePitchedSrc } from "./pitched-preview";
import { applyRoute, canHandOff, HANDOFF_SLACK, releaseRoute, routeOf, useLivePitch } from "./pitch-bridge";
import { layerEndFrame, mediaGainAt, parseVolumeCurve, previewPreservesPitch, SCRUB_GRAIN_MS, shouldScrub, toneFactor, type VolumeCurve } from "./media-gain";

export type { MediaVolume } from "./media-timing";
export type { VolumeCurve, VolumePoint } from "./media-gain";

export const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type MediaProps = {
  src: string;
  /** 0..1, or a function of the local frame for fades. */
  volume?: MediaVolume;
  /** Frames to fade in from silence at the layer's start (multiplies `volume`). */
  fadeIn?: number;
  /**
   * Frames to fade out to silence before the layer's end: the enclosing
   * Sequence's end, or the media's end when that comes first (not looping).
   */
  fadeOut?: number;
  /** Rubber-band gain over local frames, `"0:1 30:0.4 90:1"` or `[[0, 1], [30, 0.4]]`; multiplies `volume`. */
  volumeCurve?: VolumeCurve;
  /**
   * Pitch factor (0.01..2, 1 = unchanged; 2 = an octave up), independent of
   * speed. The export mixer shifts the sound; the player plays a copy made
   * with the same pitchShift; until that copy is ready the original is shifted live
   * (pitch-bridge.ts), so there is no silent gap.
   */
  toneFrequency?: number;
  playbackRate?: number;
  /** Frames of the media to skip at the start. `startFrom` is the older name. */
  trimBefore?: number;
  startFrom?: number;
  /** Media frame where playback ends. `endAt` is the older name. */
  trimAfter?: number;
  endAt?: number;
  loop?: boolean;
  muted?: boolean;
  name?: string;
  /** Drift allowed in the player before re-seeking. */
  acceptableTimeShiftInSeconds?: number;
  onError?: (e: Error) => void;
  delayRenderTimeoutInMilliseconds?: number;
};

type VideoDomProps = Omit<React.ComponentProps<"video">, "src" | "muted" | "loop" | "playbackRate" | "volume" | "onError" | "children">;

export type VideoProps = MediaProps &
  VideoDomProps & {
    objectFit?: CSSProperties["objectFit"];
    /** Toggle off to show the poster only. */
    showInTimeline?: boolean;
  };

export const MEDIA_KEYS = ["src", "volume", "fadeIn", "fadeOut", "volumeCurve", "toneFrequency", "playbackRate", "trimBefore", "startFrom", "trimAfter", "endAt", "loop", "muted", "name", "acceptableTimeShiftInSeconds", "onError", "delayRenderTimeoutInMilliseconds", "showInTimeline"] as const;

/**
 * Remotion-only props that scene code written for Remotion may pass. They are
 * accepted and dropped so they never reach the DOM (React would warn about
 * unknown attributes). <OffthreadVideo> reads `onVideoFrame` before splitting.
 */
export const REMOTION_ONLY_KEYS = [
  "onVideoFrame",
  "delayRenderRetries",
  "pauseWhenBuffering",
  "onAutoPlayError",
  "allowAmplificationDuringRender",
  "useWebAudioApi",
  "audioStreamIndex",
  "loopVolumeCurveBehavior",
  "durationInFrames",
  "imageFormat",
  "transparent",
  "toneMapped",
  "stack",
  "_remotionInternalStack",
  "_remotionInternalNativeLoopPassed",
] as const;

export function splitMedia<T extends MediaProps>(props: T): [MediaProps, Record<string, unknown>] {
  const media: Record<string, unknown> = {};
  const dom: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    if ((REMOTION_ONLY_KEYS as readonly string[]).includes(k)) continue;
    ((MEDIA_KEYS as readonly string[]).includes(k) ? media : dom)[k] = v;
  }
  return [media as MediaProps, dom];
}

/**
 * Overrides the export-mixer asset id for media layers below it. <OffthreadVideo>
 * provides one so its canvas path and its <Video> fallback register the same
 * sound under the same id (no double gain after a fallback).
 */
export const MediaAudioIdContext = createContext<string | null>(null);

export type MediaClock = ReturnType<typeof useMediaClock>;

/**
 * Film-derived timing for a media layer: the media second to show at the
 * current local frame (`mediaTiming` in media-timing.ts), whether the film is
 * rendering (exact frames) and the layer volume. Shared by <Video>,
 * <OffthreadVideo> and <Audio> so their time math is identical.
 */
export function useMediaClock(p: MediaProps, duration: number | null) {
  const film = useFilm();
  const time = useTimeState();
  const { trimBefore, trimAfter } = resolveTrim(p);
  const rate = p.playbackRate ?? 1;
  const { time: media, ended } = mediaTiming(time.frame, film.fps, { trimBefore, trimAfter, playbackRate: rate, loop: p.loop, duration });
  // In-browser export mounts the film with mode="render" and capture; either means exact frames.
  const render = film.mode !== "player" || film.capture;
  const curve = useMemo(() => parseVolumeCurve(p.volumeCurve), [p.volumeCurve]);
  // Fades and the curve are part of the per-frame gain, so the player, the export mixer and
  // server renders (which all read this value) hear the same envelope.
  // The layer ends with its Sequence, the film (a clip cut by the film end fades out where it is cut) or its media.
  const filmLeft = (film.durationInFrames - time.start) * time.rate;
  const end = layerEndFrame({ sequenceFrames: Math.min(time.duration, filmLeft), fps: film.fps, trimBefore, trimAfter, playbackRate: rate, loop: p.loop, duration });
  const vol = mediaGainAt(p, time.frame, end, curve);
  return { film, time, media, ended, trimBefore, trimAfter, rate, render, vol, tone: toneFactor(p.toneFrequency) };
}

/**
 * Registers the layer's sound for the export mixer on every rendered frame it
 * is audible (rendering, unmuted, mounted and not past its end).
 */
export function useMediaAudioRegistration(p: MediaProps, clock: MediaClock) {
  const own = useId();
  const id = useContext(MediaAudioIdContext) ?? own;
  const { film, time, ended, trimBefore, trimAfter, rate, render, vol, tone } = clock;
  const audible = render && !p.muted && !time.inactive && !ended;
  const filmId = film.id;
  const absFrame = film.frame;
  const gain = vol * (film.muted ? 0 : film.volume);
  const start = Math.round(time.start);
  const totalRate = rate * time.rate;
  useIsoLayoutEffect(() => {
    if (!audible) return;
    registerAudioFrame({ id: `${filmId}:${id}`, src: p.src, start, trimBefore, trimAfter, playbackRate: totalRate, loop: !!p.loop, ...(tone !== 1 ? { toneFrequency: tone } : {}) }, absFrame, gain);
  }, [audible, filmId, id, p.src, start, trimBefore, trimAfter, totalRate, p.loop, absFrame, gain, tone]);
  // The live soundtrack (every mode): audio-reactive visuals analyse what sounds at this frame.
  const heard = !p.muted && !time.inactive && !ended;
  const liveSrc = resolveSrc(p.src);
  useIsoLayoutEffect(() => {
    if (!heard) return;
    const key = `${filmId}:${id}`;
    setLiveSound(filmId, key, { src: liveSrc, start, trimBefore, ...(trimAfter !== undefined ? { trimAfter } : {}), playbackRate: totalRate, loop: !!p.loop, gain: vol });
    return () => setLiveSound(filmId, key, null);
  }, [heard, filmId, id, liveSrc, start, trimBefore, trimAfter, totalRate, p.loop, vol]);
}

/**
 * Keeps a media element in step with the film. In the player it plays and
 * re-seeks when it drifts past `acceptableTimeShiftInSeconds` (measured on the
 * presented frame via requestVideoFrameCallback when available, else
 * currentTime); in renders it stays paused and seeks exactly to each frame,
 * holding the frame until the seek lands.
 *
 * Rotation: browsers apply the container's rotation metadata to <video>
 * themselves (videoWidth/videoHeight are post-rotation), so nothing is needed here.
 */
function useMediaSync(el: React.RefObject<HTMLMediaElement | null>, p: MediaProps, kind: "video" | "audio", aux?: React.RefObject<HTMLAudioElement | null>) {
  const [duration, setDuration] = useState<number | null>(null);
  const clock = useMediaClock(p, duration);
  const { film, time, media, ended, rate, render, vol, tone } = clock;
  const scrub = useContext(MediaScrubContext);
  const src = resolveSrc(p.src);
  const [ready, setReady] = useState(false);

  // Hold the frame until the media can show a frame.
  useIsoLayoutEffect(() => {
    if (ready || typeof window === "undefined") return;
    const h = delayRender(`Loading <${kind === "video" ? "Video" : "Audio"} src="${p.src}">`, { timeoutInMilliseconds: p.delayRenderTimeoutInMilliseconds });
    return () => continueRender(h);
  }, [ready, p.src, kind, p.delayRenderTimeoutInMilliseconds]);

  // A media element can have its data before the `loadeddata` handler sees it (a cached file
  // swapped into a remounted scene): read the element's state as well, or `ready` never
  // turns true and the element is never synced (volume, fades, scrubbing) nor released.
  useIsoLayoutEffect(() => {
    if (ready) return;
    const m = el.current;
    if (!m) return;
    const check = () => {
      if (m.readyState >= 2) setReady(true);
    };
    check();
    m.addEventListener("loadeddata", check);
    m.addEventListener("canplay", check);
    return () => {
      m.removeEventListener("loadeddata", check);
      m.removeEventListener("canplay", check);
    };
  }, [el, ready, src]);

  useMediaAudioRegistration(p, clock);

  const playing = film.playing && !render && !time.inactive && !ended;
  const label = `<${kind === "video" ? "Video" : "Audio"} src="${p.src}">`;
  const muted = render || !!p.muted || film.muted;
  const volume = vol * film.volume;
  const elementRate = elementPlaybackRate(rate * time.rate);
  const tolerance = p.acceptableTimeShiftInSeconds ?? DEFAULT_TIME_SHIFT;
  const presented = usePresentedTime(el, kind === "video" && playing && ready);
  // Pitch in the player: the sound comes from a pitch-shifted copy (same pitchShift as the
  // export mixer) in a hidden <audio>, so the preview sounds like the export. Until the copy is
  // ready (and playing in step) the element itself is shifted live through Web Audio
  // (pitch-bridge.ts, same factor), then the two crossfade: no silent gap. Without Web Audio
  // the element stays muted until the copy is ready; if the copy cannot be made, the element
  // plays (live-shifted, or the old behaviour: original pitch unless tone == rate).
  const pitchOn = !render && tone !== 1;
  const pitched = usePitchedSrc(src, tone, pitchOn);
  const pitchedUrl = pitched.status === "ready" ? pitched.url : null;
  const liveOn = useLivePitch(pitchOn);
  const handoff = useRef<string | null>(null);
  /** Elements this layer may have routed through Web Audio (released when let go). */
  const routed = useRef(new Set<HTMLMediaElement>());
  useIsoLayoutEffect(() => {
    const m = el.current;
    const a = aux?.current;
    // The copy carries the sound once handed over (at once without the live route).
    const viaAux = !!pitchedUrl && (!liveOn || stepHandoff(handoff, a, pitchedUrl, playing && !time.inactive, media));
    const mainAudible = !pitchOn || (liveOn ? !viaAux : pitched.status === "error");
    const scrubMs = time.inactive || ended ? 0 : (scrub?.grainMs ?? 0);
    const base = { kind, label, render, playing, volume, rate: elementRate, target: media, fps: film.fps, tolerance, presented: presented.current, scrubMs };
    const keepPitch = pitchedUrl || liveOn ? true : previewPreservesPitch(tone, elementRate);
    if (m && ready) syncElement(m, { ...base, muted: muted || !mainAudible, preservesPitch: keepPitch, scrubMs: mainAudible ? scrubMs : 0, live: liveOn, shift: liveOn ? tone : 1 });
    if (a && pitchedUrl) syncElement(a, { ...base, kind: "audio", presented: undefined, muted: muted || !viaAux, preservesPitch: true, scrubMs: viaAux ? scrubMs : 0, live: liveOn, shift: 1 });
    // Elements this layer no longer holds (aux copy swapped or dropped) give their live route back.
    const held = routed.current;
    for (const x of held) {
      if (x === m || x === a) continue;
      held.delete(x);
      releaseRoute(x);
    }
    if (m) held.add(m);
    if (a) held.add(a);
  });
  // On unmount every live route this layer made is disconnected and its processor stopped.
  useIsoLayoutEffect(() => {
    const held = routed.current;
    return () => {
      for (const x of held) releaseRoute(x);
      held.clear();
    };
  }, []);

  const events = {
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : null),
    onLoadedData: () => setReady(true),
    onError: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      setReady(true);
      const err = new Error(`Error loading ${kind} "${p.src}"${e.currentTarget.error ? `: ${e.currentTarget.error.message || `code ${e.currentTarget.error.code}`}` : ""}`);
      if (p.onError) p.onError(err);
      else cancelRender(err);
    },
  };
  return { src, auxSrc: pitchedUrl, events, hidden: time.inactive };
}

/**
 * Live-to-copy handoff: true once the copy (`a`) has taken over `url` (sticky per url).
 * Until then, while playing, the still-silent copy is pulled onto the film's time.
 */
function stepHandoff(state: { current: string | null }, a: HTMLMediaElement | null | undefined, url: string, playing: boolean, target: number): boolean {
  if (state.current === url) return true;
  if (!a) return false;
  if (canHandOff(a, playing, target)) {
    state.current = url;
    return true;
  }
  // Drift correction alone allows more slack than the handoff does.
  if (playing && a.readyState >= 2 && !a.seeking && Math.abs(a.currentTime - target) > HANDOFF_SLACK) a.currentTime = target;
  return false;
}

type VideoFrameMeta = { mediaTime: number };
type RvfcVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: VideoFrameMeta) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

/**
 * Last presented frame: `mediaTime` of the frame the compositor showed and the
 * element's currentTime at that moment (so the reading can be aged without a
 * wall clock). Both null when unknown.
 */
type Presented = { mediaTime: number | null; currentTime: number | null };

/** While `active`, follows requestVideoFrameCallback (currentTime can run ahead of the frame on screen). */
function usePresentedTime(el: React.RefObject<HTMLMediaElement | null>, active: boolean): React.RefObject<Presented> {
  const ref = useRef<Presented>({ mediaTime: null, currentTime: null });
  useEffect(() => {
    const v = el.current as RvfcVideo | null;
    const p = ref.current;
    p.mediaTime = p.currentTime = null;
    if (!active || !v || typeof v.requestVideoFrameCallback !== "function") return;
    let live = true;
    let handle = 0;
    const tick = (_now: number, meta: VideoFrameMeta) => {
      if (!live) return;
      // A frame presented before a seek can be reported after it; skip readings taken mid-seek.
      if (!v.seeking) {
        p.mediaTime = meta.mediaTime;
        p.currentTime = v.currentTime;
      }
      handle = v.requestVideoFrameCallback!(tick);
    };
    handle = v.requestVideoFrameCallback(tick);
    return () => {
      live = false;
      v.cancelVideoFrameCallback?.(handle);
      p.mediaTime = p.currentTime = null;
    };
  }, [el, active]);
  return ref;
}

type SyncState = {
  kind: "video" | "audio";
  label: string;
  render: boolean;
  playing: boolean;
  muted: boolean;
  volume: number;
  rate: number;
  preservesPitch: boolean;
  target: number;
  fps: number;
  tolerance: number;
  presented?: Presented;
  /** Scrub grain length in ms while paused in the player (0 = off). */
  scrubMs: number;
  /** Route the element through Web Audio (pitch-bridge.ts); a routed element stays routed. */
  live?: boolean;
  /** Live pitch factor for a routed element (1 = straight through). */
  shift?: number;
};

/**
 * Audio scrubbing: while the player is paused, moving the playhead plays a
 * short grain from the new position. Opt in by wrapping the player in
 * `<MediaScrubContext value={{ grainMs }}>` (the studio does); renders never scrub.
 */
export const MediaScrubContext = createContext<{ grainMs: number } | null>(null);

/** Default scrub settings for editors. */
export const MEDIA_SCRUB_DEFAULT = { grainMs: SCRUB_GRAIN_MS } as const;

type Grain = { target: number; timer: ReturnType<typeof setTimeout> };
const grains = new WeakMap<HTMLMediaElement, Grain>();
const lastTargets = new WeakMap<HTMLMediaElement, number>();

/** Stops a running scrub grain (clears its timer); `pause` also pauses the element. */
function stopGrain(m: HTMLMediaElement, pause: boolean) {
  const g = grains.get(m);
  if (!g) return;
  clearTimeout(g.timer);
  grains.delete(m);
  if (pause && !m.paused) m.pause();
}

/** Applies film state to a media element: exact paused seeks in renders, drift-corrected playback in the player. */
function syncElement(m: HTMLMediaElement, s: SyncState) {
  const route = s.render ? null : routeOf(m, !!s.live);
  if (route) {
    // Routed: the level (and the handoff crossfade) is the gain node's, ramped.
    m.muted = false;
    m.volume = 1;
    applyRoute(route, s.shift ?? 1, s.muted ? 0 : s.volume);
  } else {
    m.muted = s.muted;
    m.volume = s.volume;
  }
  m.playbackRate = s.rate;
  if ("preservesPitch" in m && m.preservesPitch !== s.preservesPitch) m.preservesPitch = s.preservesPitch;
  const prev = lastTargets.get(m);
  lastTargets.set(m, s.target);
  if (!s.render && !s.playing) {
    // A grain for this very frame is still sounding: let it finish.
    const g = grains.get(m);
    if (g && Math.abs(g.target - s.target) < 0.5 / s.fps) return;
    stopGrain(m, true);
    if (s.scrubMs > 0 && !s.muted && s.volume > 0 && shouldScrub(prev, s.target, s.fps)) {
      if (!m.paused) m.pause();
      m.currentTime = s.target;
      const target = s.target;
      const timer = setTimeout(() => {
        if (grains.get(m)?.timer !== timer) return;
        grains.delete(m);
        m.pause();
        // Back to the exact frame, so the paused element shows and starts from it.
        m.currentTime = target;
      }, s.scrubMs);
      grains.set(m, { target, timer });
      m.play().catch(() => stopGrain(m, false));
      return;
    }
  } else stopGrain(m, s.render);
  if (s.render || !s.playing) {
    if (!m.paused) m.pause();
    if (onTargetFrame(m.currentTime, s.target, s.fps)) return;
    const h = s.render ? delayRender(`Seeking ${s.label} to ${s.target.toFixed(3)}s`) : -1;
    const done = () => {
      m.removeEventListener("seeked", done);
      if (h < 0) return;
      // Prefer the compositor's "frame presented" callback, but paused videos in
      // headless Chrome may never fire it: fall back after a short wait.
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        continueRender(h);
      };
      const rvfc = (m as RvfcVideo).requestVideoFrameCallback;
      if (s.kind === "video" && rvfc) rvfc.call(m, release);
      setTimeout(release, s.kind === "video" ? 120 : 0);
    };
    m.addEventListener("seeked", done);
    m.currentTime = s.target;
    return;
  }
  const p = s.presented;
  const shown = presentedMediaTime(p?.mediaTime ?? null, p?.currentTime ?? null, m.currentTime);
  if (exceedsDrift(shown, s.target, s.tolerance)) {
    m.currentTime = s.target;
    if (p) p.mediaTime = p.currentTime = null;
  }
  if (m.paused) m.play().catch(() => {});
}

/** A video layer synced to the film clock. */
export function Video({ style, className, objectFit, ...rest }: VideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const aux = useRef<HTMLAudioElement>(null);
  const [p, dom] = splitMedia(rest);
  const { src, auxSrc, events, hidden } = useMediaSync(ref, p, "video", aux);
  const video = (
    <video
      {...dom}
      ref={ref}
      data-slot="film-video"
      src={src}
      preload="auto"
      playsInline
      muted
      crossOrigin="anonymous"
      className={className}
      style={{ objectFit, ...style, ...(hidden ? { visibility: "hidden" } : null) }}
      {...events}
    />
  );
  // toneFrequency in the player: the sound comes from a pitch-shifted copy synced like the video
  // (live-shifted video sound until then). Always a fragment, so the copy appearing does not remount the video.
  return (
    <>
      {video}
      {auxSrc ? <audio ref={aux} data-slot="film-video-pitched-audio" src={auxSrc} preload="auto" /> : null}
    </>
  );
}

/** Frame-exact video: a WebCodecs-decoded canvas in renders, the synced <video> in the player. */
export { OffthreadVideo } from "./offthread-video";
export type { OffthreadVideoProps } from "./offthread-video";

/** Sound synced to the film clock; registered for the export mixer when rendering. */
export function Audio(p: MediaProps) {
  const ref = useRef<HTMLAudioElement>(null);
  const aux = useRef<HTMLAudioElement>(null);
  const { src, auxSrc, events } = useMediaSync(ref, p, "audio", aux);
  const audio = <audio ref={ref} data-slot="film-audio" src={src} preload="auto" crossOrigin="anonymous" {...events} />;
  // toneFrequency in the player: the pitch-shifted copy, synced like the original (live-shifted
  // until then). Always a fragment, so the copy appearing does not remount the original.
  return (
    <>
      {audio}
      {auxSrc ? <audio ref={aux} data-slot="film-audio-pitched" src={auxSrc} preload="auto" /> : null}
    </>
  );
}
