/**
 * lip-sync — real phonemes driving the jaw.
 *
 * The 3D mouth used to be two detuned sines. It looked like speech, but it had
 * nothing to do with the words: he opened wide on "m" and closed on "ah". The
 * app already ships a working phoneme system in `components/dove/visemes.ts`
 * (text → timed MouthShape list) — this file is the adapter that was missing.
 *
 * Result: the jaw closes on m/b/p, narrows on w/q, and opens wide on ah. Same
 * output drives both the 3D jaw bone and the 2D fallback ellipse, so the two
 * can never disagree about what a word looks like.
 */
import { timelineDuration, textToVisemes } from '../dove/visemes';
import type { MouthShape } from '../dove/rig';

/**
 * How far the jaw drops for each shape, 0 (shut) → 1 (wide).
 * These are jaw heights, not mouth shapes: only the jaw bone and the 2D
 * ellipse read this, so width is approximated by how open the vowel is.
 */
const OPEN: Record<MouthShape, number> = {
  MBP: 0.0, // lips pressed — the one that proves sync is real
  rest: 0.0,
  sad: 0.06,
  smile: 0.12,
  FV: 0.14, // tongue between teeth, nearly closed
  grin: 0.2,
  L: 0.26,
  WQ: 0.32,
  I: 0.44,
  U: 0.5,
  E: 0.58,
  O: 0.72,
  AA: 1.0,
  yawn: 1.0,
};

export interface LipSync {
  /** How long the timeline runs once scaled to the spoken duration. */
  duration: number;
  /** Jaw openness 0..1 at `t` ms into the line. */
  sample: (tMs: number) => number;
  /** Which phoneme is on the lips at `t` ms — useful for debugging. */
  shapeAt: (tMs: number) => MouthShape;
}

/**
 * @param text        The exact line being spoken.
 * @param durationMs  How long it actually takes. Phoneme durations assume a
 *                    neutral rate, so they are rescaled to fit; without this
 *                    the mouth finishes the sentence early and then sits open
 *                    for a second, which looks drunk.
 */
export function makeLipSync(text: string, durationMs: number): LipSync {
  const timeline = textToVisemes(text);
  const natural = timelineDuration(timeline) || 1;
  const target = Math.max(400, durationMs);
  const rate = natural / target; // >1 = compress, <1 = stretch

  // Cumulative marks, already scaled into real time.
  const marks: { at: number; open: number; shape: MouthShape }[] = [];
  let acc = 0;
  for (const v of timeline) {
    acc += v.ms / rate;
    marks.push({ at: acc, open: OPEN[v.shape] ?? 0.4, shape: v.shape });
  }
  const duration = acc || target;

  const shapeAt = (tMs: number): MouthShape => {
    for (const m of marks) if (tMs < m.at) return m.shape;
    return 'MBP';
  };

  const sample = (tMs: number): number => {
    if (!marks.length) return 0;
    if (tMs <= 0) return 0;
    if (tMs >= duration) return 0;

    // Interpolate between the two surrounding marks, then HOLD the target for
    // the rest of the segment.
    //
    // A pure blend ramps straight through every closure, so "map" never
    // actually shut its mouth — measured at 3% closed frames, which reads as a
    // jaw that wobbles rather than a mouth that speaks. Moving over the first
    // 45% and then dwelling gives each shape a visible plateau, which is what
    // the eye needs at 150 px.
    const LEAD = 0.45;
    let prevAt = 0;
    let prevOpen = 0;
    for (const m of marks) {
      if (tMs < m.at) {
        const span = m.at - prevAt;
        const k = span <= 0 ? 1 : Math.min(1, (tMs - prevAt) / (span * LEAD));
        // Ease only the opening edge; closing is naturally faster.
        const eased = m.open < prevOpen ? k * k : 1 - (1 - k) * (1 - k);
        return prevOpen + (m.open - prevOpen) * eased;
      }
      prevAt = m.at;
      prevOpen = m.open;
    }
    return 0;
  };

  return { duration, sample, shapeAt };
}
