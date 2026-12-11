/**
 * DoveIntroSequence — what a first-time visitor gets before anything else.
 *
 * Four beats, in order:
 *   1. He fills the screen in his own yellow. Nothing else is visible.
 *   2. He introduces himself. The mouth follows the words (face-talk).
 *   3. He says "here's what I can do" and the abilities card builds itself.
 *   4. He comes back and hands over: "let's set up your account."
 *
 * It runs once per browser. `INTRO_SEEN_KEY` is checked before it mounts, so a
 * returning visitor never sits through it again. There is also a skip control
 * from the first frame — an intro nobody can escape is a captive audience, not
 * a character introduction.
 *
 * The login page underneath is rendered the whole time; this is a fixed layer
 * on top of it, so when it lifts, the signup form is already there and laid
 * out. Nothing reflows at the handover.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import { DoveFace, type DoveMood } from './DoveFace';
import { MotionExplainerOneCard } from '@/components/swishy/motion-explainer-one-card';
import {
  ABILITIES_LEAD,
  CARD_COPY,
  CARD_DURATION_MS,
  CLOSING_LINE,
  INTRO_LINES,
} from './intro-copy';

/** Marks the intro as seen. Versioned so a rewritten intro can be shown again. */
export const INTRO_SEEN_KEY = 'dove.intro.v1';

export function hasSeenIntro(): boolean {
  try {
    return window.localStorage.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    // Private mode with storage blocked: show it rather than crash.
    return false;
  }
}

function markIntroSeen() {
  try {
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // Nothing to do — they will simply see it again next time.
  }
}

type Beat = 'yellow' | 'intro' | 'abilities' | 'closing' | 'done';

export interface DoveIntroSequenceProps {
  /** Called once the sequence is over, whether it finished or was skipped. */
  onDone: () => void;
}

export function DoveIntroSequence({ onDone }: DoveIntroSequenceProps) {
  const [beat, setBeat] = useState<Beat>('yellow');
  const [lineIndex, setLineIndex] = useState(0);
  const [vw, setVw] = useState(() => (typeof window === 'undefined' ? 1200 : window.innerWidth));
  const [vh, setVh] = useState(() => (typeof window === 'undefined' ? 800 : window.innerHeight));
  const timers = useRef<number[]>([]);

  const reduced = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }, []);

  useEffect(() => {
    const onResize = () => {
      setVw(window.innerWidth);
      setVh(window.innerHeight);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const finish = (skipped: boolean) => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    markIntroSeen();
    setBeat('done');
    // Let the fade-out run before unmounting from the parent's point of view.
    const t = window.setTimeout(onDone, skipped ? 220 : 520);
    timers.current.push(t);
  };

  useEffect(() => {
    const after = (ms: number, fn: () => void) => {
      timers.current.push(window.setTimeout(fn, ms));
    };

    if (reduced) {
      // No animation: show the whole thing at once, then hand over quickly.
      setBeat('closing');
      after(1600, () => finish(false));
      return () => {
        timers.current.forEach((t) => window.clearTimeout(t));
        timers.current = [];
      };
    }

    // 1 → 2: the yellow arrives, then he starts talking.
    after(850, () => setBeat('intro'));

    // 2: the three lines, back to back.
    let at = 850 + 420;
    for (let i = 0; i < INTRO_LINES.length; i++) {
      after(at, () => setLineIndex(i));
      at += INTRO_LINES[i].ms;
    }

    // 3: the abilities card.
    after(at + 300, () => {
      setBeat('abilities');
      setLineIndex(0);
    });

    // 4: he returns for the handover.
    after(at + 300 + CARD_DURATION_MS, () => {
      setBeat('closing');
      setLineIndex(0);
    });

    after(at + 300 + CARD_DURATION_MS + CLOSING_LINE.ms, () => finish(false));

    return () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      timers.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  if (beat === 'done') return null;

  const speakingLine =
    beat === 'intro'
      ? INTRO_LINES[lineIndex]?.text ?? null
      : beat === 'closing'
        ? CLOSING_LINE.text
        : null;

  // Fill the screen with him rather than floating a small face in the middle.
  const faceSize = Math.min(Math.round(vw * 0.34), Math.round(vh * 0.5), 360);

  const mood: DoveMood =
    beat === 'closing' ? 'encouraging' : beat === 'abilities' ? 'focused' : 'inquisitive';

  return (
    <div
      // Full-screen, and above everything the app renders behind it.
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center"
      style={{
        background: '#f7ff6e',
        opacity: 1,
        transition: 'opacity 480ms ease',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Dove introduces himself"
    >
      <button
        type="button"
        onClick={() => finish(true)}
        className="absolute right-5 top-5 rounded-full px-3 py-1.5 text-[12px] font-semibold text-[#0a0a0a]/60 transition hover:bg-black/10 hover:text-[#0a0a0a]"
      >
        Skip
      </button>

      {/* ---- beat 1 & 2: he fills the screen and says hello ---- */}
      {(beat === 'yellow' || beat === 'intro') && (
        <div className="flex flex-col items-center px-6 text-center">
          <div
            style={{
              transform: beat === 'yellow' ? 'scale(0.86)' : 'scale(1)',
              opacity: beat === 'yellow' ? 0.9 : 1,
              transition: 'transform 620ms cubic-bezier(.2,.9,.3,1), opacity 620ms ease',
            }}
          >
            {/* Big: this is the character, not an icon. */}
            <DoveFace mood="inquisitive" size={faceSize} speech={speakingLine} />
          </div>

          <div className="mt-7 min-h-[92px] max-w-[440px]">
            {beat === 'intro' && speakingLine ? (
              <p
                key={lineIndex}
                className="text-[19px] font-semibold leading-snug text-[#0a0a0a]"
                style={{ animation: 'dove-line-in 420ms ease both' }}
              >
                {speakingLine}
              </p>
            ) : null}
          </div>
        </div>
      )}

      {/* ---- beat 3: the abilities card ---- */}
      {beat === 'abilities' && (
        <div className="flex w-full max-w-[1500px] flex-col items-center px-4">
          <p className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-[#0a0a0a]/55">
            {ABILITIES_LEAD}
          </p>
          <div className="w-full" style={{ aspectRatio: '1920 / 1080' }}>
            <MotionExplainerOneCard
              fit="contain"
              loop={false}
              // Every string the scene draws, replaced. The scene file is not
              // touched — this is the only supported hook for its copy.
              params={{
                ...CARD_COPY,
                fontFamily: 'Inter',
                // Same yellow as him, with the card held in white so the copy is
                // the brightest thing on screen.
                groundColor: '#f7ff6e',
                cardColor: '#ffffff',
                inkColor: '#0a0a0a',
                mutedColor: '#3f4a2a',
                // The scene's "accent" is the underline and the quote rule; the
                // default orange fought the yellow, so it is ink.
                accentColor: '#0a0a0a',
                // The three step tiles are the only colour in the scene, and the
                // step *label* is drawn in `inkColor` on whichever tile it lands
                // on — so no tile may be ink-coloured, or its heading vanishes.
                // These three are all light enough for black text and still read
                // as three different things.
                noteColorA: '#f7ff6e',
                noteColorB: '#ffffff',
                noteColorC: '#e4ecb8',
                // Text size: 1 is the scene's designed fit. Above it the step
                // detail overflows its tile, so the size comes from the render
                // box instead of the params.
                scale: 1,
              }}
              style={{ width: '100%', height: '100%' }}
            />
          </div>
        </div>
      )}

      {/* ---- beat 4: the handover ---- */}
      {beat === 'closing' && (
        <div className="flex flex-col items-center px-6 text-center">
          <DoveFace mood={mood} size={Math.round(faceSize * 0.78)} speech={speakingLine} />
          <p className="mt-6 max-w-[420px] text-[21px] font-bold leading-snug text-[#0a0a0a]">
            {CLOSING_LINE.text}
          </p>
        </div>
      )}

      <style>{`
        @keyframes dove-line-in {
          from { opacity: 0; transform: translateY(7px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}

export default DoveIntroSequence;
