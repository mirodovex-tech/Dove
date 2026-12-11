// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/components/motion/kinetic-headline.tsx @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
"use client";

import { useCallback, useState, type CSSProperties, type ElementType } from "react";
import { cn } from "../../lib/cn";
import { typeSize, type TypeSize } from "../../lib/type-size";
import { toCssEase } from "../../lib/motion/easing";
import { kineticProgress, kineticStyle, type KineticEffect } from "../../lib/motion/kinetic";
import { splitWords } from "../../lib/motion/split";
import type { StaggerFrom } from "../../lib/motion/stagger";
import { duration as durations, stagger as staggers, type DurationName, type EaseName } from "../../lib/tokens/motion";

export type KineticHeadlineProps = {
  text: string;
  as?: ElementType;
  /** Animate per character or per word. */
  split?: "chars" | "words";
  effect?: KineticEffect;
  ease?: EaseName;
  /** Seconds per unit, or a duration token. */
  duration?: number | DurationName;
  /** Seconds between units. Defaults to the chars/words stagger token. */
  stagger?: number;
  /** Seconds before the first unit. */
  delay?: number;
  from?: Exclude<StaggerFrom, number>;
  /** Start on mount, or when scrolled into view. */
  trigger?: "mount" | "inview";
  /**
   * Frame-driven mode: render the state at this time (seconds) instead of
   * running CSS animations. Used by video and scroll-scrubbed scenes.
   */
  time?: number;
  /** Type-scale size; inherit keeps the parent's. */
  size?: TypeSize;
  className?: string;
  style?: CSSProperties;
};

/**
 * Headline whose characters or words animate in with one orchestrated
 * stagger. Split markup renders on the server; motion runs in CSS, so the
 * main thread is free. Screen readers get the plain text.
 */
export function KineticHeadline({
  text,
  as: Tag = "h1",
  split = "chars",
  effect = "rise",
  ease = "cinematic",
  duration = "reveal",
  stagger,
  delay = 0,
  from = "start",
  trigger = "mount",
  time,
  size = "inherit",
  className,
  style,
}: KineticHeadlineProps) {
  const words = splitWords(text);
  const dur = typeof duration === "string" ? durations[duration] : duration;
  const each = stagger ?? (split === "chars" ? staggers.chars : staggers.words);
  const n = split === "chars" ? words.reduce((c, w) => c + w.chars.length, 0) : words.length;
  const timing = { duration: dur, stagger: each, delay, ease, from };
  const frameMode = time !== undefined;

  const [inView, setInView] = useState(false);
  const observe = useCallback(
    (el: HTMLElement | null) => {
      if (!el || trigger !== "inview" || frameMode) return;
      const io = new IntersectionObserver(
        ([e]) => {
          if (e.isIntersecting) {
            setInView(true);
            io.disconnect();
          }
        },
        { rootMargin: "0px 0px -10% 0px" },
      );
      io.observe(el);
      return () => io.disconnect();
    },
    [trigger, frameMode],
  );

  // Stagger rank per unit honors `from` by passing the index through kinetic math.
  const rank = (i: number) => {
    if (from === "start") return i;
    if (from === "end") return n - 1 - i;
    const mid = (n - 1) / 2;
    return from === "center" ? Math.abs(i - mid) : mid - Math.abs(i - mid);
  };

  let unit = 0;
  const renderUnit = (content: string, key: string) => {
    const i = unit++;
    const frame = frameMode ? kineticStyle(effect, kineticProgress(i, n, time, timing)) : null;
    const node = (
      <span
        key={key}
        data-unit=""
        style={
          frame
            ? { opacity: frame.opacity, translate: frame.translate, filter: frame.filter }
            : ({ "--k-i": rank(i) } as CSSProperties)
        }
      >
        {content}
      </span>
    );
    return effect === "rise" ? (
      <span key={key} data-mask="">
        {node}
      </span>
    ) : (
      node
    );
  };

  return (
    <Tag
      ref={observe}
      aria-label={text}
      data-slot="kinetic-headline"
      data-effect={effect}
      data-trigger={trigger}
      data-inview={inView ? "" : undefined}
      data-frame={frameMode ? "" : undefined}
      className={cn("text-balance", typeSize[size], className)}
      style={
        {
          "--k-name": `sui-k-${effect}`,
          "--k-dur": `${dur}s`,
          "--k-ease": toCssEase(ease),
          "--k-stagger": `${each}s`,
          "--k-delay": `${delay}s`,
          ...style,
        } as CSSProperties
      }
    >
      <span aria-hidden="true">
        {words.map((w, wi) => (
          <span key={wi}>
            {split === "words" ? (
              renderUnit(w.text, `w${wi}`)
            ) : (
              <span className="inline-block whitespace-nowrap">{w.chars.map((c, ci) => renderUnit(c, `c${wi}-${ci}`))}</span>
            )}
            {wi < words.length - 1 ? " " : null}
          </span>
        ))}
      </span>
    </Tag>
  );
}
