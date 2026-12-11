// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/scene-library.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Scene library: SwishyUI components (the registry's film-capable assets) that scene code may
 * use by name, like the runtime globals (`<KineticHeadline text="Hi" />`). The host registers
 * the names and a loader (src/components/video/scene-library.tsx, imported by the studio and
 * the scene pages); compileScene passes only the names a scene mentions. Components load on
 * first use; renders hold (delayRender) until they are there, so preview, browser export and
 * server renders draw the same frames. Time-driven components get the film time of their
 * Sequence when the scene does not pass `time`.
 */
import { createElement, useEffect, useLayoutEffect, useSyncExternalStore, type ComponentType, type ReactElement, type ReactNode } from "react";
import { cancelRender, continueRender, delayRender } from "./render-gate";
import { SCENE_LIBRARY_TRANSITIONS, SCENE_SHADER_PRESENTATIONS } from "./scene-library-assets.gen";

/**
 * Attribute of the element SceneHost wraps a scene that uses library components in
 * (`display: contents`). The standalone library CSS (scripts/scene-library-css.ts) is scoped to it.
 */
export const SCENE_LIBRARY_ROOT = "data-sui-library";

/** Light on every host: the editor, browser exports and server renders draw the same tokens whatever the OS theme. */
const ROOT_STYLE = { display: "contents", colorScheme: "light" } as const;

/**
 * The library root around a scene that uses library components (no box of its own). One root
 * per scene, never one per component: the same DOM on every host, so a component's structural
 * selectors (`:only-child`, `:first-child`) see the scene's own siblings everywhere. Always light
 * (`.light`, `color-scheme: light`): a scene is a film, so its frames must not follow the theme
 * of the page that happens to render it.
 */
export function sceneLibraryRoot(children: ReactNode): ReactElement {
  return createElement("div", { [SCENE_LIBRARY_ROOT]: "", className: "light", style: ROOT_STYLE }, children);
}

// Components in the library take arbitrary props from scene code; transitions are factories.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SceneLibraryMap = Record<string, ComponentType<any> | ((...args: any[]) => unknown)>;

type Registration = { names: readonly string[]; load: () => Promise<SceneLibraryMap> };

let registration: Registration | null = null;
let lib: SceneLibraryMap | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

/** Registers the library (names known up front; components loaded on first use). */
export function registerSceneLibrary(r: Registration): void {
  if (registration) return;
  registration = r;
}

const TRANSITION_NAMES: ReadonlySet<string> = new Set(SCENE_LIBRARY_TRANSITIONS.map((t) => t.name));

/** Names scene code may use: components plus the library transitions (empty when no library is registered). */
export function sceneLibraryNames(): readonly string[] {
  if (!registration) return [];
  return [...registration.names, ...SCENE_LIBRARY_TRANSITIONS.map((t) => t.name).filter((n) => !registration!.names.includes(n))];
}

/** True for a library transition factory (`glitchTransition`, `shaderPresentation`), not a component. */
export function isSceneLibraryTransition(name: string): boolean {
  return TRANSITION_NAMES.has(name);
}

/** Library names `js` mentions as identifiers, minus `reserved` (runtime globals). */
export function libraryNamesIn(js: string, names: readonly string[], reserved: readonly string[]): string[] {
  const skip = new Set(reserved);
  return names.filter((n) => !skip.has(n) && new RegExp(`(^|[^\\w$.])${n}(?![\\w$])`).test(js));
}

/** Starts (or joins) loading the components. */
export function loadSceneLibrary(): Promise<void> {
  if (lib) return Promise.resolve();
  if (!registration) return Promise.reject(new Error("no scene library is registered on this page"));
  loading ??= registration.load().then(
    (m) => {
      lib = m;
      for (const l of listeners) l();
    },
    (e: unknown) => {
      loading = null;
      throw e;
    },
  );
  return loading;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const current = () => lib;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const proxies = new Map<string, ComponentType<Record<string, unknown>>>();

/**
 * Stable component for a library name: renders the real component once loaded and holds
 * renders until then.
 */
export function sceneLibraryComponent(name: string): ComponentType<Record<string, unknown>> {
  let C = proxies.get(name);
  if (C) return C;
  C = function SceneLibraryComponent(props: Record<string, unknown>) {
    const l = useSyncExternalStore(subscribe, current, current);
    useIsoLayoutEffect(() => {
      if (l) return;
      const h = delayRender(`Loading the SwishyUI scene library (${name})`);
      let done = false;
      const release = () => {
        if (done) return;
        done = true;
        continueRender(h);
      };
      loadSceneLibrary().then(release, (e: unknown) => {
        release();
        cancelRender(e instanceof Error ? e : new Error(String(e)));
      });
      return release;
    }, [l]);
    if (!registration) throw new Error(`${name} is a SwishyUI component, but this page has no scene library (import "@/components/video/scene-library")`);
    if (!l) return null;
    const Real = l[name];
    if (!Real) throw new Error(`${name} is not in the SwishyUI scene library`);
    return createElement(Real as ComponentType<Record<string, unknown>>, props);
  };
  C.displayName = `Library(${name})`;
  proxies.set(name, C);
  return C;
}

/** The value scene code gets for a library name: the transition factory or the component. */
export function sceneLibraryValue(name: string): unknown {
  return isSceneLibraryTransition(name) ? sceneLibraryTransition(name) : sceneLibraryComponent(name);
}

type TransitionPresentationProps = {
  presentationDirection: "entering" | "exiting";
  presentationProgress: number;
  presentationDurationInFrames: number;
  passedProps: LazyTransitionProps;
  children: ReactNode;
  [k: string]: unknown;
};
type LazyTransitionProps = { name: string; args: readonly unknown[] };
type RealPresentation = { component: ComponentType<Record<string, unknown>>; props: unknown };

const transitionFactories = new Map<string, (...args: unknown[]) => { component: ComponentType<TransitionPresentationProps>; props: LazyTransitionProps }>();
const realPresentations = new WeakMap<LazyTransitionProps, RealPresentation>();

function realPresentation(l: SceneLibraryMap, p: LazyTransitionProps): RealPresentation {
  let r = realPresentations.get(p);
  if (r) return r;
  const make = l[p.name];
  if (typeof make !== "function") throw new Error(`${p.name} is not in the SwishyUI scene library`);
  r = (make as (...a: unknown[]) => RealPresentation)(...p.args);
  realPresentations.set(p, r);
  return r;
}

/**
 * Lazy presentation for a library transition: renders the real presentation once the library is
 * there and holds renders (delayRender) until then, so preview and exports draw the same frames.
 */
function LibraryTransitionPresentation(props: TransitionPresentationProps) {
  const l = useSyncExternalStore(subscribe, current, current);
  const name = props.passedProps.name;
  useIsoLayoutEffect(() => {
    if (l) return;
    const h = delayRender(`Loading the SwishyUI scene library (${name})`);
    let done = false;
    const release = () => {
      if (done) return;
      done = true;
      continueRender(h);
    };
    loadSceneLibrary().then(release, (e: unknown) => {
      release();
      cancelRender(e instanceof Error ? e : new Error(String(e)));
    });
    return release;
  }, [l, name]);
  if (!registration) throw new Error(`${name} is a SwishyUI transition, but this page has no scene library (import "@/components/video/scene-library")`);
  if (!l) return null;
  const real = realPresentation(l, props.passedProps);
  return createElement(real.component, { ...props, passedProps: real.props });
}

/**
 * Stable factory for a library transition name. `shaderPresentation` accepts only the shader names
 * in SCENE_SHADER_PRESENTATIONS (any other throws right away, like an unknown shader).
 */
export function sceneLibraryTransition(name: string): (...args: unknown[]) => { component: ComponentType<TransitionPresentationProps>; props: LazyTransitionProps } {
  let f = transitionFactories.get(name);
  if (f) return f;
  f = (...args: unknown[]) => {
    if (name === "shaderPresentation") {
      const shader = args[0];
      if (typeof shader !== "string" || !SCENE_SHADER_PRESENTATIONS.includes(shader)) {
        throw new Error(`shaderPresentation(${JSON.stringify(shader)}) is not available in scenes (use ${SCENE_SHADER_PRESENTATIONS.map((n) => JSON.stringify(n)).join(", ")})`);
      }
    }
    return { component: LibraryTransitionPresentation, props: { name, args } };
  };
  transitionFactories.set(name, f);
  return f;
}
