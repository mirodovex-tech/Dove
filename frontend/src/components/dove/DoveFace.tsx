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
 * The scene and the player are untouched; this only sets their props.
 */
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';

import { MorphingLineFaceCopy } from '@/components/swishy/morphing-line-face-copy';

/** The moods Dove actually uses across the app. */
export type DoveMood =
  | 'idle'
  | 'encouraging'
  | 'focused'
  | 'celebratory'
  | 'inquisitive'
  | 'empathetic';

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
  idle: 0,
  celebratory: 60,
  focused: 150,
  encouraging: 180,
  empathetic: 240,
  inquisitive: 360,
};

/** A short line describing what each mood is doing, for captions and tests. */
export const MOOD_LABEL: Record<DoveMood, string> = {
  idle: 'At rest',
  celebratory: 'Delighted',
  focused: 'Concentrating',
  encouraging: 'Warm, open',
  empathetic: 'Concerned',
  inquisitive: 'Asking',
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
  mood?: DoveMood;
  /** Container size in px. The face is square inside it. */
  size?: number;
  /** Background of the face plate. Defaults to the scene's yellow. */
  backgroundColor?: string;
  /** Line colour. Defaults to the scene's ink. */
  inkColor?: string;
  /** Set false to stop the Google Fonts request (the face draws no text). */
  loadFonts?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * The face fills a square box by using `fit="fill"` inside a square container
 * and scaling the scene up. The scene is authored 1080×1920, so at `fill` it
 * stretches; `scale` pushes the head to fill the square without letterboxing.
 */
export function DoveFace({
  mood = 'idle',
  size = 96,
  backgroundColor = '#f7ff6e',
  inkColor = '#0a0a0a',
  loadFonts = false,
  className,
  style,
}: DoveFaceProps) {
  const frame = MOOD_FRAME[mood];
  const [settle, setSettle] = useState(false);
  const prevMood = useRef(mood);

  // A mood change is the character reacting. A short settle makes it read as a
  // reaction instead of a jump cut between two drawings. Respects reduced
  // motion by simply not running.
  useEffect(() => {
    if (prevMood.current === mood) return;
    prevMood.current = mood;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    setSettle(true);
    const t = window.setTimeout(() => setSettle(false), 420);
    return () => window.clearTimeout(t);
  }, [mood]);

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
      aria-hidden="true"
    >
      <MorphingLineFaceCopy
        frame={frame}
        fit="fill"
        backgroundColor={backgroundColor}
        inkColor={inkColor}
        faceSize={1.25}
        size={1.1}
        loadFonts={loadFonts}
        style={{ width: '100%', height: '100%' }}
      />
    </div>
  );
}

export default DoveFace;
