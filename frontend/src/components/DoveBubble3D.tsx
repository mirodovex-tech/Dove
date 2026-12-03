import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Maximize2, Send, X } from 'lucide-react';
import { useData } from '../context/DataContext';
import { api, errorMessage } from '../lib/api';
import { useAiStatus } from '../lib/hooks';
import type { BubbleMood, ChatIntent, ChatTurn, DoveCard, SubscriptionTierId } from '../lib/types';
import { DoveCardList, MoodBadge } from './DoveCards';
import { Alert, Button, cx } from './ui';

type OrbSize = 'sm' | 'md' | 'lg';

const ORB_SIZES: Record<OrbSize, { box: string; icon: string; aura: string }> = {
  sm: { box: 'h-10 w-10', icon: 'h-5 w-5', aura: '-inset-1' },
  md: { box: 'h-14 w-14', icon: 'h-7 w-7', aura: '-inset-2' },
  lg: { box: 'h-20 w-20 sm:h-24 sm:w-24', icon: 'h-10 w-10 sm:h-11 sm:w-11', aura: '-inset-3' },
};

const MOOD_AURA: Record<BubbleMood, string> = {
  encouraging: 'bg-gradient-to-tr from-sky-400/50 via-indigo-400/40 to-cyan-300/50',
  focused: 'bg-gradient-to-tr from-indigo-500/50 via-violet-400/40 to-sky-400/45',
  celebratory: 'bg-gradient-to-tr from-emerald-400/55 via-teal-300/45 to-amber-300/40',
};

const MOOD_CLASS: Record<BubbleMood, string> = {
  encouraging: 'dove-orb-encouraging',
  focused: 'dove-orb-focused',
  celebratory: 'dove-orb-celebratory',
};

export function DoveOrb3D({
  size = 'md',
  mood = 'encouraging',
  floating = true,
  className,
}: {
  size?: OrbSize;
  mood?: BubbleMood;
  floating?: boolean;
  className?: string;
}) {
  const dims = ORB_SIZES[size];
  return (
    <span className={cx('dove-orb-stage relative inline-flex items-center justify-center', className)}>
      <span
        aria-hidden
        className={cx(
          'dove-orb-aura pointer-events-none absolute rounded-full blur-xl',
          dims.aura,
          MOOD_AURA[mood],
        )}
      />
      <span
        className={cx(
          'dove-orb-3d relative flex items-center justify-center overflow-hidden',
          dims.box,
          MOOD_CLASS[mood],
          floating && 'dove-orb-float',
        )}
      >
        <span className="dove-orb-specular" aria-hidden />
        <span className="dove-orb-rim" aria-hidden />
        {/* Sculpted white Dove wing / feather silhouette */}
        <svg
          viewBox="0 0 36 36"
          className={cx('relative z-10 drop-shadow-[0_2px_6px_rgba(15,23,42,0.45)]', dims.icon)}
          aria-hidden
        >
          <path
            d="M8.5 25.5c4.2-7 9.6-12.5 17.8-14.2-1.2 6.6-5.7 12.1-12.8 13.7l-5 .5z"
            fill="rgba(255,255,255,0.95)"
          />
          <path
            d="M12.5 23.2c3.1-3.8 6.8-6.8 11.4-8.3-1.4 3.5-4.3 6.5-8.4 7.7l-3 .6z"
            fill="rgba(186,230,253,0.75)"
          />
        </svg>
      </span>
    </span>
  );
}

export function openQuickDove(options?: { prompt?: string; intent?: ChatIntent }) {
  window.dispatchEvent(new CustomEvent('dove:open-popup', { detail: options ?? {} }));
}

export function DoveHeroBubble({
  firstName,
  dueCount,
  doneCount,
  tier,
}: {
  firstName: string;
  dueCount: number;
  doneCount: number;
  tier: SubscriptionTierId;
}) {
  const navigate = useNavigate();
  const [quickAsk, setQuickAsk] = useState('');

  const mood: BubbleMood =
    dueCount > 0 && doneCount === dueCount
      ? 'celebratory'
      : dueCount > 0 && doneCount === 0
        ? 'focused'
        : 'encouraging';

  const headline =
    dueCount === 0
      ? `Rest day rhythm, ${firstName}`
      : doneCount === dueCount
        ? `Every habit complete today, ${firstName}`
        : `${dueCount - doneCount} ${dueCount - doneCount === 1 ? 'habit' : 'habits'} left today, ${firstName}`;

  const subline =
    dueCount > 0 && doneCount === dueCount
      ? 'Ask Dove to celebrate your streak, learn a quick skill, or test a New Year business idea.'
      : 'Tap the 3D Dove bubble for a quick check-in, or ask Dove to log habits and guide your day.';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = quickAsk.trim();
    if (!text) {
      openQuickDove();
      return;
    }
    setQuickAsk('');
    navigate(`/chat?prompt=${encodeURIComponent(text)}`);
  };

  return (
    <section className="relative overflow-hidden rounded-3xl border border-sky-200/80 bg-gradient-to-br from-white via-sky-50/60 to-indigo-50/70 p-5 shadow-[0_10px_30px_-14px_rgba(30,41,59,0.2)] sm:p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-sky-200/40 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-16 -left-10 h-40 w-40 rounded-full bg-indigo-200/35 blur-3xl"
      />

      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={() => openQuickDove()}
          aria-label="Open quick Dove bubble chat"
          className="group flex shrink-0 items-center justify-center self-start rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2 sm:self-center"
        >
          <DoveOrb3D size="lg" mood={mood} />
        </button>

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" aria-hidden />
              Dove
            </span>
            <MoodBadge mood={mood} />
            <Link
              to="/plans"
              className="chip bg-white/90 text-stone-700 ring-1 ring-stone-200 transition hover:bg-white"
            >
              {tier === 'free' ? 'Free plan' : tier === 'plus' ? 'Plus plan' : 'Business plan'}
            </Link>
          </div>

          <div>
            <h2 className="text-lg font-semibold tracking-tight text-stone-900 sm:text-xl">
              {headline}
            </h2>
            <p className="mt-0.5 text-sm text-stone-600">{subline}</p>
          </div>

          <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              className="input flex-1 bg-white/95"
              value={quickAsk}
              onChange={(event) => setQuickAsk(event.target.value)}
              placeholder="Ask Dove: “Mark reading done” or “Plan my New Year goals”..."
              maxLength={400}
            />
            <Button type="submit" className="shrink-0">
              Ask Dove
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() =>
                openQuickDove({
                  prompt: 'Do a quick progress check-in on my habits.',
                  intent: 'check_in',
                })
              }
              className="rounded-full border border-sky-200 bg-white/90 px-3 py-1 text-xs font-medium text-stone-700 transition hover:border-stone-900 hover:text-stone-900"
            >
              Quick check-in
            </button>
            <Link
              to="/chat"
              className="rounded-full border border-stone-200 bg-white/90 px-3 py-1 text-xs font-medium text-stone-700 transition hover:border-stone-900 hover:text-stone-900"
            >
              Full Dove workspace
            </Link>
            <Link
              to="/customer-test"
              className="rounded-full border border-stone-200 bg-white/90 px-3 py-1 text-xs font-medium text-stone-700 transition hover:border-stone-900 hover:text-stone-900"
            >
              100-Customer Test
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

type PopupEntry =
  | { id: string; role: 'user'; text: string }
  | {
      id: string;
      role: 'assistant';
      mood: BubbleMood;
      cards: DoveCard[];
      quickReplies: string[];
      actions: { tool: string; summary: string }[];
    };

export function FloatingDoveWidget() {
  const location = useLocation();
  const { invalidate } = useData();
  const ai = useAiStatus();
  const aiReady = ai.data?.configured === true;

  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<PopupEntry[]>([]);
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const sendMessage = async (raw: string, intent: ChatIntent = 'chat') => {
    const text = raw.trim();
    if (!text || busy) return;
    setProblem(null);
    setEntries((current) => [...current, { id: `u-${Date.now()}`, role: 'user', text }]);
    setDraft('');
    setBusy(true);
    try {
      const result = await api.chat(text, history, intent);
      setHistory(result.history);
      setEntries((current) => [
        ...current,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mood: result.bubble_mood,
          cards: result.cards,
          quickReplies: result.quick_replies,
          actions: result.actions,
        },
      ]);
      if (result.actions.length > 0) invalidate();
    } catch (caught) {
      setProblem(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ prompt?: string; intent?: ChatIntent }>).detail;
      setOpen(true);
      if (detail?.prompt) {
        void sendMessage(detail.prompt, detail.intent ?? 'chat');
      }
    };
    window.addEventListener('dove:open-popup', handler);
    return () => window.removeEventListener('dove:open-popup', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, busy]);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [entries, busy, open]);

  // Hide on the dedicated full-screen Dove chat route so it never covers the composer.
  if (location.pathname === '/chat') return null;

  const lastEntry = entries[entries.length - 1];
  const currentMood: BubbleMood =
    lastEntry && lastEntry.role === 'assistant' ? lastEntry.mood : 'encouraging';

  return (
    <div className="fixed right-4 bottom-20 z-30 md:right-6 md:bottom-6">
      {open && (
        <div
          role="dialog"
          aria-label="Quick Dove assistant"
          className="mb-3 flex max-h-[min(72vh,560px)] w-[min(calc(100vw-2rem),400px)] flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-[0_24px_60px_-15px_rgba(15,23,42,0.35)]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-stone-200 bg-gradient-to-r from-sky-50/80 via-white to-indigo-50/70 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <DoveOrb3D size="sm" mood={currentMood} floating={false} />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-stone-900">Dove</span>
                  <MoodBadge mood={currentMood} />
                </div>
                <p className="text-[11px] text-stone-500">Quick companion bubble</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Link
                to="/chat"
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
                title="Open full Dove chat"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden />
                Full
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Dove bubble"
                className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto bg-stone-50/70 p-4">
            {!ai.loading && !aiReady && (
              <Alert tone="info" title="Assistant service offline">
                Configure an active provider key on the server to enable live Dove replies.
              </Alert>
            )}

            {entries.length === 0 ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-sky-200/80 bg-white p-3.5 text-sm text-stone-700 shadow-xs">
                  <p className="font-semibold text-stone-900">Hi! I’m Dove.</p>
                  <p className="mt-1 text-xs leading-relaxed text-stone-600">
                    Ask me to log a habit, build a quick New Year routine, or run a progress check-in
                    without leaving this screen.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    {
                      label: 'Check in on my habits',
                      intent: 'check_in' as ChatIntent,
                    },
                    {
                      label: 'Plan a simple morning routine',
                      intent: 'chat' as ChatIntent,
                    },
                    {
                      label: 'Teach me a 15-min daily skill',
                      intent: 'chat' as ChatIntent,
                    },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={!aiReady || busy}
                      onClick={() => void sendMessage(item.label, item.intent)}
                      className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-stone-900 hover:text-stone-900 disabled:opacity-50"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              entries.map((entry, idx) =>
                entry.role === 'user' ? (
                  <div key={entry.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl bg-stone-900 px-3.5 py-2 text-xs leading-relaxed text-white">
                      {entry.text}
                    </div>
                  </div>
                ) : (
                  <div key={entry.id} className="space-y-2.5">
                    {entry.actions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {entry.actions.map((action, actionIdx) => (
                          <span key={actionIdx} className="chip bg-emerald-50 text-emerald-700">
                            {action.summary}
                          </span>
                        ))}
                      </div>
                    )}
                    <DoveCardList
                      reply={{
                        bubble_mood: entry.mood,
                        cards: entry.cards,
                        quick_replies: entry.quickReplies,
                      }}
                      showQuickReplies={idx === entries.length - 1}
                      disabledQuickReplies={busy || !aiReady}
                      onQuickReply={(reply) => void sendMessage(reply)}
                    />
                  </div>
                ),
              )
            )}

            {busy && (
              <div className="flex items-center gap-2 text-xs text-stone-500">
                <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" />
                Dove is thinking…
              </div>
            )}

            {problem && <Alert tone="error">{problem}</Alert>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(draft);
            }}
            className="flex items-center gap-2 border-t border-stone-200 bg-white p-3"
          >
            <input
              type="text"
              className="input flex-1 py-2 text-xs"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={aiReady ? 'Message Dove…' : 'AI not configured'}
              disabled={!aiReady || busy}
              maxLength={800}
            />
            <Button
              type="submit"
              size="sm"
              loading={busy}
              disabled={!aiReady || !draft.trim()}
              aria-label="Send message to Dove"
            >
              <Send className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </form>

          <div className="flex items-center justify-between border-t border-stone-100 bg-stone-50 px-4 py-2 text-[11px] text-stone-500">
            <Link
              to="/plans"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1 font-medium text-stone-700 hover:text-stone-900"
            >
              View plans
              <ArrowUpRight className="h-3 w-3" aria-hidden />
            </Link>
            <Link
              to="/customer-test"
              onClick={() => setOpen(false)}
              className="font-medium text-stone-700 hover:text-stone-900"
            >
              100-Customer Test
            </Link>
          </div>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={open ? 'Close Dove quick bubble' : 'Open Dove quick bubble'}
          aria-expanded={open}
          className="group relative rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 focus-visible:ring-offset-2"
        >
          <DoveOrb3D size="md" mood={currentMood} floating={!open} />
          <span className="sr-only">Dove assistant</span>
        </button>
      </div>
    </div>
  );
}
