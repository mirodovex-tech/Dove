// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/video/timing.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
"use client";

import { Children, createContext, Fragment, isValidElement, use, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { ABSOLUTE_FILL_STYLE, Sequence, TimeScope, useTimeState, type SequenceProps } from "./film";

/** Full-size flex column layer. */
export function AbsoluteFill({ style, className, children, ...rest }: { style?: CSSProperties; className?: string; children?: ReactNode } & Omit<React.ComponentProps<"div">, "style" | "className" | "children">) {
  return (
    <div data-slot="absolute-fill" className={className} style={{ ...ABSOLUTE_FILL_STYLE, ...style }} {...rest}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------ Series */

export type SeriesSequenceProps = Omit<SequenceProps, "from" | "durationInFrames"> & {
  durationInFrames: number;
  /** Shift this item: negative overlaps the previous one, positive leaves a gap. Later items move with it. */
  offset?: number;
};

function SeriesSequence(props: SeriesSequenceProps): ReactElement {
  void props;
  throw new Error("<Series.Sequence> must be a direct child of <Series>");
}

function flatten(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((c) => (isValidElement<{ children?: ReactNode }>(c) && c.type === Fragment ? flatten(c.props.children) : [c]));
}

/** Plays its <Series.Sequence> children one after another. */
export function Series({ children }: { children: ReactNode }) {
  const list = flatten(children);
  const specs = list.map((child, i) => {
    if (!isValidElement<SeriesSequenceProps>(child) || child.type !== SeriesSequence) {
      throw new Error("<Series> only accepts <Series.Sequence> children");
    }
    if (!Number.isFinite(child.props.durationInFrames) && i < list.length - 1) {
      throw new Error("only the last <Series.Sequence> may have an infinite durationInFrames");
    }
    return { key: child.key ?? i, props: child.props };
  });
  const starts = specs.reduce<number[]>((acc, s, i) => {
    const prevEnd = i === 0 ? 0 : acc[i - 1] + specs[i - 1].props.durationInFrames;
    return [...acc, prevEnd + (s.props.offset ?? 0)];
  }, []);
  return (
    <>
      {specs.map(({ key, props }, i) => {
        const { durationInFrames, offset: _offset, ...rest } = props;
        void _offset;
        return <Sequence key={key} from={starts[i]} durationInFrames={durationInFrames} {...rest} />;
      })}
    </>
  );
}
Series.Sequence = SeriesSequence;

/* ------------------------------------------------------------ Loop */

const LoopContext = createContext<{ iteration: number; durationInFrames: number } | null>(null);

export type LoopProps = {
  durationInFrames: number;
  /** How many times to play. Default forever. */
  times?: number;
  layout?: SequenceProps["layout"];
  name?: string;
  style?: CSSProperties;
  className?: string;
  children: ReactNode;
};

/** Repeats its children every `durationInFrames`. */
export function Loop({ durationInFrames, times = Infinity, layout = "absolute-fill", name, style, className, children }: LoopProps) {
  const { frame } = useTimeState();
  if (!(durationInFrames > 0)) throw new Error(`<Loop> durationInFrames must be positive, got ${durationInFrames}`);
  if (!(times > 0)) throw new Error(`<Loop> times must be positive, got ${times}`);
  const iteration = Math.floor(frame / durationInFrames);
  if (frame < 0 || iteration >= times) return null;
  return (
    <LoopContext value={{ iteration, durationInFrames }}>
      <Sequence from={iteration * durationInFrames} durationInFrames={durationInFrames} layout={layout} name={name} style={style} className={className}>
        {children}
      </Sequence>
    </LoopContext>
  );
}

/** Inside a <Loop>: which iteration is playing. Null outside loops. */
export function useLoop(): { iteration: number; durationInFrames: number } | null {
  return use(LoopContext);
}

/* ------------------------------------------------------------ Freeze */

export type FreezeProps = {
  /** Local frame to hold. */
  frame: number;
  /** Freeze only when true (or when the function returns true for the current frame). */
  active?: boolean | ((frame: number) => boolean);
  children: ReactNode;
};

/** Holds its children on one frame. */
export function Freeze({ frame, active = true, children }: FreezeProps) {
  const t = useTimeState();
  const on = typeof active === "function" ? active(t.frame) : active;
  if (!on) return <>{children}</>;
  return <TimeScope value={{ ...t, frame }}>{children}</TimeScope>;
}
