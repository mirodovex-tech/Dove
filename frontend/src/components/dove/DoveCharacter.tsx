import { useEffect, useMemo, useRef, useState } from 'react';
import {
  renderDove,
  EXPRESSIONS,
  type MouthShape,
  type DoveRig,
} from './rig';
import { textToVisemes, visemeAt, timelineDuration } from './visemes';

/**
 * Dove, the chipmunk — vector edition.
 *
 * Replaces the 48px pixel sheet. Same character, but drawn from paths so the
 * face can actually act: the mouth follows the phonemes of the line being
 * spoken, the eyes blink on their own clock, and the expression is chosen from
 * what the app is doing rather than from a random animation.
 *
 * Performance note: this renders SVG strings, not React elements. Re-rendering
 * one <img> with a data URI at 60fps allocates megabytes a second; swapping the
 * innerHTML of a stable div does not.
 */

export type DoveMood =
  | 'encouraging'
  | 'focused'
  | 'celebratory'
  | 'inquisitive'
  | 'empathetic';

export type DoveSize = 'sm' | 'md' | 'lg' | 'hero';

const PX: Record<DoveSize, number> = { sm: 52, md: 84, lg: 120, hero: 190 };

/* ---------------------------------------------------------------- eyes */

/**
 * Blink on an irregular clock. Uniform blinks read as a metronome; uneven ones
 * read as alive. Occasional double-blink because people do that.
 */
function useBlink(enabled: boolean) {
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    let cancelled = false;

    const schedule = () => {
      const wait = 2200 + Math.random() * 3600;
      timer = window.setTimeout(() => {
        if (cancelled) return;
        setBlinking(true);
        const close = 110 + Math.random() * 40;
        window.setTimeout(() => {
          if (cancelled) return;
          setBlinking(false);
          // one blink in six comes twice
          if (Math.random() < 0.17) {
            window.setTimeout(() => {
              if (cancelled) return;
              setBlinking(true);
              window.setTimeout(() => {
                if (cancelled) return;
                setBlinking(false);
                schedule();
              }, 110);
            }, 130);
          } else {
            schedule();
          }
        }, close);
      }, wait);
    };

    schedule();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled]);

  return blinking;
}

/* ------------------------------------------------------------- speaking */

/**
 * Drives the mouth from whatever text the voice is currently saying.
 * `speechKey` should change whenever a new line starts.
 */
function useVisemes(text: string, speechKey: string, speaking: boolean, rate = 1) {
  const [shape, setShape] = useState<MouthShape>('MBP');
  const timeline = useMemo(() => textToVisemes(text, rate), [text, rate]);

  useEffect(() => {
    if (!speaking || !timeline.length) {
      setShape('MBP');
      return;
    }
    const start = performance.now();
    const dur = timelineDuration(timeline);
    let raf = 0;
    let last: MouthShape = 'MBP';

    const tick = (now: number) => {
      const t = now - start;
      const next = t > dur ? 'MBP' : visemeAt(timeline, t);
      if (next !== last) {
        last = next;
        setShape(next);
      }
      if (t <= dur + 400) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // speechKey is in the deps on purpose: the same line said twice restarts
  }, [speaking, speechKey, timeline]);

  return shape;
}

/* ---------------------------------------------------------------- mood */

function expressionFor(mood: DoveMood, speaking: boolean): DoveRig {
  if (speaking) {
    return { eyes: 'open', brows: mood === 'celebratory' ? 'up' : 'neutral' };
  }
  switch (mood) {
    case 'celebratory':
      return EXPRESSIONS.grin;
    case 'inquisitive':
      return EXPRESSIONS.curious;
    case 'empathetic':
      return EXPRESSIONS.concerned;
    case 'focused':
      return EXPRESSIONS.thinking;
    case 'encouraging':
    default:
      return EXPRESSIONS.happy;
  }
}

/* ------------------------------------------------------------- component */

export function DoveCharacter({
  size = 'md',
  mood = 'encouraging',
  speaking = false,
  speechText = '',
  speechKey = '',
  speechRate = 1,
  dragging = false,
  gesture,
  levitate = true,
  className = '',
  onClick,
  label,
}: {
  size?: DoveSize;
  mood?: DoveMood;
  speaking?: boolean;
  /** The line currently being spoken, used to drive the mouth. */
  speechText?: string;
  /** Change this whenever a new line starts. */
  speechKey?: string;
  speechRate?: number;
  dragging?: boolean;
  /** Transient expression override, e.g. 'wink' on a tap. */
  gesture?: keyof typeof EXPRESSIONS | null;
  levitate?: boolean;
  className?: string;
  onClick?: () => void;
  label?: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const blinking = useBlink(!speaking);
  const viseme = useVisemes(speechText, speechKey, speaking, speechRate);

  const px = PX[size];

  const rig: DoveRig = useMemo(() => {
    if (gesture && EXPRESSIONS[gesture]) return EXPRESSIONS[gesture];
    const base = expressionFor(mood, speaking);

    // Mouth priority: words > expression
    if (speaking) {
      return { ...base, mouth: viseme };
    }
    if (blinking) {
      return { ...base, eyes: 'closed' };
    }
    if (dragging) {
      return { ...base, eyes: 'wide', brows: 'up', mouth: 'O', arms: ['out', 'out'] };
    }
    return base;
  }, [gesture, mood, speaking, blinking, dragging, viseme]);

  // Write the SVG straight into the DOM — see the performance note above.
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    el.innerHTML = renderDove(rig);
  }, [rig]);

  const inner = (
    <div
      ref={hostRef}
      className={`dove-vec${levitate ? ' dove-vec--float' : ''}`}
      style={{ width: px, height: px * (202 / 196), imageRendering: 'auto' }}
      aria-hidden
    />
  );

  if (!onClick) {
    return (
      <span className={`dove-host inline-block ${className}`} role={label ? 'img' : undefined} aria-label={label}>
        {inner}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label ?? 'Talk to Dove'}
      className={`dove-host relative inline-flex items-center justify-center rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050507] ${className}`}
    >
      {inner}
    </button>
  );
}
