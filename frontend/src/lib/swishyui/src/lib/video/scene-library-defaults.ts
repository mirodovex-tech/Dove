// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/scene-library-defaults.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Props a scene library component gets in scene code when the scene does not pass them, where
 * the scene default differs from the component's own (pure data, by registry asset id). Used by
 * the library map (src/components/video/scene-library-map.ts) and by the scene knowledge cards
 * (scripts/gen-scene-knowledge.ts), so what writers read is what scenes get.
 *
 * - fx/vhs: no on-screen display (PLAY / REC, tape counter): invented status text in a film.
 */
export const SCENE_LIBRARY_DEFAULTS: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  "fx/vhs": { overlay: false },
};
