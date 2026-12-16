import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DoveFace } from '@/components/dove/DoveFace';
import { EXPRESSION_DETAILS, EXPRESSION_IDS, type DoveExpression } from '@/lib/doveExpressions';

/** Drawing review only. Does not change the signed-in user's app state. */
export default function ExpressionLab() {
  const requested = new URLSearchParams(window.location.search).get('expression');
  const initial = EXPRESSION_IDS.includes(requested as DoveExpression)
    ? (requested as DoveExpression)
    : 'neutral';
  const [selected, setSelected] = useState<DoveExpression>(initial);
  const [blink, setBlink] = useState(0);
  const [speech, setSpeech] = useState<{ text: string; startedAt: number } | null>(null);
  const speechTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [motion, setMotion] = useState(true);
  const details = EXPRESSION_DETAILS[selected];
  const duration = speech ? Math.max(2500, speech.text.length * 55) : 0;

  useEffect(() => () => clearTimeout(speechTimer.current), []);

  function choose(id: DoveExpression) {
    clearTimeout(speechTimer.current);
    setSpeech(null);
    setSelected(id);
    const url = new URL(window.location.href);
    url.searchParams.set('expression', id);
    window.history.replaceState(null, '', url);
  }

  function speak() {
    clearTimeout(speechTimer.current);
    setSpeech({ text: details.line, startedAt: performance.now() });
    speechTimer.current = setTimeout(
      () => setSpeech(null),
      Math.max(2500, details.line.length * 55) + 150,
    );
  }

  return (
    <main className="min-h-screen bg-cream px-4 py-8 text-ink sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted">
              Dove · character workshop
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight">
              One Dove. Sixteen expressions.
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              Actual animated app faces, not separate illustrations. Select a drawing to review its
              expression, blink, and speaking motion.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/speech"
              className="rounded-xl border border-line px-4 py-2 text-sm font-semibold"
            >
              Speech workshop ↗
            </Link>
            <Link
              to="/rig"
              className="rounded-xl border border-line px-4 py-2 text-sm font-semibold"
            >
              Technical rig ↗
            </Link>
          </div>
        </header>

        <section
          className="mt-7 grid gap-6 rounded-3xl border border-line bg-paper p-5 sm:p-6 md:grid-cols-2"
          aria-label="Selected expression"
        >
          <div
            className="mx-auto aspect-square w-full max-w-[350px] overflow-hidden rounded-3xl"
            data-testid="selected-face"
          >
            <DoveFace
              mood={selected}
              size={350}
              style={{ width: '100%', height: '100%' }}
              autoBlink={motion}
              blinkSignal={blink}
              speech={speech?.text ?? null}
              speechStartedAt={speech?.startedAt ?? null}
              speechDurationMs={duration}
            />
          </div>
          <div className="flex flex-col justify-center">
            <p className="text-xs font-bold uppercase tracking-widest text-muted">
              Expression {EXPRESSION_IDS.indexOf(selected) + 1} / 16
            </p>
            <h2 className="mt-2 text-2xl font-extrabold">{details.label}</h2>
            <code className="mt-2 text-xs text-muted">{selected}</code>
            <p className="mt-4 text-sm">{details.use}</p>
            <blockquote className="mt-5 border-l-4 border-sage pl-4 text-lg font-semibold">
              “{details.line}”
            </blockquote>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={speak}
                className="rounded-xl bg-ink px-4 py-2 text-sm font-bold text-dove"
              >
                {speech ? 'Restart speaking motion' : 'Preview speaking motion'}
              </button>
              <button
                type="button"
                onClick={() => setBlink((v) => v + 1)}
                className="rounded-xl border border-line px-4 py-2 text-sm font-bold"
              >
                Blink
              </button>
              <button
                type="button"
                onClick={() => setMotion((v) => !v)}
                aria-pressed={motion}
                className="rounded-xl border border-line px-4 py-2 text-sm font-bold"
              >
                Auto-blink: {motion ? 'on' : 'off'}
              </button>
            </div>
            <p className="mt-3 text-xs text-muted">
              Silent lip-sync preview. Reduced-motion preferences are respected.
            </p>
          </div>
        </section>

        <section className="mt-8" aria-label="Expression library">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold">The expression library</h2>
            <span className="text-xs text-muted">Draft drawings · API integration next</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="expression-grid">
            {EXPRESSION_IDS.map((id, index) => (
              <button
                key={id}
                type="button"
                onClick={() => choose(id)}
                aria-pressed={selected === id}
                aria-label={`Select ${EXPRESSION_DETAILS[id].label}`}
                className={`rounded-2xl border-2 bg-paper p-3 text-left transition ${selected === id ? 'border-sage' : 'border-line hover:border-sage-soft'}`}
              >
                <div className="aspect-square overflow-hidden rounded-xl" data-expression={id}>
                  <DoveFace
                    mood={id}
                    size={180}
                    style={{ width: '100%', height: '100%', borderRadius: 12 }}
                    autoBlink={false}
                  />
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-xs text-muted">{String(index + 1).padStart(2, '0')}</span>
                  <h3 className="text-sm font-bold">{EXPRESSION_DETAILS[id].label}</h3>
                </div>
                <p className="mt-1 text-xs text-muted">{EXPRESSION_DETAILS[id].use}</p>
              </button>
            ))}
          </div>
        </section>
        <footer className="mt-7 rounded-2xl border border-line bg-paper p-4 text-sm text-muted">
          Review the drawings first. Next: let the API request an approved expression ID, with
          validation and a neutral fallback. Blinking and speech remain separate controls. A missed
          habit should never automatically trigger a blaming expression.
        </footer>
      </div>
    </main>
  );
}
