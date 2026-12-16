/**
 * Dove's face, driven by mood.
 *
 * The Swishy scene morphs through twelve "landings" on its own clock. That is
 * the wrong behaviour for a character: Dove has to look pleased when a check-in
 * lands, and concerned when a streak breaks — it cannot keep cycling through an
 * animation while it congratulates you.
 *
 * So this wrapper throws away the loop and uses the scene's `frame` prop to park
 * the face on a specific expression. Each Dove mood maps to the landing frame
 * whose drawing reads that way (mapping measured off a pose reference sheet, not
 * guessed — see docs/swishy-face-review.html).
 *
 * The original moods still use their authored frames. New expressions pass
 * shared drawing overrides into the same renderer; blink and speech remain
 * independent of that drawing.
 *
 * Audio performances now pass drawing and mouth controls directly, using the
 * audio element as their clock. The text-only compatibility preview below
 * still uses scene frames; it is NOT audio alignment.
 *
 * Legacy speaking works the opposite way round. A frozen frame has a frozen mouth, so
 * while Dove is being spoken the wrapper stops holding the frame still and
 * walks it through the mood's own hold window instead — the expression is
 * identical at every frame in that window, but the scene's mouth flap runs, so
 * only the mouth moves. `face-talk.ts` picks which frame, from the visemes of
 * the exact sentence being spoken. See that file for the maths.
 */
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';

import { MorphingLineFaceCopy } from '@/components/swishy/morphing-line-face-copy';
import {
  EXPRESSION_DRAWINGS,
  EXPRESSION_DETAILS,
  EXPRESSION_IDS,
  type DoveExpression,
} from '@/lib/doveExpressions';
import { withUserGaze } from '@/lib/doveFaceState';
import type { SpeechFrame } from '@/lib/doveSpeech';
import { useDoveBlink } from '@/lib/doveBlink';
import { makeLipSync } from '@/components/dove3d/lipsync';
import { makeFaceTalk } from './face-talk';

/** Approved legacy mood names plus the draft canonical expression vocabulary. */
export type DoveMood =
  | DoveExpression
  | 'idle'
  | 'encouraging'
  | 'focused'
  | 'celebratory'
  | 'inquisitive'
  | 'empathetic'
  | 'disappointed';

/**
 * Frames chosen by eye off a full 660-frame sweep, then confirmed side by side.
 *
 * The loop only contains five readable expressions — neutral, warm smile, wide
 * smile, furrowed concentration, worried, and a sly lid — so the six moods are
 * mapped onto the frames that are *visibly different from each other*, not onto
 * frames that merely sort-of fit. Two moods sharing a smile would read as the
 * face not changing at all.
 *
 *   0    neutral stare, wide eyes, flat mouth       → idle
 *   60   wide eyes + the broadest smile in the loop → celebratory
 *   150  brows angled down, flat mouth              → focused
 *   180  brows raised, half-lidded, small smile     → encouraging
 *   240  brows flat, round worried eyes, frown      → empathetic
 *   360  flat lids, sideways glance, flat mouth     → inquisitive
 */
export const MOOD_FRAME: Record<DoveMood, number> = {
  ...(Object.fromEntries(EXPRESSION_IDS.map((id) => [id, 0])) as Record<DoveExpression, number>),
  idle: 0,
  celebratory: 60,
  focused: 0, // Softer custom drawing, independent neutral speaking window.
  encouraging: 180,
  empathetic: 240,
  inquisitive: 360,
  disappointed: 0, // Custom drawing on the neutral pose's speaking window.
};

/**
 * Which pose each mood frame sits in. The face may only move inside its own
 * pose's hold — one frame earlier or later and it is mid-morph into a
 * different expression, which would visibly flicker while talking.
 *
 * These line up with the loop's landings, which is why the mood frames were
 * chosen one per pose in the first place.
 */
export const MOOD_POSE: Record<DoveMood, number> = {
  ...(Object.fromEntries(EXPRESSION_IDS.map((id) => [id, 0])) as Record<DoveExpression, number>),
  idle: 0,
  celebratory: 1,
  focused: 0,
  encouraging: 3,
  empathetic: 4,
  inquisitive: 6,
  disappointed: 0,
};

/** A short line describing what each mood is doing, for captions and tests. */
export const MOOD_LABEL: Record<DoveMood, string> = {
  ...(Object.fromEntries(EXPRESSION_IDS.map((id) => [id, EXPRESSION_DETAILS[id].label])) as Record<
    DoveExpression,
    string
  >),
  idle: 'At rest',
  celebratory: 'Delighted',
  focused: 'Concentrating',
  encouraging: 'Warm, open',
  empathetic: 'Concerned',
  inquisitive: 'Asking',
  disappointed: 'Disappointed, but still with you',
};

/**
 * Map the mood the backend sends (`bubble_mood`) onto a face mood.
 *
 * `bubble_mood` is only three values, but the face has six, and the text
 * already tells us which of the wounded or the triumphant variants to use:
 * "missed" and "tough" belong to empathetic, not to encouraging.
 */
export function moodFromReply(
  bubbleMood: 'encouraging' | 'focused' | 'celebratory' | undefined,
  spokenText?: string,
): DoveMood {
  const text = (spokenText ?? '').toLowerCase();
  const readsBad =
    /\b(missed|struggl|tough|sorry|hard week|fell off|setback|broke|broke the streak|burns? out)\b/.test(
      text,
    );

  if (bubbleMood === 'celebratory') return 'celebratory';
  if (bubbleMood === 'focused') return 'focused';
  if (readsBad) return 'empathetic';
  if (bubbleMood === 'encouraging') return 'encouraging';
  return 'idle';
}

export interface DoveFaceProps {
  /** Fill an immersive viewport without changing the authored scene. */
  fullScreen?: boolean;
  /** App-level framing; vendor geometry remains unchanged. */
  faceSize?: number;
  /** Audio-clock-driven performance. Takes priority over text-estimated speech. */
  performance?: SpeechFrame;
  mood?: DoveMood;
  /** Container size in px. The face is square inside it. */
  size?: number;
  /** Background of the face plate. Defaults to the scene's yellow. */
  backgroundColor?: string;
  /** Line colour. Defaults to the scene's ink. */
  inkColor?: string;
  /** Set false to stop the Google Fonts request (the face draws no text). */
  loadFonts?: boolean;
  /**
   * The exact line being spoken right now, or null when Dove is silent.
   * When set, the mouth follows the words; when null, the face holds still.
   */
  speech?: string | null;
  /**
   * How long `speech` takes to say, in ms. Pass the real duration when you
   * have it — phoneme timings are stretched to fit, so the mouth lands on the
   * last word instead of finishing early.
   */
  speechDurationMs?: number;
  /**
   * When set, the mouth follows `speech` from this timestamp (ms since the
   * audio started) instead of from mount. Used when audio and face start at
   * slightly different moments.
   */
  speechStartedAt?: number | null;
  className?: string;
  style?: CSSProperties;
  /**
   * Blink on his own every few seconds. On by default: a face that never
   * blinks reads as a sticker, and Dove is meant to feel present.
   */
  autoBlink?: boolean;
  /**
   * Set to a number that changes each time you want a blink (a counter, a
   * timestamp, anything). Every new value fires exactly one blink.
   */
  blinkSignal?: number;
}

/**
 * The face fills a square box by using `fit="fill"` inside a square container
 * and scaling the scene up. The scene is authored 1080×1920, so at `fill` it
 * stretches; `scale` pushes the head to fill the square without letterboxing.
 */
export function DoveFace({
  performance: audioPerformance,
  fullScreen = false,
  faceSize,
  mood = 'idle',
  size = 96,
  backgroundColor = '#f7ff6e',
  inkColor = '#0a0a0a',
  loadFonts = false,
  speech = null,
  speechDurationMs,
  speechStartedAt = null,
  className,
  style,
  autoBlink = true,
  blinkSignal,
}: DoveFaceProps) {
  const externallyDriven = audioPerformance !== undefined;
  const [settle, setSettle] = useState(false);
  const prevMood = useRef(mood);
  const [talkFrame, setTalkFrame] = useState<number | null>(null);

  // A mood change is the character reacting. A short settle makes it read as a
  // reaction instead of a jump cut between two drawings. Respects reduced
  // motion by simply not running.
  useEffect(() => {
    if (externallyDriven) {
      prevMood.current = mood;
      setSettle(false);
      return;
    }
    if (prevMood.current === mood) return;
    prevMood.current = mood;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    setSettle(true);
    const t = window.setTimeout(() => setSettle(false), 420);
    return () => window.clearTimeout(t);
  }, [mood, externallyDriven]);

  /* ---- legacy text preview: new audio performances bypass this path ---- */
  const talking = !externallyDriven && Boolean(speech && speech.trim());
  useEffect(() => {
    if (!talking || !speech) {
      setTalkFrame(null);
      return undefined;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setTalkFrame(null);
      return undefined;
    }

    // The mouth runs for as long as the line takes. With no measured duration,
    // estimate from length (~46 ms/char matches the 3D rig) so the mouth and
    // the sentence finish together rather than the mouth running out early.
    const duration = Math.max(600, speechDurationMs ?? Math.min(11_000, speech.length * 46));
    const sync = makeLipSync(speech, duration);
    const talk = makeFaceTalk(sync, { pose: MOOD_POSE[mood] });
    const origin = speechStartedAt ?? performance.now();

    let raf = 0;
    let lastPainted = -1;
    const tick = () => {
      const t = performance.now() - origin;
      if (t >= duration + 120) {
        setTalkFrame(null); // mouth shut, back to the held mood frame
        return;
      }
      const f = talk.frameFor(Math.max(0, t));
      // Only re-render when the frame actually changes: 30 discrete poses a
      // second, not 60 identical renders.
      if (f !== lastPainted) {
        lastPainted = f;
        setTalkFrame(f);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setTalkFrame(null);
    };
  }, [talking, speech, speechDurationMs, speechStartedAt, mood]);

  // Blinking is independent of mood and of speech: the eyes close while the
  // mouth keeps talking, which is what real faces do.
  const blinkAmount = useDoveBlink({ enabled: autoBlink, signal: blinkSignal });

  // While talking, the frame is the mouth position; the pose it came from is
  // guaranteed to be this mood's, so the expression does not change.
  const frame = externallyDriven ? 0 : (talkFrame ?? MOOD_FRAME[mood]);
  const drawing = Object.hasOwn(EXPRESSION_DRAWINGS, mood)
    ? EXPRESSION_DRAWINGS[mood as DoveExpression]
    : undefined;
  // Custom drawings use the neutral mouth window. A surprised resting mouth
  // must still close on M/B/P when speaking, rather than stay permanently open.
  const expression =
    drawing && talking && MOOD_POSE[mood] === 0 ? { ...drawing, open: 0 } : drawing;

  return (
    <div
      className={className}
      style={{
        width: size,
        height: size,
        borderRadius: size >= 120 ? 28 : Math.round(size * 0.26),
        overflow: 'hidden',
        background: backgroundColor,
        display: 'grid',
        placeItems: 'center',
        transform: settle ? 'scale(1.015)' : 'scale(1)',
        transition: 'transform 420ms cubic-bezier(0.2, 0.9, 0.3, 1)',
        ...style,
      }}
      data-gaze="user"
      data-expression={audioPerformance?.expression ?? mood}
      data-viseme={audioPerformance?.viseme}
      data-mouth-open={audioPerformance?.mouth.openness}
      aria-hidden="true"
    >
      <MorphingLineFaceCopy
        frame={frame}
        fit="fill"
        backgroundColor={backgroundColor}
        inkColor={inkColor}
        faceSize={faceSize ?? (fullScreen ? 1.5 : 1.25)}
        size={1.1}
        loadFonts={loadFonts}
        blinkAmount={blinkAmount}
        expression={withUserGaze(audioPerformance?.face ?? expression)}
        mouth={audioPerformance?.mouth}
        style={{ width: '100%', height: '100%' }}
      />
    </div>
  );
}

export default DoveFace;
