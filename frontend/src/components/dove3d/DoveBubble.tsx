/**
 * DoveBubble — the floating Dove that lives over the whole authenticated app.
 *
 * This replaces the old `FloatingDoveWidget` from `DoveBubble3D`, which drew the
 * **chipmunk** rig (`DoveCharacter`) — the rejected character. So the app was
 * showing the raccoon on the signup screen and a chipmunk everywhere else.
 *
 * Behaviour the user asked for:
 *   - "floating around dancing and stuff"  → he bobs, drifts, and dances on a
 *     loop with a real 3D Dance clip, not a CSS shimmy
 *   - "part of the entire thing"           → mounted in the authenticated
 *     layout, so he is on today / habits / coach / chat / tokens / plans
 *   - never in the way                     → container is pointer-events:none;
 *     only the body takes taps; he can be hidden
 *
 * One WebGL context: this is a single mount in the layout, never re-mounted per
 * route. The canvas is sized by `size` and only rebuilt when that changes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Dove3D, type Dove3DHandle, type Dove3DMood } from './Dove3D';
import { readSituation, lineFor, READ_CLIP, type DoveFacts } from './doveContext';
import { DoveFallback } from './DoveFallback';

/* ------------------------------------------------------------------ lines */

const ROUTE_LINES: Record<string, { line: string; mood: Dove3DMood; clip: string }> = {
  '/': { line: 'Right. Let me show you what we are doing today.', mood: 'encouraging', clip: 'notice_you' },
  '/onboarding': { line: 'Four questions. I will be here, judging silently.', mood: 'inquisitive', clip: 'listen_tilt' },
  '/today': { line: 'This is the day. Yours to win or lose.', mood: 'focused', clip: 'look_up' },
  '/habits': { line: 'Habits. Tiny things, repeated. Annoyingly effective.', mood: 'focused', clip: 'think_hmm' },
  '/coach': { line: 'Ask me something. I have opinions.', mood: 'inquisitive', clip: 'smug' },
  '/chat': { line: 'Talk to me. I keep up.', mood: 'inquisitive', clip: 'notice_you' },
  '/tokens': { line: 'Tokens. You have been busy. Suspiciously busy.', mood: 'celebratory', clip: 'dance_1' },
  '/plans': { line: 'Plans. Pick one, or do not. I still work.', mood: 'inquisitive', clip: 'bored' },
  '/settings': { line: 'Change what you like. I remember all of it.', mood: 'idle', clip: 'side_eye' },
};

const IDLE_LINES = [
  { line: 'Still here. Still useful. Mostly.', mood: 'idle' as Dove3DMood },
  { line: 'You are doing the staring-at-the-screen thing again.', mood: 'inquisitive' as Dove3DMood },
  { line: 'I have been dancing for eleven minutes. Nobody noticed.', mood: 'celebratory' as Dove3DMood },
];

/**
 * Which dance he does depends on how the screen feels, not on a fixed rotation.
 * A round of applause and a waiting room should not look the same.
 */
const DANCE_FOR_MOOD: Record<Dove3DMood, string[]> = {
  celebratory: ['dance_3', 'hop_small', 'spin', 'jump'],
  encouraging: ['dance_1', 'sway_loop', 'hop_small'],
  focused: ['sway_loop', 'dance_2'],
  inquisitive: ['dance_2', 'listen_tilt', 'sway_loop'],
  empathetic: ['sway_loop', 'sway'],
  idle: ['sway_loop', 'sway', 'dance_1'],
};

export interface DoveBubbleHandle {
  say: (line: string, mood?: Dove3DMood, clip?: string) => void;
  dance: () => void;
}

/* -------------------------------------------------------------- component */

export function DoveBubble() {
  const { pathname } = useLocation();
  const host = useRef<Dove3DHandle | null>(null);
  const [line, setLine] = useState('');
  const [mood, setMood] = useState<Dove3DMood>('idle');
  const [speaking, setSpeaking] = useState(false);
  const [use3D, setUse3D] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [bob, setBob] = useState(false);

  const busyUntil = useRef(0);
  const lastSaid = useRef('');
  const said = useRef<Set<string>>(new Set());
  /**
   * Waiting room. He used to *drop* anything that arrived mid-sentence, which
   * is why a fast signup got reactions out of order and lost some entirely.
   * Now he finishes the line and says the waiting one, if it still matters.
   * priority 2 = a correction or a reaction to something you just did;
   * priority 1 = idle chatter, which is always the first to go.
   */
  const pending = useRef<{
    line: string;
    clip: string;
    mood: Dove3DMood;
    at: number;
    priority: number;
  } | null>(null);
  const sayRef = useRef<(t: string, m?: Dove3DMood, c?: string, p?: number) => void>(() => {});
  const danceIdx = useRef(0);
  const lastMood = useRef<Dove3DMood>('idle');
  const lastClip = useRef('');
  const [lastClipShown, setLastClip] = useState('');
  /** Real state handed in by the shell: today's checklist, streak, the clock. */
  const [facts, setFacts] = useState<DoveFacts>(() => ({ hour: new Date().getHours() }));

  const dance = useCallback(() => {
    const pool = DANCE_FOR_MOOD[lastMood.current] ?? DANCE_FOR_MOOD.idle;
    // Step past the clip we just used so he never dances the same move twice.
    let clip = pool[danceIdx.current % pool.length];
    if (clip === lastClip.current && pool.length > 1) {
      danceIdx.current += 1;
      clip = pool[danceIdx.current % pool.length];
    }
    danceIdx.current += 1;
    lastClip.current = clip;
    setLastClip(clip);
    host.current?.react(clip);
  }, []);

  const say = useCallback(
    (text: string, nextMood: Dove3DMood = 'inquisitive', clip = 'notice_you', priority = 1) => {
      if (text === lastSaid.current) return;

      // Mid-sentence: hold it. Only the best waiting line survives, and a stale
      // one (older than 8s) is no longer about what the user is doing.
      if (Date.now() < busyUntil.current) {
        const cur = pending.current;
        const stale = cur && Date.now() - cur.at > 8000;
        if (!cur || stale || priority >= cur.priority) {
          pending.current = { line: text, clip, mood: nextMood, at: Date.now(), priority };
        }
        return;
      }

      lastSaid.current = text;
      lastMood.current = nextMood;
      setLine(text);
      setMood(nextMood);
      setSpeaking(true);
      host.current?.react(clip);
      const ms = Math.max(900, Math.min(6500, text.length * 38));
      busyUntil.current = Date.now() + ms;
      window.setTimeout(() => {
        setSpeaking(false);
        busyUntil.current = 0; // his turn again
        const p = pending.current;
        pending.current = null;
        // Play it only if it is still about the moment we are actually in.
        if (p && Date.now() - p.at < 8000) {
          sayRef.current(p.line, p.mood, p.clip, p.priority);
        }
      }, ms);
    },
    [],
  );
  sayRef.current = say;

  /* ---- floats: a slow vertical bob, done in CSS so it costs nothing ---- */
  useEffect(() => {
    const id = window.setInterval(() => setBob((b) => !b), 3200);
    return () => window.clearInterval(id);
  }, []);

  /* ---- announce each route once ---- */
  useEffect(() => {
    if (hidden) return;
    const entry = ROUTE_LINES[pathname];
    if (!entry || said.current.has(pathname)) return;
    said.current.add(pathname);
    const t = window.setTimeout(() => say(entry.line, entry.mood, entry.clip), 1100);
    return () => window.clearTimeout(t);
  }, [pathname, say, hidden]);

  /* ---- his own agenda: he dances every ~13s; he speaks about once a minute.
     Dancing is the default state — speech is the exception, not the rhythm. ---- */
  useEffect(() => {
    if (hidden) return;
    let tick = 0;
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      // Skips are not counted, so a line never swallows a dance.
      if (Date.now() < busyUntil.current) return;
      tick += 1;
      if (tick % 5 === 0) {
        const l = IDLE_LINES[(tick / 5) % IDLE_LINES.length];
        say(l.line, l.mood, 'notice_you');
      } else {
        dance();
      }
    }, 13_000);
    return () => window.clearInterval(id);
  }, [say, dance, hidden]);

  /* ---- real state arrives from the shell; nothing is guessed from the route ---- */
  useEffect(() => {
    const onFacts = (e: Event) => {
      const detail = (e as CustomEvent<Partial<DoveFacts>>).detail;
      if (detail) setFacts((f) => ({ ...f, ...detail }));
    };
    window.addEventListener('dove:facts', onFacts as EventListener);
    return () => window.removeEventListener('dove:facts', onFacts as EventListener);
  }, []);

  /* ---- he reads the situation, not the URL ---- */
  const lastRead = useRef<string>('');
  useEffect(() => {
    if (hidden) return;
    // Only speak when the read actually changes. Re-reading identical facts on
    // every tick is what made him feel like a pop-up.
    const read = readSituation({ ...facts, hour: new Date().getHours() });
    const key = `${read.situation}`;
    if (key === lastRead.current) return;
    lastRead.current = key;
    if (read.situation === 'quiet') return;
    const line = lineFor(read, lastSaid.current);
    if (!line) return;
    // Give the page a beat to paint before he says anything about it.
    const t = window.setTimeout(() => {
      lastMood.current = read.mood;
      setMood(read.mood);
      sayRef.current(line, read.mood, READ_CLIP[read.situation], read.priority);
    }, 1400);
    return () => window.clearTimeout(t);
  }, [facts, hidden]);

  /* ---- celebrate when the user actually achieves something ---- */
  useEffect(() => {
    const onDone = () => {
      // Priority 2: this is a reaction to something the user just did, so it
      // outranks whatever chatter is in the queue behind it.
      say('That counts. Logged. Do that again tomorrow.', 'celebratory', 'hop_small', 2);
    };
    window.addEventListener('dove:checkin', onDone);
    return () => window.removeEventListener('dove:checkin', onDone);
  }, [say]);

  const size = useMemo(() => (pathname.startsWith('/onboarding') ? 128 : 116), [pathname]);

  if (hidden) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[60]"
      data-dove-companion=""
      data-dove-mood={mood}
      data-dove-clip={lastClipShown}
    >
      {/* bottom-28 clears the 64px tab bar plus a card row, so the bubble never
          sits on top of a habit's Log button. */}
      <div className="absolute right-3 bottom-28 flex flex-col items-end gap-1.5 md:bottom-6">
        {line ? (
          <p
            key={line}
            className="pointer-events-auto mb-0.5 max-w-[200px] rounded-2xl rounded-br-sm bg-white/95 px-3 py-1.5 text-[11.5px] font-medium leading-snug text-[#1F2421] shadow-lg ring-1 ring-[#E2DBCB] dark:bg-[#15161c]/95 dark:text-zinc-100 dark:ring-white/15"
            aria-live="polite"
          >
            {line}
          </p>
        ) : null}

        <div
          className="pointer-events-auto relative transition-transform duration-700 ease-in-out"
          style={{
            // bob on the way up, and a slow sideways drift so he is floating
            // around the corner instead of standing in it. Deliberately small:
            // he must never reach a field or a button.
            transform: `${bob ? 'translateY(-6px)' : 'translateY(2px)'} translateX(${bob ? -10 : 4}px)`,
          }}
        >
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

          <button
            type="button"
            onClick={() => setHidden(true)}
            title="Hide Dove"
            aria-label="Hide Dove"
            className="absolute -top-1.5 -left-1.5 grid h-5 w-5 place-items-center rounded-full bg-white/90 text-[11px] font-bold text-zinc-500 shadow ring-1 ring-zinc-200 transition hover:text-zinc-900 dark:bg-[#1b1d24] dark:text-zinc-400 dark:ring-white/15"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  );
}
