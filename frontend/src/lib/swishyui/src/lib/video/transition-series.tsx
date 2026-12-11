// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/transition-series.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
"use client";

import { Children, createContext, Fragment, isValidElement, use, useMemo, type ComponentType, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { Sequence, useFilm, useTimeState, type SequenceProps } from "./film";
import { interpolate } from "../motion/interpolate";
import { measureSpring, spring, type SpringConfig } from "./compat/spring";

/* ------------------------------------------------------------ timings */

export type TransitionTiming = {
  getDurationInFrames: (o: { fps: number }) => number;
  getProgress: (o: { frame: number; fps: number }) => number;
};

/** Linear progress over a fixed number of frames, with optional easing. */
export function linearTiming({ durationInFrames, easing }: { durationInFrames: number; easing?: (t: number) => number }): TransitionTiming {
  return {
    getDurationInFrames: () => durationInFrames,
    getProgress: ({ frame }) => interpolate(frame, [0, durationInFrames], [0, 1], { ease: easing ?? ((t) => t) }),
  };
}

/** Spring-driven progress; length is the spring's natural settle time unless given. */
export function springTiming(o: { config?: Partial<SpringConfig>; durationInFrames?: number; durationRestThreshold?: number; reverse?: boolean } = {}): TransitionTiming {
  return {
    getDurationInFrames: ({ fps }) => (o.durationInFrames ? o.durationInFrames : measureSpring({ fps, config: o.config, threshold: o.durationRestThreshold })),
    // Remotion semantics: `reverse` runs the spring backwards in time and from 1 to 0, so progress still goes 0 -> 1.
    getProgress: ({ frame, fps }) =>
      spring({ frame, fps, config: o.config, from: o.reverse ? 1 : 0, to: o.reverse ? 0 : 1, durationInFrames: o.durationInFrames, durationRestThreshold: o.durationRestThreshold, reverse: o.reverse }),
  };
}

/* ------------------------------------------------------------ presentations */

export type PresentationDirection = "entering" | "exiting";

/** Draws a transition frame from the two scene images (HTML-in-canvas presentations). */
export type DrawFunction = (prevImage: OffscreenCanvas | null, nextImage: OffscreenCanvas | null, progress: number) => void;

export type PresentationProps<P = Record<string, unknown>> = {
  presentationDirection: PresentationDirection;
  presentationProgress: number;
  presentationDurationInFrames: number;
  passedProps: P;
  children: ReactNode;
  /** Remotion parity: HTML-in-canvas presentations report their scene image here. SwishyUI rasterizes on its own, so the series passes a no-op. */
  onElementImage?: (elementImage: OffscreenCanvas, draw: DrawFunction) => void;
  /** Remotion parity: no-op. */
  onUnmount?: () => void;
  /** True when this scene is entering and exiting at once (a short scene between two transitions). */
  bothEnteringAndExiting?: boolean;
};

export type Presentation<P = Record<string, unknown>> = { component: ComponentType<PresentationProps<P>>; props: P };

export const layer = (style: CSSProperties, children: ReactNode) => (
  <div data-slot="presentation" style={{ position: "absolute", inset: 0, ...style }}>
    {children}
  </div>
);

function Fade({ presentationDirection: d, presentationProgress: p, passedProps, children }: PresentationProps<{ enterStyle?: CSSProperties; exitStyle?: CSSProperties; shouldFadeOutExitingScene?: boolean }>) {
  if (d === "entering") return layer({ opacity: p, ...passedProps.enterStyle }, children);
  return layer({ opacity: passedProps.shouldFadeOutExitingScene ? 1 - p : 1, ...passedProps.exitStyle }, children);
}
export const fade = (props: { enterStyle?: CSSProperties; exitStyle?: CSSProperties; shouldFadeOutExitingScene?: boolean } = {}): Presentation<typeof props> => ({ component: Fade, props });

type SlideDir = "from-left" | "from-right" | "from-top" | "from-bottom";
function Slide({ presentationDirection: d, presentationProgress: p, passedProps, children }: PresentationProps<{ direction: SlideDir }>) {
  const v = { "from-left": [-1, 0], "from-right": [1, 0], "from-top": [0, -1], "from-bottom": [0, 1] }[passedProps.direction];
  const k = d === "entering" ? 1 - p : -p;
  return layer({ translate: `${v[0] * k * 100}% ${v[1] * k * 100}%` }, children);
}
export const slide = (props: { direction?: SlideDir } = {}): Presentation<{ direction: SlideDir }> => ({ component: Slide, props: { direction: props.direction ?? "from-left" } });

type WipeDir = SlideDir | "from-top-left" | "from-top-right" | "from-bottom-left" | "from-bottom-right";
function wipePolygon(dir: WipeDir, p: number): string {
  const q = p * 100;
  switch (dir) {
    case "from-left":
      return `polygon(0 0, ${q}% 0, ${q}% 100%, 0 100%)`;
    case "from-right":
      return `polygon(${100 - q}% 0, 100% 0, 100% 100%, ${100 - q}% 100%)`;
    case "from-top":
      return `polygon(0 0, 100% 0, 100% ${q}%, 0 ${q}%)`;
    case "from-bottom":
      return `polygon(0 ${100 - q}%, 100% ${100 - q}%, 100% 100%, 0 100%)`;
    default: {
      // Diagonal: a triangle that grows to cover the frame (2x travel so corners fill).
      const d = q * 2;
      const corners: Record<string, string> = {
        "from-top-left": `polygon(0 0, ${d}% 0, 0 ${d}%)`,
        "from-top-right": `polygon(100% 0, ${100 - d}% 0, 100% ${d}%)`,
        "from-bottom-left": `polygon(0 100%, ${d}% 100%, 0 ${100 - d}%)`,
        "from-bottom-right": `polygon(100% 100%, ${100 - d}% 100%, 100% ${100 - d}%)`,
      };
      return corners[dir];
    }
  }
}
function Wipe({ presentationDirection: d, presentationProgress: p, passedProps, children }: PresentationProps<{ direction: WipeDir }>) {
  return d === "entering" ? layer({ clipPath: wipePolygon(passedProps.direction, p) }, children) : layer({}, children);
}
export const wipe = (props: { direction?: WipeDir } = {}): Presentation<{ direction: WipeDir }> => ({ component: Wipe, props: { direction: props.direction ?? "from-left" } });

function Flip({ presentationDirection: d, presentationProgress: p, passedProps, children }: PresentationProps<{ direction: SlideDir; perspective: number }>) {
  const axis = passedProps.direction === "from-left" || passedProps.direction === "from-right" ? "Y" : "X";
  const sign = passedProps.direction === "from-left" || passedProps.direction === "from-top" ? -1 : 1;
  const deg = d === "entering" ? sign * -180 * (1 - p) : sign * 180 * p;
  return (
    <div data-slot="presentation" style={{ position: "absolute", inset: 0, perspective: passedProps.perspective }}>
      <div style={{ position: "absolute", inset: 0, transform: `rotate${axis}(${deg}deg)`, backfaceVisibility: "hidden" }}>{children}</div>
    </div>
  );
}
export const flip = (props: { direction?: SlideDir; perspective?: number } = {}): Presentation<{ direction: SlideDir; perspective: number }> => ({
  component: Flip,
  props: { direction: props.direction ?? "from-left", perspective: props.perspective ?? 1000 },
});

/** Polygon that sweeps clockwise from 12 o'clock to `p` of a full turn. */
export function clockPolygon(p: number): string {
  if (p >= 1) return "none";
  const pts = ["50% 50%", "50% -50%"];
  const steps = Math.max(2, Math.ceil(p * 32));
  for (let i = 1; i <= steps; i++) {
    const a = ((p * i) / steps) * Math.PI * 2;
    pts.push(`${50 + Math.sin(a) * 100}% ${50 - Math.cos(a) * 100}%`);
  }
  return `polygon(${pts.join(", ")})`;
}
function ClockWipe({ presentationDirection: d, presentationProgress: p, children }: PresentationProps) {
  return d === "entering" ? layer(p >= 1 ? {} : { clipPath: clockPolygon(p) }, children) : layer({}, children);
}
export const clockWipe = (props: { width?: number; height?: number } = {}): Presentation => ({ component: ClockWipe, props });

function Iris({ presentationDirection: d, presentationProgress: p, children }: PresentationProps) {
  return d === "entering" ? layer({ clipPath: `circle(${p * 72}% at 50% 50%)` }, children) : layer({}, children);
}
export const iris = (props: { width?: number; height?: number } = {}): Presentation => ({ component: Iris, props });

function NoPresentation({ children }: PresentationProps) {
  return layer({}, children);
}
export const none = (): Presentation => ({ component: NoPresentation, props: {} });

/* ------------------------------------------------------------ series */

const EnteringContext = createContext<{ enteringProgress: number } | null>(null);
const ExitingContext = createContext<{ exitingProgress: number } | null>(null);

export type TransitionState = { entering: number; exiting: number; isInTransitionSeries: boolean };

/** Inside a TransitionSeries.Sequence: how far the enter and exit transitions are (1 / 0 when none is running). */
export function useTransitionProgress(): TransitionState {
  const entering = use(EnteringContext);
  const exiting = use(ExitingContext);
  if (!entering && !exiting) return { isInTransitionSeries: false, entering: 1, exiting: 0 };
  return { isInTransitionSeries: true, entering: entering?.enteringProgress ?? 1, exiting: exiting?.exitingProgress ?? 0 };
}

function EnteringScope({ progress, children }: { progress: number; children: ReactNode }) {
  const value = useMemo(() => ({ enteringProgress: progress }), [progress]);
  return <EnteringContext value={value}>{children}</EnteringContext>;
}
function ExitingScope({ progress, children }: { progress: number; children: ReactNode }) {
  const value = useMemo(() => ({ exitingProgress: progress }), [progress]);
  return <ExitingContext value={value}>{children}</ExitingContext>;
}

export type TransitionSeriesSequenceProps = Omit<SequenceProps, "from" | "durationInFrames" | "loop"> & { durationInFrames: number; offset?: number };
// Presentations are generic over their own props; the series only passes them through.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPresentation = Presentation<any>;
export type TransitionSeriesTransitionProps = { timing: TransitionTiming; presentation?: AnyPresentation };
export type TransitionSeriesOverlayProps = Pick<SequenceProps, "premountFor" | "postmountFor" | "styleWhilePremounted"> & {
  durationInFrames: number;
  offset?: number;
  children: ReactNode;
  /** Remotion parity: accepted. */
  styleWhilePostmounted?: CSSProperties;
  /** Remotion parity: hides the overlay. */
  hidden?: boolean;
};

function TSSequence(props: TransitionSeriesSequenceProps): ReactElement {
  void props;
  throw new Error("<TransitionSeries.Sequence> must be a direct child of <TransitionSeries>");
}
function TSTransition(props: TransitionSeriesTransitionProps): ReactElement {
  void props;
  throw new Error("<TransitionSeries.Transition> must be a direct child of <TransitionSeries>");
}
function TSOverlay(props: TransitionSeriesOverlayProps): ReactElement {
  void props;
  throw new Error("<TransitionSeries.Overlay> must be a direct child of <TransitionSeries>");
}

function flatten(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((c) => (isValidElement<{ children?: ReactNode }>(c) && c.type === Fragment ? flatten(c.props.children) : [c]));
}

function validateDuration(d: unknown, component: string, allowFloats: boolean): asserts d is number {
  if (typeof d === "undefined") throw new Error(`The "durationInFrames" prop ${component} is missing.`);
  if (typeof d !== "number") throw new Error(`The "durationInFrames" prop ${component} must be a number, but you passed a value of type ${typeof d}`);
  if (d <= 0) throw new TypeError(`The "durationInFrames" prop ${component} must be positive, but got ${d}.`);
  if (!allowFloats && d % 1 !== 0) throw new TypeError(`The "durationInFrames" prop ${component} must be an integer, but got ${d}.`);
  if (!Number.isFinite(d)) throw new TypeError(`The "durationInFrames" prop ${component} must be finite, but got ${d}.`);
}

function validateOffset(offset: number, what: string, debug = "") {
  const suffix = debug ? ` (${debug})` : "";
  if (Number.isNaN(offset)) throw new TypeError(`The "offset" property of a ${what} must not be NaN, but got NaN${suffix}.`);
  if (!Number.isFinite(offset)) throw new TypeError(`The "offset" property of a ${what} must be finite, but got ${offset}${suffix}.`);
  if (offset % 1 !== 0) throw new TypeError(`The "offset" property of a ${what} must be an integer, but got ${offset}${suffix}.`);
}

const noop = () => {};

export type TransitionSeriesOptions = {
  /** Presentation for transitions without one. Native default `fade()`; Remotion's is `slide()`. */
  defaultPresentation?: AnyPresentation;
  /** Layout of each scene and overlay layer. Native default `fill`; Remotion's is `absolute-fill`. */
  childLayout?: SequenceProps["layout"];
};

type Kind = "seq" | "transition" | "overlay" | "string" | "none" | "other";
function kindOf(c: ReactNode): Kind {
  if (typeof c === "string") return "string";
  if (c === undefined) return "none";
  if (!isValidElement(c)) return "other";
  return c.type === TSSequence ? "seq" : c.type === TSTransition ? "transition" : c.type === TSOverlay ? "overlay" : "other";
}

type OverlayInfo = { from: number; halfDuration: number; offset: number; props: TransitionSeriesOverlayProps; key: string };

/**
 * Lays the series out at the current series frame. Timing follows Remotion:
 * each transition pulls the next scene back by its duration, progress is
 * measured on the series timeline (so a scene's playbackRate or trimBefore
 * never shifts its transitions), and a scene's length on the timeline is
 * `durationInFrames / playbackRate`.
 */
function SeriesChildren({ children, defaultPresentation, childLayout = "fill" }: { children: ReactNode } & TransitionSeriesOptions) {
  const { fps } = useFilm();
  const { frame } = useTimeState();
  const items = flatten(children);
  const out: ReactNode[] = [];
  const overlays: OverlayInfo[] = [];
  let transitionOffsets = 0;
  let startFrame = 0;
  const sequenceDurations: number[] = [];
  let pendingOverlay = false;
  const fallback = () => defaultPresentation ?? fade();

  items.forEach((child, i) => {
    const kind = kindOf(child);
    const prevKind = kindOf(items[i - 1]);
    const nextKind = kindOf(items[i + 1]);
    if (kind === "string") {
      if ((child as string).trim() === "") return;
      throw new TypeError(`The <TransitionSeries /> component only accepts a list of <TransitionSeries.Sequence /> components as its children, but you passed a string "${child as string}"`);
    }
    if (kind === "overlay") {
      if (prevKind === "overlay") throw new TypeError(`A <TransitionSeries.Overlay /> component must not be followed by another <TransitionSeries.Overlay /> component (nth children = ${i - 1} and ${i})`);
      if (prevKind === "transition") throw new TypeError(`A <TransitionSeries.Transition /> component must not be followed by a <TransitionSeries.Overlay /> component (nth children = ${i - 1} and ${i})`);
      if (nextKind === "transition") throw new TypeError(`A <TransitionSeries.Overlay /> component must not be followed by a <TransitionSeries.Transition /> component (nth children = ${i} and ${i + 1})`);
      const p = (child as ReactElement<TransitionSeriesOverlayProps>).props;
      validateDuration(p.durationInFrames, "of a <TransitionSeries.Overlay /> component", false);
      const offset = p.offset ?? 0;
      validateOffset(offset, "<TransitionSeries.Overlay />");
      const cut = startFrame + transitionOffsets;
      const halfDuration = p.durationInFrames / 2;
      const from = cut - halfDuration + offset;
      if (from < 0) throw new TypeError(`A <TransitionSeries.Overlay /> extends before frame 0. The overlay starts at frame ${from}. Reduce the duration or adjust the offset.`);
      const prevDuration = sequenceDurations[sequenceDurations.length - 1];
      if (prevDuration !== undefined && halfDuration - offset > prevDuration) {
        throw new TypeError(`A <TransitionSeries.Overlay /> extends beyond the previous sequence. The overlay needs ${halfDuration - offset} frames before the cut, but the previous sequence is only ${prevDuration} frames long.`);
      }
      overlays.push({ from, halfDuration, offset, props: p, key: `overlay-${i}` });
      pendingOverlay = true;
      return;
    }
    if (kind === "transition") {
      if (prevKind === "transition") throw new TypeError(`A <TransitionSeries.Transition /> component must not be followed by another <TransitionSeries.Transition /> component (nth children = ${i - 1} and ${i})`);
      if (prevKind === "overlay") throw new TypeError(`A <TransitionSeries.Overlay /> component must not be followed by a <TransitionSeries.Transition /> component (nth children = ${i - 1} and ${i})`);
      return;
    }
    if (kind !== "seq") {
      throw new TypeError(`The <TransitionSeries /> component only accepts a list of <TransitionSeries.Sequence />, <TransitionSeries.Transition />, and <TransitionSeries.Overlay /> components as its children, but got ${String(child)} instead`);
    }
    const el = child as ReactElement<TransitionSeriesSequenceProps & { loop?: boolean }>;
    const { durationInFrames, offset: offsetProp, children: sceneChildren, ...passed } = el.props;
    if (el.props.loop) throw new Error("<TransitionSeries.Sequence> does not accept `loop`. Put a looping <Sequence> inside the <TransitionSeries.Sequence> instead.");
    const debug = `index = ${i}, duration = ${durationInFrames}`;
    validateDuration(durationInFrames, "of a <TransitionSeries.Sequence /> component", true);
    const offset = offsetProp ?? 0;
    validateOffset(offset, "<TransitionSeries.Sequence />", debug);
    const timeline = durationInFrames / (passed.playbackRate ?? 1);
    const prev = prevKind === "transition" ? (items[i - 1] as ReactElement<TransitionSeriesTransitionProps>).props : null;
    const next = nextKind === "transition" ? (items[i + 1] as ReactElement<TransitionSeriesTransitionProps>).props : null;
    const prevDuration = prev ? prev.timing.getDurationInFrames({ fps }) : null;
    const nextDuration = next ? next.timing.getDurationInFrames({ fps }) : null;

    if (prevDuration !== null) transitionOffsets -= prevDuration;
    let actualStart = startFrame + offset + transitionOffsets;
    startFrame += timeline + offset;
    // A transition first in the series: the scene starts at 0 and the rest shifts.
    if (actualStart < 0) {
      startFrame -= actualStart;
      actualStart = 0;
    }
    sequenceDurations.push(timeline);
    if (pendingOverlay) {
      pendingOverlay = false;
      const last = overlays[overlays.length - 1];
      const after = last.halfDuration + last.offset;
      if (after > timeline) throw new TypeError(`A <TransitionSeries.Overlay /> extends beyond the next sequence. The overlay needs ${after} frames after the cut, but the next sequence is only ${timeline} frames long.`);
    }
    if (nextDuration !== null && timeline < nextDuration) {
      throw new Error(`The duration of a <TransitionSeries.Sequence /> must not be shorter than the duration of the next <TransitionSeries.Transition />. The transition is ${nextDuration} frames long, but the sequence is only ${timeline} frames long (${debug})`);
    }
    if (prevDuration !== null && timeline < prevDuration) {
      throw new Error(`The duration of a <TransitionSeries.Sequence /> must not be shorter than the duration of the previous <TransitionSeries.Transition />. The transition is ${prevDuration} frames long, but the sequence is only ${timeline} frames long (${debug})`);
    }

    const nextFrame = nextDuration === null ? null : frame - actualStart - timeline + nextDuration;
    const nextProgress = next && nextFrame !== null && nextDuration !== null && nextFrame >= 0 && nextFrame < nextDuration ? next.timing.getProgress({ frame: nextFrame, fps }) : null;
    const prevFrame = frame - actualStart;
    const prevProgress = prev && prevDuration !== null && prevFrame >= 0 && prevFrame < prevDuration ? prev.timing.getProgress({ frame: prevFrame, fps }) : null;
    const both = nextProgress !== null && prevProgress !== null;

    // Exiting wraps entering, like Remotion: the exit presentation is the outer layer.
    let content: ReactNode = sceneChildren;
    if (prev && prevProgress !== null && prevDuration !== null) {
      const pres = prev.presentation ?? fallback();
      const Comp = pres.component as ComponentType<PresentationProps>;
      content = (
        <Comp passedProps={pres.props ?? {}} presentationDirection="entering" presentationProgress={prevProgress} presentationDurationInFrames={prevDuration} onElementImage={noop} onUnmount={noop} bothEnteringAndExiting={both}>
          <EnteringScope progress={prevProgress}>{content}</EnteringScope>
        </Comp>
      );
    }
    if (next && nextProgress !== null && nextDuration !== null) {
      const pres = next.presentation ?? fallback();
      const Comp = pres.component as ComponentType<PresentationProps>;
      content = (
        <Comp passedProps={pres.props ?? {}} presentationDirection="exiting" presentationProgress={nextProgress} presentationDurationInFrames={nextDuration} onElementImage={noop} onUnmount={noop} bothEnteringAndExiting={both}>
          <ExitingScope progress={nextProgress}>{content}</ExitingScope>
        </Comp>
      );
    }
    out.push(
      <Sequence key={el.key ?? i} layout={childLayout} {...(passed as Omit<SequenceProps, "children">)} name={passed.name || "<TS.Sequence>"} from={actualStart} durationInFrames={timeline}>
        {content}
      </Sequence>,
    );
  });

  return (
    <>
      {out}
      {overlays.map((o) =>
        o.props.hidden ? null : (
          <Sequence
            key={o.key}
            from={Math.round(o.from)}
            durationInFrames={o.props.durationInFrames}
            name="<TS.Overlay>"
            layout={childLayout}
            premountFor={o.props.premountFor}
            postmountFor={o.props.postmountFor}
            styleWhilePremounted={o.props.styleWhilePremounted}
          >
            {o.props.children}
          </Sequence>
        ),
      )}
    </>
  );
}

export type TransitionSeriesProps = Partial<Omit<SequenceProps, "children">> & { children?: ReactNode } & TransitionSeriesOptions;

/**
 * Scenes in a row with transitions (which overlap neighbors) and overlays
 * (which don't). Takes Sequence props (`from`, `durationInFrames`, `name`,
 * `layout`, `style`...): when any is given the series is wrapped in a
 * Sequence, otherwise it renders without a wrapper.
 */
export function TransitionSeries({ children, defaultPresentation, childLayout, ...seq }: TransitionSeriesProps) {
  const inner = (
    <SeriesChildren defaultPresentation={defaultPresentation} childLayout={childLayout}>
      {children}
    </SeriesChildren>
  );
  if (!Object.values(seq).some((v) => v !== undefined)) return inner;
  return (
    <Sequence {...(seq as Omit<SequenceProps, "children">)} name={seq.name ?? "<TransitionSeries>"}>
      {inner}
    </Sequence>
  );
}
TransitionSeries.Sequence = TSSequence;
TransitionSeries.Transition = TSTransition;
TransitionSeries.Overlay = TSOverlay;
