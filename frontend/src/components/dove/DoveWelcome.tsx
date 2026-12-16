/**
 * The welcome sequence, before the form.
 *
 * Three acts, all full screen, run once per browser:
 *
 *   1. Dove introduces himself and says what he does, line by line, his face
 *      changing with each line.
 *   2. The explainer card runs: what the app actually gives you.
 *   3. Three cards show what he can do, then the form takes over.
 *
 * Every line he says is synced to the face: the mood is attached to the line,
 * and the mouth follows the words. Skip is always available.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { DoveFace, type DoveMood } from '@/components/dove/DoveFace';
import { MotionExplainerOneCard } from '@/components/swishy/motion-explainer-one-card';

const SEEN_KEY = 'dove.welcome.v2';

export function hasSeenWelcome(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markWelcomeSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* private mode: he will simply say hello again */
  }
}

type Line = { text: string; mood: DoveMood };

/** Act 1. Each line carries the expression it is said in. */
const INTRO_LINES: Line[] = [
  { text: 'Right. This screen is mine now.', mood: 'focused' },
  { text: 'Same yellow, same face, every time you open the app.', mood: 'idle' },
  {
    text: 'I take what you keep meaning to do and put it in front of you at the right hour.',
    mood: 'encouraging',
  },
  { text: 'No guilt. No streak-shaming. Just what is next.', mood: 'empathetic' },
  { text: 'Watch.', mood: 'celebratory' },
];

/** The explainer's copy, shared by the wide scene and the portrait fallback. */
const EXPLAINER_PARAMS = {
  problem: 'You do not need another app that watches you do nothing.',
  promise: 'I turn intentions into receipts.',
  step1Title: 'Start up',
  step1Body: 'Your day, in one list.',
  step2Title: 'Stay honest',
  step2Body: 'I notice the skipped days.',
  step3Title: 'Go deeper',
  step3Body: 'Coach, workouts, calendar.',
  quote: 'Everything you keep meaning to do. Handled.',
  quoteBy: 'DOVE',
  productName: 'Dove',
  url: 'small things, handled',
  groundColor: '#f7ff6e',
  noteColorA: '#f7ff6e',
  noteColorB: '#ffffff',
  noteColorC: '#e4ecb8',
} as const;

const EXPLAINER_STEPS = [
  { title: 'Start up', body: 'Your day, in one list.' },
  { title: 'Stay honest', body: 'I notice the skipped days.' },
  { title: 'Go deeper', body: 'Coach, workouts, calendar.' },
];

/** Act 3. What he can do, one card at a time. */
const ABILITY_CARDS = [
  {
    mood: 'focused' as DoveMood,
    title: 'Plans the day',
    body: 'You tell me what matters. I turn it into hours that actually fit around work, sleep and the rest of your life.',
  },
  {
    mood: 'inquisitive' as DoveMood,
    title: 'Notices when you drift',
    body: 'Not to scold you — to move the thing before it quietly disappears. You get a nudge, not a lecture.',
  },
  {
    mood: 'celebratory' as DoveMood,
    title: 'Keeps the receipt',
    body: 'Every day you do the thing is written down, so "I never make progress" stops being a true sentence.',
  },
];

type Stage = 'intro' | 'explainer' | 'cards' | 'done';

export function DoveWelcome({ onDone }: { onDone: () => void }) {
  const [stage, setStage] = useState<Stage>('intro');
  const [lineIndex, setLineIndex] = useState(0);
  const [cardIndex, setCardIndex] = useState(0);
  const [skippable, setSkippable] = useState(false);
  const timer = useRef<number | null>(null);

  const current = INTRO_LINES[lineIndex] ?? INTRO_LINES[0];
  const card = ABILITY_CARDS[cardIndex];

  // A short beat before Skip appears, so it is never the first thing you see.
  useEffect(() => {
    const t = window.setTimeout(() => setSkippable(true), 700);
    return () => window.clearTimeout(t);
  }, []);

  // Act 1: each line holds for as long as it takes to say, then advances.
  // The act ends after the last line rather than leaving a dead moment.
  useEffect(() => {
    if (stage !== 'intro') return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setStage('explainer');
      return undefined;
    }
    const holdMs = Math.max(1900, Math.min(3200, current.text.length * 40));
    timer.current = window.setTimeout(() => {
      if (lineIndex + 1 < INTRO_LINES.length) setLineIndex(lineIndex + 1);
      else setStage('explainer');
    }, holdMs);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [stage, lineIndex, current.text.length]);

  // Act 2: the explainer is 660 frames at 30 fps — 22 s. Nobody should sit
  // through that before a signup form, so it gets 9 s and then the cards.
  useEffect(() => {
    if (stage !== 'explainer') return undefined;
    const t = window.setTimeout(() => setStage('cards'), 7000);
    return () => window.clearTimeout(t);
  }, [stage]);

  // Act 3: each card gets a beat.
  useEffect(() => {
    if (stage !== 'cards') return undefined;
    const t = window.setTimeout(() => {
      if (cardIndex + 1 < ABILITY_CARDS.length) setCardIndex(cardIndex + 1);
      else setStage('done');
    }, 2600);
    return () => window.clearTimeout(t);
  }, [stage, cardIndex]);

  // Done: remember it, then hand over to the form.
  useEffect(() => {
    if (stage !== 'done') return;
    markWelcomeSeen();
    onDone();
  }, [stage, onDone]);

  const skip = useMemo(
    () => () => {
      markWelcomeSeen();
      onDone();
    },
    [onDone],
  );

  if (stage === 'done') return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-dove text-ink">
      {skippable && (
        <button
          type="button"
          onClick={skip}
          className="absolute right-4 top-4 z-10 rounded-full bg-ink/85 px-4 py-2 text-sm font-bold text-dove transition hover:bg-ink"
        >
          Skip
        </button>
      )}

      {stage === 'intro' && (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <DoveFace
            size={Math.min(300, typeof window !== 'undefined' ? window.innerWidth * 0.42 : 240)}
            mood={current.mood}
            speech={current.text}
            loadFonts={false}
          />
          <p
            key={lineIndex}
            className="mt-10 max-w-[22ch] text-balance text-[26px] font-extrabold leading-tight tracking-tight sm:max-w-[30ch] sm:text-[34px]"
            style={{ animation: 'dove-line-in 320ms cubic-bezier(0.2,0.9,0.3,1) both' }}
            aria-live="polite"
          >
            {current.text}
          </p>
          <div className="mt-8 flex items-center gap-1.5" aria-hidden>
            {INTRO_LINES.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i <= lineIndex ? 'w-5 bg-ink' : 'w-1.5 bg-ink/25'
                }`}
              />
            ))}
          </div>
        </div>
      )}

      {/* The explainer is authored 1920x1080, landscape. On a phone that
          letterboxes into an unreadable band, and the steps it teaches are the
          only part that matters, so portrait gets the same beats as type. */}
      {stage === 'explainer' && (
        <>
          <div className="hidden flex-1 items-center justify-center landscape:flex">
            <MotionExplainerOneCard
              fit="contain"
              loop={false}
              style={{ width: '100%', maxHeight: '78vh' }}
              params={EXPLAINER_PARAMS}
            />
          </div>

          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center portrait:flex landscape:hidden">
            <DoveFace
              size={Math.min(230, typeof window !== 'undefined' ? window.innerWidth * 0.34 : 200)}
              mood="focused"
              speech="I turn intentions into receipts."
              loadFonts={false}
            />
            <p className="mt-7 max-w-[20ch] text-balance text-[22px] font-extrabold leading-tight tracking-tight">
              I turn intentions into receipts.
            </p>
            <ul className="mt-7 w-full max-w-[300px] space-y-2.5 text-left">
              {EXPLAINER_STEPS.map((step, i) => (
                <li
                  key={step.title}
                  className="rounded-2xl bg-white/85 px-4 py-3"
                  style={{
                    animation: `dove-line-in 360ms ${i * 140}ms cubic-bezier(0.2,0.9,0.3,1) both`,
                  }}
                >
                  <p className="text-[15px] font-extrabold">{step.title}</p>
                  <p className="mt-0.5 text-[13px] font-medium text-ink/65">{step.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {stage === 'cards' && card && (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <DoveFace
            size={Math.min(260, typeof window !== 'undefined' ? window.innerWidth * 0.38 : 220)}
            mood={card.mood}
            speech={card.body}
            loadFonts={false}
          />
          <h2
            key={`t-${cardIndex}`}
            className="mt-9 text-[30px] font-extrabold tracking-tight sm:text-[38px]"
            style={{ animation: 'dove-line-in 320ms cubic-bezier(0.2,0.9,0.3,1) both' }}
          >
            {card.title}
          </h2>
          <p
            key={`b-${cardIndex}`}
            className="mt-3 max-w-[34ch] text-balance text-[16px] font-medium leading-relaxed text-ink/70 sm:text-[18px]"
            style={{ animation: 'dove-line-in 420ms 80ms cubic-bezier(0.2,0.9,0.3,1) both' }}
          >
            {card.body}
          </p>
          <div className="mt-8 flex items-center gap-1.5" aria-hidden>
            {ABILITY_CARDS.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i <= cardIndex ? 'w-5 bg-ink' : 'w-1.5 bg-ink/25'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={skip}
            className="mt-10 rounded-xl bg-ink px-6 py-3 text-sm font-bold text-dove transition hover:bg-black"
          >
            Continue to sign up
          </button>
        </div>
      )}
    </div>
  );
}

export default DoveWelcome;
