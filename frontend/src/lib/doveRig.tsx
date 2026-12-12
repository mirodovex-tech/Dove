/**
 * A live rig for Dove's face.
 *
 * Why this exists
 * ---------------
 * The Swishy scene is a 660-frame loop with eleven keyframed poses. It blinks
 * at two fixed moments (frames 92 and 475) and nowhere else, so "blink now",
 * "look left", "flinch" and "glance away" were not expressible. Those are
 * exactly the things that make a character feel alive.
 *
 * This file is the same face - the same proportions, the same strokes, the same
 * yellow - but a frame is computed from a state object rather than looked up in
 * a table. That means every attribute below is a dial that can be moved at any
 * time, including in the middle of a blink or a glance.
 *
 * The geometry is lifted from `morphing-line-face-copy.scene.js` so the face is
 * identical to the one that was signed off:
 *
 *   eyes     ellipses at x = ±62, rx = V.eye, ry = V.eye * openness
 *   pupils   circles at (px ± spread, py), r = V.pupil
 *   brows    lines at y = -V.eye - 27 ± pinch, raised by V.brow
 *   mouth    quad at (mx, 96 + my), width V.mw, curve, opening
 *
 * Everything here is deliberate: if a value is not in this file, Dove cannot
 * express it.
 */
import { SUPPORTIVE_DISAPPOINTMENT } from './doveExpressions';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

export type FaceState = {
  /** Eye radius. 48 is the resting size. */
  eye: number;
  /** How open each eye is, 0 = shut, 1 = open. This is what blinks move. */
  left: number;
  right: number;
  /** Pupil centre, in face units. Negative is left and up. */
  px: number;
  py: number;
  /** How far the pupils sit from the centre of each eye. */
  spread: number;
  pupil: number;
  /** Upper lid line, 0–1. Above 0.01 he is half-lidded. */
  lid: number;
  /** Brow height. Positive raises, negative lowers. */
  brow: number;
  /** Inner-brow tension. Positive pinches inward and reads as worry or focus. */
  pinch: number;
  /** One brow drawn differently from the other: the sceptical look. */
  asym: number;
  /** Mouth width. */
  mw: number;
  /** Mouth curve. Positive is a smile, negative is a frown. */
  curve: number;
  /** How far the mouth is open, in face units. */
  open: number;
  mx: number;
  my: number;
  /** Mouth rotation, degrees. */
  slant: number;
  /** Whole-head rotation, degrees. **/
  tilt: number;
  /** Head scale. */
  face: number;
  teeth: number;
  tongue: number;
};

/** The neutral face: wide eyes, flat mouth. */
export const NEUTRAL: FaceState = {
  eye: 48,
  left: 1,
  right: 1,
  px: 0,
  spread: 0,
  py: 4,
  pupil: 7,
  lid: 0,
  brow: 0,
  pinch: 0,
  asym: 0,
  mw: 52,
  curve: 0,
  open: 0,
  mx: 4,
  my: 0,
  slant: 0,
  tilt: 0,
  face: 1,
  teeth: 0,
  tongue: 0,
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function blendFace(from: FaceState, to: FaceState, t: number): FaceState {
  const out = {} as FaceState;
  const k = easeInOut(clamp01(t));
  (Object.keys(NEUTRAL) as (keyof FaceState)[]).forEach((key) => {
    out[key] = lerp(from[key], to[key], k);
  });
  return out;
}

/**
 * Every expression Dove can hold, described in the rig's own terms.
 *
 * These are the same seven reads the scene had (so nothing that was signed off
 * is lost), plus the ones the loop could not do.
 */
export const EXPRESSIONS = {
  disappointed: { ...NEUTRAL, ...SUPPORTIVE_DISAPPOINTMENT },
  /** P0 — neutral stare, wide eyes, flat mouth. The idle face. */
  idle: { ...NEUTRAL },

  /** P1 — wide eyes and the broadest smile in the loop. */
  celebratory: {
    ...NEUTRAL, left: 0.78, right: 0.78, py: 12, brow: 7, pinch: -19,
    mw: 51, curve: 24, open: 1, my: 5, tilt: -2,
  },

  /** P2 — brows angled down and in, flat mouth: concentrating. */
  focused: {
    ...NEUTRAL, eye: 45, py: 1, pupil: 6, lid: 0.2, brow: 3, pinch: 23,
    mw: 65, curve: 7, open: 4, my: 3, tilt: -3,
  },

  /** P3 — brows raised, half-lidded, small smile: warm and open. */
  encouraging: {
    ...NEUTRAL, left: 0.67, right: 0.78, px: -8, py: 11, brow: -4, pinch: -11,
    asym: 5, mw: 46, curve: 19, open: 1, mx: -5, slant: 4, tilt: 3,
  },

  /** P4 — round worried eyes, frown: concerned. */
  empathetic: {
    ...NEUTRAL, left: 0.88, right: 0.96, px: 6, py: -1, brow: 8, asym: 5,
    mw: 70, curve: -23, open: 5, mx: 4, tongue: 0.5, tilt: 4,
  },

  /** P5 — flat lids, sideways glance: asking. This is `inquisitive`'s home. */
  inquisitive: {
    ...NEUTRAL, left: 0.025, right: 0.95, px: 12, py: 0, brow: 8, asym: 18,
    mw: 68, curve: -22, open: 1, mx: 8, slant: -6, tilt: -5,
  },

  /* ---- the ones the baked loop could not reach ---- */

  /** Eyes shut. Held, this is a slow blink; for 190 ms, it is a blink. */
  blink: { ...NEUTRAL, left: 0.02, right: 0.02 },

  /** A single wink, right eye only — the same numbers the loop uses for it. */
  wink: { ...NEUTRAL, left: 0.025, right: 0.95, curve: 18, brow: 6, tilt: -4 },

  /** Looking away — up and to the side, thinking about it. */
  glance: { ...NEUTRAL, px: 20, py: -14, lid: 0.18, brow: 4, tilt: 2 },

  /** Looking down — the apologetic, considering-the-floor look. */
  down: { ...NEUTRAL, px: -6, py: 20, lid: 0.34, brow: -6, pinch: 5, curve: -9 },

  /** Surprised: everything open, brows high, mouth agape. */
  surprised: {
    ...NEUTRAL, eye: 54, left: 1.1, right: 1.1, spread: 12, py: -9, pupil: 4,
    brow: 14, asym: 9, mw: 73, curve: -17, open: 12, my: 1, tilt: -5,
  },

  /** Sly: one eye down, mouth pushed to one side. Straight from the loop. */
  sly: {
    ...NEUTRAL, left: 0.7, right: 0.9, px: 13, py: 3, brow: 4, asym: 12,
    mw: 68, curve: -12, open: 1, mx: 9, slant: -12, tilt: 3,
  },

  /** Dimmed attention — half there, half thinking. */
  subdued: {
    ...NEUTRAL, left: 0.53, right: 0.58, px: 12, py: 8, lid: 0.17, brow: -5,
    mw: 54, curve: 1, mx: 6, slant: 5, tilt: -2,
  },
  talk: {
    ...NEUTRAL, left: 0.92, right: 0.92, px: 2, py: 2, brow: 3, mw: 57, curve: -4, open: 3, my: 2,
  },
} satisfies Record<string, FaceState>;

export type ExpressionName = keyof typeof EXPRESSIONS;

/**
 * The animated rig.
 *
 * It owns three things a static pose cannot: a mood that eases in, blinks that
 * fire on their own schedule, and gaze that drifts. On top of that it exposes
 * `blink()` and `setGaze()` so a caller can trigger either directly.
 */
export class DoveRig {
  private current: FaceState = { ...NEUTRAL };
  private target: FaceState = { ...NEUTRAL };
  private blendStart = 0;
  private blendMs = 280;

  private blinkUntil = 0;
  private blinkClosedAt = 0;
  private nextBlink = 0;
  private gaze: { x: number; y: number } = { x: 0, y: 0 };
  private gazeTarget = { x: 0, y: 0 };
  private mood: ExpressionName = 'idle';

  constructor(now = performance.now()) {
    this.nextBlink = now + 2200 + Math.random() * 2600;
  }

  setMood(name: ExpressionName, now = performance.now(), blendMs = 260) {
    if (this.mood === name) return;
    this.mood = name;
    this.target = { ...EXPRESSIONS[name] };
    this.current = this.sample(now);
    this.blendStart = now;
    this.blendMs = blendMs;
  }

  /** Fire a blink now. 190 ms closed, then open. */
  blink(now = performance.now()) {
    if (now < this.blinkUntil) return;
    this.blinkClosedAt = now;
    this.blinkUntil = now + 190;
  }

  /** Look somewhere. x and y are face units: negative is left and up. */
  setGaze(x: number, y: number) {
    this.gazeTarget = { x, y };
  }

  /** The state for this moment, including blink and gaze. */
  sample(now = performance.now()): FaceState {
    const t = clamp01((now - this.blendStart) / this.blendMs);
    const base = blendFace(this.current, this.target, t);

    // Blink on his own every few seconds, so he is never a still image.
    if (now >= this.nextBlink) {
      this.blink(now);
      this.nextBlink = now + 2600 + Math.random() * 3200;
    }

    // Blink envelope: shut quickly, hold, open.
    if (now < this.blinkUntil) {
      const elapsed = now - this.blinkClosedAt;
      const close = clamp01(elapsed / 70);
      const openStart = 110;
      const open = elapsed > openStart ? clamp01((elapsed - openStart) / 80) : 0;
      const shut = close * (1 - open);
      base.left = base.left * (1 - shut * 0.97);
      base.right = base.right * (1 - shut * 0.97);
    }

    // Gaze eases toward its target so the eyes never snap.
    this.gaze.x += (this.gazeTarget.x - this.gaze.x) * 0.14;
    this.gaze.y += (this.gazeTarget.y - this.gaze.y) * 0.14;
    base.px += this.gaze.x;
    base.py += this.gaze.y;

    return base;
  }

  get expression(): ExpressionName {
    return this.mood;
  }
}

/** Draw one frame of the rig as SVG. Faithful to the scene's geometry. */
export function FaceSvg({
  face,
  ink = '#0a0a0a',
  ground = '#f7ff6e',
  size = 1,
  lineWeight = 1,
  className,
  style,
}: {
  face: FaceState;
  ink?: string;
  ground?: string;
  size?: number;
  lineWeight?: number;
  className?: string;
  style?: CSSProperties;
}) {
  // The scene works in a 1080-unit square; keeping its scale means the face is
  // identical to the one that was approved, not a redraw.
  const u = 1080 / 1080;
  const V = face;
  const lw = 11 * lineWeight;
  const sc = 2.6 * u * size;
  const cx = 540;
  const cy = 540;

  const eye = (x: number, side: number) => {
    const openness = side < 0 ? V.left : V.right;
    const ry = Math.max(2, V.eye * openness);
    const closed = clamp01(1 - Math.min(1, openness));

    /**
     * A squashed ellipse is not a closed eye: it reads as a squint, and the
     * pupil still shows through the sliver. So past ~70% closed the outline
     * crossfades into a single lid line, which is what a shut eye actually
     * looks like on a face drawn with strokes.
     */
    const shut = smoothstep(0.62, 0.86, closed);
    const lidLineY = Math.min(ry * 0.35, 14);

    const lidY = -ry + V.lid * ry * 1.65;
    const lidHalf = V.eye * Math.sqrt(Math.max(0, 1 - (lidY / ry) * (lidY / ry)));
    const lift = V.brow + (side < 0 ? V.asym : -V.asym) * 0.5;
    const outerY = -V.eye - 27 - lift - V.pinch;
    const innerY = -V.eye - 27 - lift + V.pinch;

    return (
      <g key={side} transform={`translate(${x} 0)`}>
        <ellipse
          cx={0}
          cy={0}
          rx={V.eye}
          ry={ry}
          fill="none"
          stroke={ink}
          strokeWidth={lw}
          opacity={1 - shut}
        />
        <circle
          cx={V.px + side * V.spread}
          cy={Math.max(-ry + V.pupil + 3, Math.min(ry - V.pupil - 3, V.py))}
          r={V.pupil}
          fill={ink}
          opacity={clamp01((1 - closed) * 4) * (1 - shut)}
        />
        {shut > 0.01 ? (
          // The closed lid: a shallow downward arc, the lash line.
          <path
            d={`M ${-V.eye} ${lidLineY} Q 0 ${lidLineY + ry * 0.9 + 6} ${V.eye} ${lidLineY}`}
            fill="none"
            stroke={ink}
            strokeWidth={lw}
            strokeLinecap="round"
            opacity={shut}
          />
        ) : null}
        {V.lid > 0.01 && shut < 0.99 ? (
          <path
            d={`M ${-lidHalf} ${lidY} L ${lidHalf} ${lidY}`}
            fill="none"
            stroke={ink}
            strokeWidth={lw}
            strokeLinecap="round"
            opacity={clamp01(V.lid * 3) * (1 - shut)}
          />
        ) : null}
        <path
          d={`M -26 ${side < 0 ? outerY : innerY} L 26 ${side < 0 ? innerY : outerY}`}
          fill="none"
          stroke={ink}
          strokeWidth={lw * 1.1}
        />
      </g>
    );
  };

  const mouthWidth = V.mw;
  const leftY = -V.curve * 0.4;
  const rightY = -V.curve * 0.2;
  const mouthTop = `M ${-mouthWidth / 2} ${leftY} Q 0 ${V.curve} ${mouthWidth / 2} ${rightY}`;
  const mouthShape = `${mouthTop} Q 0 ${V.curve + V.open * 1.45} ${-mouthWidth / 2} ${leftY} Z`;

  return (
    <svg
      viewBox="0 0 1080 1080"
      className={className}
      style={{ width: '100%', height: '100%', display: 'block', background: ground, ...style }}
      aria-hidden
    >
      <g transform={`translate(${cx} ${cy}) scale(${sc}) rotate(${V.tilt})`}>
        {eye(-62, -1)}
        {eye(62, 1)}
        <path d="M -6 22 Q 12 30 2 48" fill="none" stroke={ink} strokeWidth={lw} strokeLinecap="round" />
        <g transform={`translate(${V.mx} ${96 + V.my}) rotate(${V.slant})`}>
          <path
            d={mouthShape}
            fill={ink}
            fillOpacity={clamp01(V.open / 9)}
            stroke={ink}
            strokeOpacity={clamp01(V.open / 7)}
            strokeWidth={lw}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path d={mouthTop} fill="none" stroke={ink} strokeWidth={lw} strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

/**
 * The rig, wired to React.
 *
 * Renders at 30 fps while the tab is visible and stops when it is not, so a
 * face sitting in a corner costs nothing when nobody is looking at it.
 */
export function useDoveRig(initial: ExpressionName = 'idle') {
  const rigRef = useRef<DoveRig | null>(null);
  if (rigRef.current === null) rigRef.current = new DoveRig();
  const rig = rigRef.current;

  const [face, setFace] = useState<FaceState>(() => EXPRESSIONS[initial]);

  useEffect(() => {
    rig.setMood(initial, performance.now(), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      // 30 fps is the scene's rate; matching it keeps the motion identical.
      if (!document.hidden && now - last > 32) {
        last = now;
        setFace(rig.sample(now));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [rig]);

  return {
    face,
    rig,
    setMood: (name: ExpressionName, blendMs?: number) => rig.setMood(name, performance.now(), blendMs),
    blink: () => rig.blink(),
    look: (x: number, y: number) => rig.setGaze(x, y),
  };
}
