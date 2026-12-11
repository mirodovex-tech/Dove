// SwishyUI proprietary source. Use only within this installed project; no redistribution. See lib/swishyui/LICENSE.md.
// Vendored from SwishyUI (src/lib/tokens/motion.ts @ 5d70121). Do not edit here: change SwishyUI and re-run scripts/export-swishy.ts.
/**
 * Motion tokens: the single source of truth for timing across every lane
 * (DOM, GPU, video). `globals.css` mirrors the duration and easing values
 * as CSS custom properties; `pnpm lint:registry` fails if they drift.
 *
 * Durations are in seconds.
 */

export type Bezier = readonly [number, number, number, number];

export const duration = {
  micro: 0.16,
  ui: 0.32,
  reveal: 0.8,
  scene: 1.6,
} as const;

export const ease = {
  /** Default. Fast start, long soft landing. */
  swish: [0.22, 1, 0.36, 1],
  /** Symmetric, for things that move between two resting places. */
  swishInOut: [0.65, 0, 0.35, 1],
  /** Accelerating exit. */
  swishIn: [0.55, 0, 1, 0.45],
  /** Slow, dramatic in-out for hero choreography and film. */
  cinematic: [0.83, 0, 0.17, 1],
  linear: [0, 0, 1, 1],
} as const satisfies Record<string, Bezier>;

export type SpringParams = {
  stiffness: number;
  damping: number;
  mass: number;
};

export const spring = {
  snappy: { stiffness: 380, damping: 30, mass: 1 },
  soft: { stiffness: 120, damping: 20, mass: 1 },
  bouncy: { stiffness: 260, damping: 14, mass: 1 },
  gentle: { stiffness: 80, damping: 18, mass: 1.2 },
} as const satisfies Record<string, SpringParams>;

/** Seconds between consecutive items. */
export const stagger = {
  chars: 0.018,
  words: 0.06,
  items: 0.08,
} as const;

/** Multipliers for amplitude-like props (distance, blur, strength). */
export const intensity = {
  subtle: 0.4,
  default: 1,
  bold: 1.6,
} as const;

export type DurationName = keyof typeof duration;
export type EaseName = keyof typeof ease;
export type SpringName = keyof typeof spring;
export type StaggerName = keyof typeof stagger;
export type IntensityName = keyof typeof intensity;

export const motion = { duration, ease, spring, stagger, intensity } as const;
