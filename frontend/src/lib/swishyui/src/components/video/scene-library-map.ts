// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/components/video/scene-library-map.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Builds the scene library's name -> component map from the generated component table
 * (src/components/swish/components.gen.ts). Shared by SwishyUI's own registration
 * (./scene-library.tsx) and the standalone chunk other hosts load (./scene-library-chunk.ts),
 * so a scene's `<KineticHeadline>` is the same component everywhere.
 *
 * - Timed components get the film time of their <Sequence> when the scene omits `time`.
 * - Some get scene defaults that differ from their own (SCENE_LIBRARY_DEFAULTS: no Vhs OSD).
 * - Transition factories (SCENE_LIBRARY_TRANSITIONS) sit next to the components by name.
 *
 * Components are not wrapped: the library CSS root (`data-sui-library`) is one element around
 * the whole scene (SceneHost, src/lib/video/scene.tsx), so a component's structural selectors
 * (`:only-child`, `:first-child`) see the scene's own siblings on every host.
 */
import { createElement, type ComponentType } from "react";
import { useFilmTime } from "../../lib/video/film";
import type { SceneLibraryMap } from "../../lib/video/scene-library";
import { SCENE_LIBRARY_DEFAULTS } from "../../lib/video/scene-library-defaults";

type AnyComponent = ComponentType<Record<string, unknown>>;
export type SceneLibraryEntry = { name: string; asset: string; timed: boolean };

/** `time` from the film clock when the scene does not pass one. */
function withFilmTime(C: AnyComponent): AnyComponent {
  const T = function FilmTimed(props: Record<string, unknown>) {
    const t = useFilmTime();
    return createElement(C, props.time === undefined ? { ...props, time: t } : props);
  };
  T.displayName = `FilmTimed(${C.displayName ?? C.name ?? "Component"})`;
  return T;
}

/** Scene defaults that differ from the component's own (SCENE_LIBRARY_DEFAULTS): props the scene does not pass. */
function withDefaults(C: AnyComponent, defaults: Readonly<Record<string, unknown>>): AnyComponent {
  const D = function SceneDefaults(props: Record<string, unknown>) {
    const merged: Record<string, unknown> = { ...props };
    for (const [k, v] of Object.entries(defaults)) if (merged[k] === undefined) merged[k] = v;
    return createElement(C, merged);
  };
  D.displayName = `SceneDefaults(${C.displayName ?? C.name ?? "Component"})`;
  return D;
}

export function buildSceneLibraryMap(
  entries: readonly SceneLibraryEntry[],
  components: Readonly<Record<string, AnyComponent>>,
  transitions: Readonly<Record<string, (...args: never[]) => unknown>> = {},
): SceneLibraryMap {
  const out: SceneLibraryMap = {};
  for (const e of entries) {
    let C = components[e.asset];
    if (!C) continue;
    const d = SCENE_LIBRARY_DEFAULTS[e.asset];
    if (d) C = withDefaults(C, d);
    out[e.name] = e.timed ? withFilmTime(C) : C;
  }
  for (const [name, make] of Object.entries(transitions)) out[name] = make as SceneLibraryMap[string];
  return out;
}
