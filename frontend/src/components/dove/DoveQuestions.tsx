/**
 * The five questions Dove asks right after someone signs in.
 *
 * Full screen, one question at a time. When the answer lands he replies - and
 * if the answer is the hard one, he replies differently, because "I am not
 * sure yet" and "tell me straight" should not get the same response.
 *
 * What they pick is stored on the account as use cases, so this is not
 * decoration: it is how Dove learns who he is working with.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DoveFace } from '@/components/dove/DoveFace';
import { api } from '@/lib/api';
import { DOVE_CLOSING, DOVE_OPENING, DOVE_QUESTIONS } from '@/lib/doveQuestions';

const DONE_KEY = 'dove.questions.v1';

export function hasAnsweredQuestions(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) === '1';
  } catch {
    return false;
  }
}

const emptyAnswers = () => DOVE_QUESTIONS.map(() => null as number | null);

export function DoveQuestions({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(-1); // -1 is his opening line
  const [answers, setAnswers] = useState<(number | null)[]>(emptyAnswers);
  const [chosen, setChosen] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);

  const question = step >= 0 ? DOVE_QUESTIONS[step] : null;

  const finish = useCallback(
    async (finalAnswers: (number | null)[]) => {
      const tags = DOVE_QUESTIONS.map((q, i) => {
        const pick = finalAnswers[i];
        return pick === null ? null : q.options[pick].tag;
      }).filter((tag) => tag !== null);

      // Unique, capped at the ten the backend accepts.
      const useCases = Array.from(new Set(tags)).slice(0, 10);

      try {
        await api('/auth/me', { method: 'PATCH', body: { useCases } });
      } catch {
        // A failed save must not trap someone in the sequence. The answers are
        // nice to have; getting into the app is not optional.
      }

      try {
        localStorage.setItem(DONE_KEY, '1');
      } catch {
        /* private mode */
      }
      onDone();
    },
    [onDone],
  );

  // His opening line, then the first question.
  useEffect(() => {
    if (step !== -1) return undefined;
    const t = window.setTimeout(() => setStep(0), 3200);
    return () => window.clearTimeout(t);
  }, [step]);

  // After he replies, move on.
  useEffect(() => {
    if (chosen === null) return undefined;
    const t = window.setTimeout(() => {
      const next = step + 1;
      if (next < DOVE_QUESTIONS.length) {
        setStep(next);
        setChosen(null);
      } else {
        setClosing(true);
      }
    }, 2400);
    return () => window.clearTimeout(t);
  }, [chosen, step]);

  useEffect(() => {
    if (!closing) return undefined;
    const t = window.setTimeout(() => void finish(answers), 3200);
    return () => window.clearTimeout(t);
  }, [closing, answers, finish]);

  const choose = (index: number) => {
    if (chosen !== null) return;
    const next = answers.slice();
    if (step >= 0) next[step] = index;
    setAnswers(next);
    setChosen(index);
  };

  // What he is saying and how he looks, in one place.
  const speaking = useMemo(() => {
    if (closing) return { text: DOVE_CLOSING, mood: 'celebratory' as const };
    if (step === -1) return { text: DOVE_OPENING, mood: 'inquisitive' as const };
    if (!question) return { text: DOVE_OPENING, mood: 'inquisitive' as const };
    if (chosen === null) return { text: question.text, mood: question.mood };

    const hard = question.hardOption === chosen;
    return {
      text: hard && question.hardReply ? question.hardReply : question.reply,
      mood: hard ? ('empathetic' as const) : question.mood,
    };
  }, [closing, step, question, chosen]);

  const replied = chosen !== null;
  const progress = closing ? DOVE_QUESTIONS.length : Math.max(0, step);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-dove text-ink">
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-10">
        <DoveFace
          size={Math.min(250, typeof window !== 'undefined' ? window.innerWidth * 0.36 : 210)}
          mood={speaking.mood}
          speech={speaking.text}
          loadFonts={false}
        />

        <p
          key={speaking.text}
          className="mt-8 max-w-[30ch] text-balance text-center text-[20px] font-extrabold leading-snug tracking-tight sm:max-w-[38ch] sm:text-[26px]"
          style={{ animation: 'dove-line-in 300ms cubic-bezier(0.2,0.9,0.3,1) both' }}
          aria-live="polite"
        >
          {speaking.text}
        </p>

        {/* The answers live under the line he is asking. Once he has replied,
            the choices fade out: the question is no longer open. */}
        {question && !closing && (
          <div
            className={`mt-7 w-full max-w-[420px] space-y-2 transition-opacity duration-300 ${
              replied ? 'pointer-events-none opacity-30' : 'opacity-100'
            }`}
          >
            {question.options.map((option, index) => (
              <button
                key={option.label}
                type="button"
                onClick={() => choose(index)}
                disabled={replied}
                className={`w-full rounded-xl border-2 px-4 py-3 text-left text-[15px] font-bold transition ${
                  chosen === index
                    ? 'border-ink bg-ink text-dove'
                    : 'border-ink/15 bg-white/70 text-ink hover:border-ink/40 hover:bg-white'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}

        <div className="mt-8 flex items-center gap-1.5" aria-hidden>
          {DOVE_QUESTIONS.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i <= progress ? 'w-5 bg-ink' : 'w-1.5 bg-ink/25'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => void finish(answers)}
          className="mt-6 text-[13px] font-semibold text-ink/50 underline-offset-2 hover:text-ink/80 hover:underline"
        >
          {closing ? '' : 'Skip these'}
        </button>
      </div>
    </div>
  );
}

export default DoveQuestions;
