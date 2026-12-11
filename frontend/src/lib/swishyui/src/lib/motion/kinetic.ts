// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/motion/kinetic.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Kinetic text math shared by the CSS (real-time) and frame-driven (video,
 * scroll-scrubbed) renderers. The CSS keyframes in globals.css mirror
 * `kineticStyle` at p = 0 and p = 1; the browser interpolates linearly in
 * eased progress, exactly like `kineticProgress` + `kineticStyle`.
 */
import { resolveEase, type EaseInput } from "./easing";
import { staggerAt, type StaggerFrom } from "./stagger";

export const KINETIC_EFFECTS = ["rise", "fade", "blur", "slide"] as const;
export type KineticEffect = (typeof KINETIC_EFFECTS)[number];

export type KineticTiming = {
  /** Seconds per unit. */
  duration: number;
  /** Seconds between units. */
  stagger: number;
  /** Seconds before the first unit. */
  delay?: number;
  ease?: EaseInput;
  from?: StaggerFrom;
};

/** Eased 0..1 progress of unit `i` of `n` at time `t` seconds. */
export function kineticProgress(i: number, n: number, t: number, timing: KineticTiming): number {
  const start = (timing.delay ?? 0) + staggerAt(i, n, timing.stagger, timing.from ?? "start");
  const raw = timing.duration <= 0 ? (t >= start ? 1 : 0) : (t - start) / timing.duration;
  if (raw <= 0) return 0;
  if (raw >= 1) return 1;
  return resolveEase(timing.ease ?? "cinematic")(raw);
}

/** Total seconds until the last unit settles. */
export function kineticDuration(n: number, timing: KineticTiming): number {
  let last = 0;
  for (let i = 0; i < n; i++) last = Math.max(last, staggerAt(i, n, timing.stagger, timing.from ?? "start"));
  return (timing.delay ?? 0) + last + timing.duration;
}

export type KineticFrame = { opacity: number; translate: string; filter: string };

const r = (v: number) => Math.round(v * 1000) / 1000;

/** Visual state of one unit at eased progress `p`. */
export function kineticStyle(effect: KineticEffect, p: number): KineticFrame {
  const q = 1 - p;
  switch (effect) {
    case "rise":
      return { opacity: 1, translate: `0 ${r(q * 110)}%`, filter: "none" };
    case "fade":
      return { opacity: r(p), translate: `0 ${r(q * 0.35)}em`, filter: "none" };
    case "blur":
      return { opacity: r(p), translate: "0 0", filter: q > 0 ? `blur(${r(q * 0.25)}em)` : "none" };
    case "slide":
      return { opacity: r(p), translate: `${r(q * -0.4)}em 0`, filter: "none" };
  }
}
