// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/scene.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
"use client";

/**
 * Scene runtime: runs scene code that arrives as a string (swishy templates,
 * agent output) on SwishyUI's film engine. The code may use JSX and the
 * globals in SCENE_SYMBOLS (Remotion-shaped names from ./compat.tsx), defines
 * `function Scene()` and optionally `const SCENE_PARAMS`.
 */
import * as React from "react";
import { Component, useEffect, useLayoutEffect, useMemo, type ReactNode } from "react";
import * as compat from "./compat";
import { POINTER_REST, useFilm, useFrame } from "./film";
import { loadGoogleFont, resolveSceneFont } from "./fonts";
import { transformJsx } from "./jsx";
import { SceneReact } from "./keyframe-host";
import { keyNumberAt, keyStyle } from "./keyframe-text";
import { libraryNamesIn, sceneLibraryNames, sceneLibraryRoot, sceneLibraryValue } from "./scene-library";

/** Globals scene code may use, in the order they are passed. Matches swishy's SCENE_RUNTIME_SYMBOLS. */
export const SCENE_SYMBOLS = [
  "React",
  "AbsoluteFill",
  "Sequence",
  "Series",
  "Loop",
  "Freeze",
  "Img",
  "Video",
  "OffthreadVideo",
  "Audio",
  "IFrame",
  "useCurrentFrame",
  "useVideoConfig",
  "useCurrentScale",
  "usePointer",
  "useScroll",
  "usePress",
  "kit",
  "interpolate",
  "interpolateColors",
  "spring",
  "measureSpring",
  "Easing",
  "random",
  "staticFile",
  "delayRender",
  "continueRender",
  "cancelRender",
  "getInputProps",
  "prefetch",
  "SCENE_FONT",
] as const;

/** Plain values older scenes read as bare variables. */
export const LEGACY_SYMBOLS = ["frame", "fps", "width", "height", "durationInFrames"] as const;

export const SCROLL_REST = Object.freeze({ progress: 0.5, velocity: 0, active: false });
export const PRESS_REST = Object.freeze({ count: 0, x: 0.5, y: 0.5, down: false, since: 100000 });
export const DEFAULT_SCENE_FONT = "Open Sans";

export type SceneParam = { type: string; label?: string; value: unknown; [k: string]: unknown };
export type SceneParams = Record<string, SceneParam>;
type SceneModule = { Scene: (() => ReactNode) | null; params: SceneParams | null };

export type CompiledScene = {
  /** Runs the scene module with runtime values; returns Scene and SCENE_PARAMS. */
  run: (values: Record<string, unknown>) => SceneModule;
  /** SCENE_PARAMS evaluated once with placeholder runtime values (for editors). */
  params: SceneParams | null;
  /** The scene uses scene library components (SceneHost then renders the library root). */
  library?: boolean;
};

/**
 * SwishyUI extras on top of swishy's symbol set: `<TransitionSeries>` and its presentations, so
 * scenes the studio edits with transitions (src/lib/studio/transitions.ts) run. Scene code runs
 * in an inner function, so a scene that declares its own `fade` or `none` shadows these.
 */
export const SCENE_TRANSITION_SYMBOLS = ["TransitionSeries", "linearTiming", "springTiming", "fade", "slide", "wipe", "flip", "clockWipe", "iris", "none", "useTransitionProgress"] as const;

/**
 * Keyframe helpers (./keyframe-text.ts) the TSX emitter writes for Swish `keys(...)`:
 * `style={keyStyle({ opacity: "0:0 15:1" }, frame, fps)}`, `keyNumberAt("0:0 30:1", frame, fps)`.
 * Globals here, so that output also runs as scene code (module imports stripped).
 */
export const SCENE_KEYFRAME_SYMBOLS = ["keyStyle", "keyNumberAt"] as const;

const NAMES = [...SCENE_SYMBOLS, ...LEGACY_SYMBOLS, ...SCENE_TRANSITION_SYMBOLS, ...SCENE_KEYFRAME_SYMBOLS];

/** Compiles scene code once. Throws with a line/column on syntax errors. */
export function compileScene(code: string): CompiledScene {
  const js = transformJsx(code);
  // Inner function (opened on the first line, so line numbers hold): a top-level `const fade`
  // in the scene would otherwise redeclare the `fade` parameter and fail to compile.
  const body = `return (function () {${js}\n;return { Scene: typeof Scene === "function" ? Scene : null, params: typeof SCENE_PARAMS === "undefined" ? null : SCENE_PARAMS };})();`;
  // SwishyUI components and transitions the scene mentions (scene library, ./scene-library.ts) come after the globals.
  const libNames = libraryNamesIn(js, sceneLibraryNames(), NAMES);
  const fn = new Function(...NAMES, ...libNames, body) as (...args: unknown[]) => SceneModule;
  const libValues = libNames.map((n) => sceneLibraryValue(n));
  const run = (values: Record<string, unknown>) => fn(...NAMES.map((n) => values[n]), ...libValues);
  let params: SceneParams | null = null;
  try {
    params = run({ ...staticValues(missingKit), SCENE_FONT: DEFAULT_SCENE_FONT }).params;
  } catch {
    params = null;
  }
  return { run, params, library: libNames.length > 0 };
}

/** Builds `kit` from swishy's plain-JS kit source (injected by the host, never bundled here). */
export function kitFromCode(code: string): unknown {
  return new Function("React", `${code}\n;return typeof kit === "undefined" ? undefined : kit;`)(React);
}

const missingKit: unknown =
  typeof Proxy === "undefined"
    ? {}
    : new Proxy(
        {},
        {
          get(_t, name) {
            if (typeof name === "symbol") return undefined;
            throw new Error(`kit.${String(name)} is part of swishy's runtime; pass kit to <SceneHost kit={...}> or set globalThis.__suiSceneKitCode`);
          },
        },
      );

function staticValues(kit: unknown) {
  return {
    // createElement that plays `keyframes={{ prop: "0:0 15:1" }}` (studio keyframe lane)
    React: SceneReact,
    AbsoluteFill: compat.AbsoluteFill,
    Sequence: compat.Sequence,
    Series: compat.Series,
    Loop: compat.Loop,
    Freeze: compat.Freeze,
    Img: compat.Img,
    Video: compat.Video,
    OffthreadVideo: compat.OffthreadVideo,
    Audio: compat.Audio,
    IFrame: compat.IFrame,
    useCurrentFrame: compat.useCurrentFrame,
    useVideoConfig: compat.useVideoConfig,
    useCurrentScale: compat.useCurrentScale,
    usePointer: useScenePointer,
    useScroll: () => SCROLL_REST,
    usePress: () => PRESS_REST,
    kit,
    interpolate: compat.interpolate,
    interpolateColors: compat.interpolateColors,
    spring: compat.spring,
    measureSpring: compat.measureSpring,
    Easing: compat.Easing,
    random: compat.random,
    staticFile: compat.staticFile,
    delayRender: compat.delayRender,
    continueRender: compat.continueRender,
    cancelRender: compat.cancelRender,
    getInputProps: compat.getInputProps,
    prefetch: compat.prefetch,
    TransitionSeries: compat.TransitionSeries,
    linearTiming: compat.linearTiming,
    springTiming: compat.springTiming,
    fade: compat.fade,
    slide: compat.slide,
    wipe: compat.wipe,
    flip: compat.flip,
    clockWipe: compat.clockWipe,
    iris: compat.iris,
    none: compat.none,
    useTransitionProgress: compat.useTransitionProgress,
    keyStyle,
    keyNumberAt,
  };
}

/** Pointer over the canvas in 0..1; rest in renders. */
function useScenePointer() {
  return useFilm().pointer ?? POINTER_REST;
}

let injectedKit: unknown;
function defaultKit(): unknown {
  if (injectedKit !== undefined) return injectedKit;
  const code = (globalThis as { __suiSceneKitCode?: string }).__suiSceneKitCode;
  injectedKit = code ? kitFromCode(code) : missingKit;
  return injectedKit;
}

export type SceneHostProps = {
  /** Scene code (JSX allowed). */
  code?: string;
  /** Already compiled scene, instead of `code`. */
  compiled?: CompiledScene;
  /** swishy's kit object, if the scene uses it. */
  kit?: unknown;
  /**
   * Font family name, else SCENE_PARAMS.fontFamily, else Open Sans. Curated
   * Google Fonts (see ./font-catalog.ts) are loaded automatically, the render
   * holds until they are ready, and SCENE_FONT becomes the full font stack.
   */
  font?: string;
  /**
   * Replaces runtime values by name (any SCENE_SYMBOLS or LEGACY_SYMBOLS entry),
   * e.g. live usePointer/useScroll/usePress in an interactive preview, or an
   * AbsoluteFill that drops backgrounds for transparent exports.
   */
  overrides?: Readonly<Record<string, unknown>>;
};

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const SCENE_FONT_SUBSETS = ["latin"] as const;

/**
 * Resolves a scene font name to the SCENE_FONT value. Catalog fonts (also
 * when they lead a stack, "Inter, sans-serif") load from fonts.googleapis.com
 * (every weight, normal + italic) while the render is held, and yield their
 * stack; other names pass through sanitized, as before. This includes the
 * default Open Sans, so scenes need network access to Google Fonts. If a
 * load fails (offline, CSP, 404) it only warns and text falls back to the
 * rest of the stack.
 *
 * The latin subset loads up front (and holds the render); the family's other
 * subsets (latin-ext, cyrillic, greek, ...) are registered lazily and download
 * only when text needs them. Export capture keeps each face's unicode-range.
 */
export function useSceneFont(name: string): string {
  const { load: family, value } = resolveSceneFont(name);
  useIsoLayoutEffect(() => {
    if (!family) return;
    try {
      loadGoogleFont(family, { styles: "all", subsets: SCENE_FONT_SUBSETS, onError: "warn" });
    } catch (e) {
      console.warn(e instanceof Error ? e.message : String(e));
    }
  }, [family]);
  return value;
}

/** Renders a scene inside a <Film>. Scene() is called as a function each frame, so legacy bare values stay current. */
export function SceneHost({ code, compiled, kit, font, overrides }: SceneHostProps) {
  const scene = useMemo(() => compiled ?? compileScene(code ?? ""), [code, compiled]);
  const film = useFilm();
  const frame = useFrame();
  const fontName = font ?? (typeof scene.params?.fontFamily?.value === "string" ? (scene.params.fontFamily.value as string) : DEFAULT_SCENE_FONT);
  const sceneFont = useSceneFont(fontName);
  const mod = scene.run({
    ...staticValues(kit ?? defaultKit()),
    SCENE_FONT: sceneFont,
    frame,
    fps: film.fps,
    width: film.width,
    height: film.height,
    durationInFrames: film.durationInFrames,
    ...overrides,
  });
  if (!mod.Scene) throw new Error("scene code must define function Scene()");
  return scene.library ? sceneLibraryRoot(mod.Scene()) : <>{mod.Scene()}</>;
}

type BoundaryState = { error: Error | null };

/** Shows scene errors in the frame instead of crashing the page. */
export class SceneErrorBoundary extends Component<{ children: ReactNode; onError?: (e: Error) => void }, BoundaryState> {
  state: BoundaryState = { error: null };
  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }
  componentDidCatch(error: Error) {
    this.props.onError?.(error);
    compat.cancelRender(error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div data-slot="scene-error" role="alert" style={{ position: "absolute", inset: 0, padding: 32, background: "#1a0f12", color: "#ffb4b4", font: "16px/1.5 ui-monospace, monospace", whiteSpace: "pre-wrap" }}>
        {this.state.error.message}
      </div>
    );
  }
}
