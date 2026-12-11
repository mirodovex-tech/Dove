// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/compat.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
"use client";

/**
 * Remotion-shaped API on SwishyUI's own film runtime. Names and defaults
 * match Remotion so existing scene code runs unchanged (interpolate extends
 * by default here; the native `src/lib/motion/interpolate.ts` clamps). New
 * code should use the native API in `src/lib/video`.
 */
import type { ReactNode } from "react";
import { Sequence as NativeSequence, useFilm, useFrame, type SequenceProps } from "./film";
import { Loop as NativeLoop, useLoop } from "./timing";
import { getFilmEnvironment } from "./composition";

export { AbsoluteFill, Series, Freeze, useLoop } from "./timing";
export { Img, IFrame, staticFile, prefetch, loadFont, useDelayRender } from "./assets";
export { Video, OffthreadVideo, Audio } from "./media";
export { delayRender, continueRender, cancelRender } from "./render-gate";
export { Composition, Still, Folder, getInputProps, resolveComposition } from "./composition";
export type { CalculateMetadata, CompositionDef as CompositionProps } from "./composition";
export { interpolate } from "./compat/interpolate";
export type { ExtrapolateType, InterpolateOptions } from "./compat/interpolate";
export { interpolateColors } from "./compat/colors";
export { spring, measureSpring } from "./compat/spring";
export type { SpringConfig } from "./compat/spring";
export { Easing } from "./compat/easing";
export type { EasingFunction } from "./compat/easing";
export { random } from "./compat/random";
export {
  TransitionSeries,
  linearTiming,
  springTiming,
  fade,
  slide,
  wipe,
  flip,
  clockWipe,
  iris,
  none,
  useTransitionProgress,
} from "./transition-series";
export type { TransitionTiming, Presentation as TransitionPresentation, PresentationProps as TransitionPresentationComponentProps } from "./transition-series";

/** Current frame relative to the nearest Sequence. */
export const useCurrentFrame = useFrame;

/** Composition config and props. */
export function useVideoConfig() {
  const f = useFilm();
  return { fps: f.fps, width: f.width, height: f.height, durationInFrames: f.durationInFrames, id: f.id, defaultProps: f.defaultProps, props: f.props, defaultCodec: null };
}

/** Player scale: rendered pixels per composition pixel. */
export function useCurrentScale(): number {
  return useFilm().scale;
}

export const getRemotionEnvironment = getFilmEnvironment;

/** Device pixel ratio the film is drawn at (1 in renders). */
export function usePixelDensity(): number {
  const f = useFilm();
  if (f.mode === "render") return 1;
  return typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
}

/** Sequence with Remotion's default layout (`absolute-fill`). */
export function Sequence({ layout = "absolute-fill", ...rest }: Omit<SequenceProps, "layout"> & { layout?: "absolute-fill" | "none"; children?: ReactNode }) {
  return <NativeSequence layout={layout} {...(rest as SequenceProps)} />;
}

type LoopProps = Parameters<typeof NativeLoop>[0];
/** Loop with `Loop.useLoop()` like Remotion. */
export function Loop(props: LoopProps) {
  return <NativeLoop {...props} />;
}
Loop.useLoop = useLoop;
