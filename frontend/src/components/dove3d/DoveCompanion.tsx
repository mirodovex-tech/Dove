/**
 * DoveCompanion — Dove, everywhere in the app, not just the signup card.
 *
 * Before this, `DoveIntro` was mounted once, on the auth page, as a block in
 * the layout. The user asked for him to be "part of the entire thing": floating,
 * dancing, present through onboarding and the workspace.
 *
 * Design constraints that come from the existing rules in this repo:
 *
 *  - **No wall of WebGL contexts.** `Dove3D` shares one module-level renderer
 *    and costs a canvas per mount. So the companion is ONE mount, fixed to the
 *    viewport, that changes size by route rather than re-mounting.
 *  - **Offers, never hijacks.** He floats clear of the content column, never
 *    covers a field, and everything he says is dismissible.
 *  - **Silence is valid.** He idles and dances on his own; he does not narrate
 *    every route change.
 *  - **Never blocks the form.** `pointer-events: none` on the container; only
 *    the character itself takes taps.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Dove3D, type Dove3DHandle, type Dove3DMood } from './Dove3D';
import { DoveFallback } from './DoveFallback';

/** Lines he actually says, per route family. Short, in character, no nagging. */
const ROUTE_LINES: Record<string, { line: string; mood: Dove3DMood; clip: string }> = {
  '/onboarding': {
    line: "Four questions. I'll be over here, judging your answers silently.",
    mood: 'inquisitive',
    clip: 'listen_tilt',
  },
  '/': {
    line: 'Right. Let me show you what we are actually doing today.',
    mood: 'encouraging',
    clip: 'notice_you',
  },
  '/today': { line: 'This is the day. Yours to win or lose.', mood: 'focused', clip: 'look_up' },
  '/habits': { line: 'Habits. Tiny things, repeated. Annoyingly effective.', mood: 'focused', clip: 'think_hmm' },
  '/coach': { line: 'Ask me something. I have opinions.', mood: 'inquisitive', clip: 'smug' },
  '/chat': { line: "Talk to me. I'll keep up.", mood: 'inquisitive', clip: 'notice_you' },
  '/tokens': { line: 'Tokens. You have been busy. Suspiciously busy.', mood: 'celebratory', clip: 'dance_1' },
  '/plans': { line: 'Plans. Pick one, or do not. I still work.', mood: 'inquisitive', clip: 'bored' },
  '/settings': { line: 'Change what you like. I remember all of it.', mood: 'idle', clip: 'side_eye' },
};

/** Ambient one-liners when he has been quiet and you have not. Keep it rare. */
const IDLE_LINES = [
  { line: 'Still here. Still useful. Mostly.', mood: 'idle' as Dove3DMood },
  { line: 'You are doing the thing where you stare at the screen.', mood: 'inquisitive' as Dove3DMood },
  { line: "I have been dancing for eleven minutes. Nobody noticed.", mood: 'celebratory' as Dove3DMood },
];

/** Routes where he stays out of the way entirely. */
const HIDDEN_ON = ['/login', '/terms', '/privacy', '/dmca'];

const SIZE_BY_ROUTE: [RegExp, number][] = [
  [/^\/onboarding/, 132],
  [/^\/(today|habits|coach)/, 124],
  [/^\/$/, 138],
];

export interface DoveCompanionHandle {
  say: (line: string, mood?: Dove3DMood, clip?: string) => void;
}

export function DoveCompanion({
  handleRef,
}: {
  handleRef?: React.MutableRefObject<DoveCompanionHandle | null>;
}) {
  const { pathname } = useLocation();
  const host = useRef<Dove3DHandle | null>(null);
  const [line, setLine] = useState('');
  const [mood, setMood] = useState<Dove3DMood>('idle');
  const [speaking, setSpeaking] = useState(false);
  const [use3D, setUse3D] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const busyUntil = useRef(0);
  const lastSaid = useRef<string>('');
  const saidRoutes = useRef<Set<string>>(new Set());

  const hidden = dismissed || HIDDEN_ON.some((p) => pathname.startsWith(p));
  const size = useMemo(() => {
    for (const [re, px] of SIZE_BY_ROUTE) if (re.test(pathname)) return px;
    return 112;
  }, [pathname]);

  const say = useMemo(() => {
    return (text: string, nextMood: Dove3DMood = 'inquisitive', clip = 'notice_you') => {
      // Never talk over himself, and never say the same line twice in a row.
      if (Date.now() < busyUntil.current) return;
      if (text === lastSaid.current) return;
      lastSaid.current = text;
      setLine(text);
      setMood(nextMood);
      setSpeaking(true);
      host.current?.react(clip);
      const ms = Math.max(1600, Math.min(9000, text.length * 52));
      busyUntil.current = Date.now() + ms;
      window.setTimeout(() => setSpeaking(false), ms);
    };
  }, []);

  // Expose an imperative API so pages can make him react to what the user did.
  useEffect(() => {
    if (!handleRef) return;
    handleRef.current = { say: (l, m, c) => say(l, m ?? 'inquisitive', c ?? 'notice_you') };
    return () => {
      handleRef.current = null;
    };
  }, [say, handleRef]);

  /* ---- announce the route, once each ---- */
  useEffect(() => {
    if (hidden) return;
    const entry = ROUTE_LINES[pathname] ?? (pathname.startsWith('/') && pathname !== '/' ? null : ROUTE_LINES[pathname]);
    if (!entry) return;
    if (saidRoutes.current.has(pathname)) return;
    saidRoutes.current.add(pathname);
    const t = window.setTimeout(() => say(entry.line, entry.mood, entry.clip), 900);
    return () => window.clearTimeout(t);
  }, [pathname, say, hidden]);

  /* ---- his own agenda: a rare line, and a dance if you leave him alone ---- */
  useEffect(() => {
    if (hidden) return;
    let nudge = 0;
    const id = window.setInterval(() => {
      if (Date.now() < busyUntil.current) return;
      if (document.visibilityState !== 'visible') return;
      nudge += 1;
      // Every ~70s of being ignored he does one thing. Not more.
      if (nudge % 3 === 0) {
        const l = IDLE_LINES[nudge / 3 % IDLE_LINES.length];
        say(l.line, l.mood, 'notice_you');
      } else {
        // Between lines he just... dances. Presence without demands.
        host.current?.react(nudge % 3 === 1 ? 'dance_1' : 'hop_small');
      }
    }, 23_000);
    return () => window.clearInterval(id);
  }, [say, hidden]);

  if (hidden) return null;

  return (
    <div
      // Fixed to the viewport and OUT of the content flow. pointer-events:none
      // means he can never eat a click meant for the form.
      className="pointer-events-none fixed inset-0 z-[60]"
      aria-hidden={false}
    >
      <div className="absolute bottom-4 right-3 flex flex-col items-end gap-1.5">
        {/* His line, above him, never wider than the screen. */}
        {line ? (
          <p
            key={line}
            className="pointer-events-auto mb-1 max-w-[210px] rounded-2xl rounded-br-sm bg-white/95 px-3 py-2 text-[12px] font-medium leading-snug text-[#1F2421] shadow-lg ring-1 ring-[#E2DBCB] dark:bg-[#15161c]/95 dark:text-zinc-100 dark:ring-white/15"
            aria-live="polite"
          >
            {line}
          </p>
        ) : null}

        <div className="pointer-events-auto relative">
          {use3D ? (
            <Dove3D
              size="md"
              mood={mood}
              speaking={speaking}
              speechText={line}
              speakingKey={line}
              label="Dove"
              onReady={(h) => {
                host.current = h;
              }}
              onFail={() => setUse3D(false)}
            />
          ) : (
            <DoveFallback size={size} speaking={speaking} speechText={line} />
          )}

          {/* Dismiss — he is company, not a fixture. */}
          <button
            type="button"
            onClick={() => setDismissed(true)}
            title="Hide Dove for now"
            aria-label="Hide Dove"
            className="absolute -left-2 -top-2 grid h-5 w-5 place-items-center rounded-full bg-white/90 text-[11px] font-bold text-zinc-500 shadow ring-1 ring-zinc-200 transition hover:text-zinc-900 dark:bg-[#1b1d24] dark:text-zinc-400 dark:ring-white/15"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  );
}
