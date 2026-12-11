// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/film.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
"use client";

import { createContext, use, useMemo, type CSSProperties, type ReactNode } from "react";
import { frameClock, type Clock } from "../motion/clock";

/**
 * Frame-accurate composition model. Every visual value in a film is a pure
 * function of the current frame: no CSS transitions, no timers, no wall
 * clock. The same components render in the browser player and in the
 * frame-by-frame renderer.
 *
 * Time flows down the tree: <Film> holds the absolute frame; each <Sequence>
 * (and Loop, Freeze, Series) hands its children a local frame, so offsets,
 * playback rates, trims, loops and freezes compose when nested.
 */
export type FilmConfig = {
  fps: number;
  durationInFrames: number;
  width: number;
  height: number;
};

/** Where the film is running. `render` = frame-by-frame export; media seeks exactly and holds the frame. */
export type FilmMode = "player" | "render" | "still";

export type FilmPointer = { x: number; y: number; inside: boolean };
export const POINTER_REST: FilmPointer = Object.freeze({ x: 0.5, y: 0.5, inside: false });

type FilmState = FilmConfig & {
  frame: number;
  id: string;
  props: Record<string, unknown>;
  defaultProps: Record<string, unknown>;
  /** Player scale (rendered px per film px). */
  scale: number;
  mode: FilmMode;
  playing: boolean;
  /** Pointer over the stage in 0..1; rest in renders. */
  pointer: FilmPointer;
  muted: boolean;
  volume: number;
  /** In-browser export is capturing this film: canvases must stay readable. */
  capture: boolean;
};

type TimeState = {
  /** Local frame seen by children. */
  frame: number;
  /** Absolute film frame where local frame 0 sits (for media scheduling). */
  start: number;
  /** Length of the enclosing sequence in local frames. */
  duration: number;
  /** Combined playback rate from the root. */
  rate: number;
  /** True while premounted or postmounted: render but stay hidden and paused. */
  inactive: boolean;
};

const FilmContext = createContext<FilmState | null>(null);
const TimeContext = createContext<TimeState | null>(null);

export function useFilm(): FilmState {
  const ctx = use(FilmContext);
  if (!ctx) throw new Error("useFilm must be inside <Film>");
  return ctx;
}

/** Film state if inside a film, else null (for components that also work on pages). */
export function useFilmOptional(): FilmState | null {
  return use(FilmContext);
}

/** Local time state from the nearest Sequence (or the film root). */
export function useTimeState(): TimeState {
  const film = useFilm();
  return use(TimeContext) ?? { frame: film.frame, start: 0, duration: film.durationInFrames, rate: 1, inactive: false };
}

/** Current frame, relative to the nearest <Sequence>. */
export function useFrame(): number {
  return useTimeState().frame;
}

/** Seconds relative to the nearest <Sequence>, or null outside a film (components that also work on pages). */
export function useFilmTimeOptional(): number | null {
  const film = use(FilmContext);
  const time = use(TimeContext);
  if (!film) return null;
  return (time?.frame ?? film.frame) / film.fps;
}

/** Seconds, relative to the nearest <Sequence>. */
export function useFilmTime(): number {
  return useFrame() / useFilm().fps;
}

/** A Clock for GPU stages and other clock-driven assets inside a film. */
export function useFilmClock(): Clock {
  const film = useFilm();
  const frame = useFrame();
  return useMemo(() => frameClock(frame, film.fps, film.durationInFrames), [frame, film.fps, film.durationInFrames]);
}

export type FilmProps = FilmConfig & {
  frame: number;
  children: ReactNode;
  id?: string;
  /** Input props for the composition. */
  props?: Record<string, unknown>;
  defaultProps?: Record<string, unknown>;
  scale?: number;
  mode?: FilmMode;
  playing?: boolean;
  pointer?: FilmPointer;
  muted?: boolean;
  volume?: number;
  capture?: boolean;
  className?: string;
  style?: CSSProperties;
};

const EMPTY = Object.freeze({}) as Record<string, unknown>;

/** Root of a composition: a fixed-size stage at a given frame. */
export function Film({
  frame,
  fps,
  durationInFrames,
  width,
  height,
  children,
  id = "film",
  props = EMPTY,
  defaultProps = EMPTY,
  scale = 1,
  mode = "player",
  playing = false,
  pointer = POINTER_REST,
  muted = false,
  volume = 1,
  capture = false,
  className,
  style,
}: FilmProps) {
  const value = useMemo<FilmState>(
    () => ({
      frame: Math.max(0, Math.min(durationInFrames - 1, Math.floor(frame))),
      fps,
      durationInFrames,
      width,
      height,
      id,
      props,
      defaultProps,
      scale,
      mode,
      playing,
      pointer: mode === "render" ? POINTER_REST : pointer,
      muted,
      volume,
      capture,
    }),
    [frame, fps, durationInFrames, width, height, id, props, defaultProps, scale, mode, playing, pointer, muted, volume, capture],
  );
  return (
    <FilmContext value={value}>
      <TimeContext value={null}>
        <div
          data-slot="film"
          data-frame={value.frame}
          data-mode={mode}
          className={className}
          style={{ position: "relative", width, height, overflow: "hidden", isolation: "isolate", ...style }}
        >
          {children}
        </div>
      </TimeContext>
    </FilmContext>
  );
}

/** Provides a local frame to children without rendering a wrapper. */
export function TimeScope({ value, children }: { value: TimeState; children: ReactNode }) {
  return <TimeContext value={value}>{children}</TimeContext>;
}

export const FILL_STYLE: CSSProperties = { position: "absolute", inset: 0 };
/** Remotion-style absolute fill: full size flex column. */
export const ABSOLUTE_FILL_STYLE: CSSProperties = {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  width: "100%",
  height: "100%",
  display: "flex",
  flexDirection: "column",
};

export type SequenceProps = {
  /** First frame (relative to the parent). May be negative. */
  from?: number;
  /** Length in frames. Children unmount outside it. */
  durationInFrames?: number;
  children: ReactNode;
  /** `fill` absolute layer (default), `absolute-fill` flex column layer, `none` no wrapper. */
  layout?: "fill" | "absolute-fill" | "none";
  name?: string;
  style?: CSSProperties;
  className?: string;
  /** Speed of time inside (2 = twice as fast). Multiplies when nested. */
  playbackRate?: number;
  /** Skip this many local frames at the start of the children's timeline. */
  trimBefore?: number;
  /** Hold the children on this local frame. */
  freeze?: number;
  /** Repeat the children's timeline every `durationInFrames`. */
  loop?: boolean;
  /** Mount this many frames early (hidden, paused), e.g. so media can load. */
  premountFor?: number;
  /** Keep mounted this many frames after the end (hidden). */
  postmountFor?: number;
  styleWhilePremounted?: CSSProperties;
  /** Studio canvas only: the timeline clip id, so the editor can hit-test the preview (never in exports). */
  "data-sui-clip"?: string;
};

/** Time-shifts its children: inside, useFrame() starts at 0. */
export function Sequence({
  from = 0,
  durationInFrames = Infinity,
  children,
  layout = "fill",
  name,
  style,
  className,
  playbackRate = 1,
  trimBefore = 0,
  freeze,
  loop = false,
  premountFor = 0,
  postmountFor = 0,
  styleWhilePremounted,
  "data-sui-clip": suiClip,
}: SequenceProps) {
  const parent = useTimeState();
  if (!(durationInFrames > 0)) throw new Error(`<Sequence${name ? ` name="${name}"` : ""}> durationInFrames must be positive, got ${durationInFrames}`);
  const rel = parent.frame - from;
  const pre = rel < 0 && rel >= -premountFor;
  const post = rel >= durationInFrames && rel < durationInFrames + postmountFor;
  if (!pre && !post && (rel < 0 || rel >= durationInFrames)) return null;
  const inactive = pre || post || parent.inactive;
  const looped = loop && Number.isFinite(durationInFrames) ? ((rel % durationInFrames) + durationInFrames) % durationInFrames : rel;
  const clamped = pre ? 0 : post ? durationInFrames - 1 : looped;
  const local = freeze ?? clamped * playbackRate + trimBefore;
  const value: TimeState = {
    frame: local,
    // Absolute film frame where this sequence's frame 0 plays.
    start: parent.start + from / Math.max(parent.rate, 1e-9),
    duration: Number.isFinite(durationInFrames) ? durationInFrames * playbackRate : Infinity,
    rate: parent.rate * playbackRate,
    inactive,
  };
  const hidden = inactive ? { visibility: "hidden" as const, ...styleWhilePremounted } : undefined;
  const content = <TimeContext value={value}>{children}</TimeContext>;
  if (layout === "none") return content;
  const base = layout === "absolute-fill" ? ABSOLUTE_FILL_STYLE : FILL_STYLE;
  return (
    <div data-slot="sequence" data-name={name} data-sui-clip={suiClip} className={className} style={{ ...base, ...style, ...hidden }}>
      {content}
    </div>
  );
}

/** Converts seconds to frames at the film's fps. */
export function useSeconds() {
  const { fps } = useFilm();
  return (s: number) => Math.round(s * fps);
}

/** Snapshot of the film and time contexts, to carry them across a React root or portal boundary (e.g. a three.js canvas). */
export type FilmContexts = { film: FilmState | null; time: TimeState | null };

export function useFilmContexts(): FilmContexts {
  return { film: use(FilmContext), time: use(TimeContext) };
}

/** Re-provides contexts captured with useFilmContexts(). */
export function FilmContextsProvider({ contexts, children }: { contexts: FilmContexts; children: ReactNode }) {
  return (
    <FilmContext value={contexts.film}>
      <TimeContext value={contexts.time}>{children}</TimeContext>
    </FilmContext>
  );
}
