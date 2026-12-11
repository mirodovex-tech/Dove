/**
 * DoveIntro — Dove introduces himself the moment the app opens.
 *
 * Placement: above the signup form. He is the first thing on the screen, he
 * speaks first, and the signup form is what is left once you have met him.
 *
 * Behaviour, in order:
 *   1. Arrives through the portal (`portal_in`) — the model's real portal
 *      geometry, not an overlay effect.
 *   2. Says the greeting. The jaw follows the line while it is spoken.
 *   3. Settles into the idle loop, and reacts to what the user does: clicking
 *      the form gets a glance, going quiet for a while gets a nudge, and he
 *      keeps his own agenda in between (D7 — never purely reactive).
 *
 * If WebGL or the GLB is unavailable, it swaps to the SVG Dove and keeps
 * saying exactly the same lines, so the greeting never depends on 3D working.
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Dove3D, type Dove3DHandle, type Dove3DMood } from './Dove3D';
import { DoveFace, type DoveMood } from '../dove/DoveFace';

/* ------------------------------------------------------------- the lines */

/**
 * Dove's first words. Bratty but competent — the Dexter register, not a
 * mascot. Each entry is a beat: a line, and the clip that plays under it.
 */
const GREETING: { line: string; clip: string }[] = [
  { line: "Oh — you actually installed me. Bold.", clip: 'pop_in' },
  { line: "I'm Dove. I live on your screen now, so let's get along.", clip: 'notice_you' },
  { line: "Sign up and I'll start being useful. Or keep staring, that's also a choice.", clip: 'smirk' },
];

/** Idle nudges, only if the user has genuinely stopped. Silence is fine. */
const NUDGES: { line: string; clip: string }[] = [
  { line: "Still here. Not judging. Recording.", clip: 'side_eye' },
  { line: "The form won't fill itself in. Believe me, I tried.", clip: 'bored' },
  { line: "Take your time. I'll just be over here, existing.", clip: 'sip_long' },
];

const IDLE_NUDGE_MS = 26_000;

/**
 * The clip that plays under a line maps to the face it should wear. The 3D
 * model has its own per-clip expressions; this is the 2D equivalent, so the
 * two paths never show different personalities.
 */
const CLIP_MOOD: Record<string, DoveMood> = {
  pop_in: 'celebratory',
  notice_you: 'inquisitive',
  smirk: 'inquisitive',
  side_eye: 'inquisitive',
  bored: 'idle',
  sip_long: 'idle',
  talk_loop: 'encouraging',
};

function moodForClip(clip: string | undefined): DoveMood | undefined {
  return clip ? CLIP_MOOD[clip] : undefined;
}

/* ------------------------------------------------- screen context (overlay) */

/**
 * The floating overlay already knows what app is in front and what
 * notifications arrived (DoveContext.java → Dove.setContext / reactTo).
 * Inside the app, Dove was blind to all of it — the form was his whole world.
 *
 * This is the glue: when the native bridge is present, read the context and
 * let a genuinely new, non-private notification earn one remark. Silence stays
 * the default (rule 1); this fires only when there is something worth saying.
 */
interface DoveCtx {
  app?: string;
  notes?: { app?: string; title?: string; text?: string }[];
}

const PRIVATE_APPS = new Set([
  'com.android.mms', 'com.google.android.apps.messaging', 'com.whatsapp',
  'com.instagram.android', 'com.snapchat.android', 'com.android.settings',
  'com.android.systemui', 'com.miroidove.app',
]);

function readOverlayContext(): DoveCtx | null {
  const w = window as unknown as {
    Dove?: { state?: () => string };
    DoveNative?: { getContext?: () => string };
  };
  // The overlay page and the app page are different documents; in the app the
  // bridge may expose context directly, otherwise the overlay is not running
  // and there is nothing to read. Never invent context.
  try {
    if (w.DoveNative?.getContext) return JSON.parse(w.DoveNative.getContext()) as DoveCtx;
    if (w.Dove?.state) return JSON.parse(w.Dove.state()) as DoveCtx;
  } catch {
    /* bridge missing or returned junk — behave as if there is no context */
  }
  return null;
}

/**
 * What he says the second time you open the app. The full introduction is a
 * first-impression, not a ringtone — replaying three lines of banter on every
 * reload is the exact reason people mute assistants.
 */
const RETURNING: { line: string; clip: string } = {
  line: 'You again. The form is still where you left it.',
  clip: 'side_eye',
};

const MET_KEY = 'dove.met';

/* ------------------------------------------------------------- component */

/** Handle so the form around him can get a reaction without prop drilling. */
export interface DoveIntroHandle {
  /**
   * Say something in response to what the user just did. Never interrupts:
   * returns false when he is mid-sentence, so the caller can retry later
   * rather than losing the reaction.
   */
  nudge: (
    line: string,
    clip?: string,
    mood?: Dove3DMood,
    priority?: number,
  ) => boolean;
}

interface DoveIntroProps {
  onSpeakingChange?: (speaking: boolean) => void;
  compact?: boolean;
}

export const DoveIntro = forwardRef<DoveIntroHandle, DoveIntroProps>(
  function DoveIntro({ onSpeakingChange, compact = false }, ref) {
  const [mood, setMood] = useState<Dove3DMood>('inquisitive');
  const [line, setLine] = useState<string>('');
  const [speaking, setSpeaking] = useState(false);
  const [speakingKey, setSpeakingKey] = useState('intro-0');
  // The clip under the current line, so the 2D face can wear the matching look.
  const [activeClip, setActiveClip] = useState<string | undefined>('pop_in');
  // The Swishy face is the character now. The 3D model is no longer the
  // default; it stays available behind this flag for comparison only.
  const [use3D, setUse3D] = useState(false);
  const handleRef = useRef<Dove3DHandle | null>(null);

  const nudge = useRef(0);
  // Two separate timer pools. They used to share one, and because both
  // effects run on mount the agenda effect's cleanup wiped the introduction's
  // timer before it ever fired — Dove silently never said hello.
  const speakTimers = useRef<number[]>([]);
  const nudgeTimer = useRef<number | null>(null);
  // He must never talk over himself. Anything the form asks for while a line
  // is still landing gets dropped rather than queued — a backlog of stale
  // reactions is worse than silence.
  const busyUntil = useRef(0);
  // If something wants his attention while he is already talking, he finishes
  // the sentence and then answers — dropping it outright meant that anyone
  // who tabbed between fields quickly never got a reaction at all. Only the
  // most recent request is kept; a queue of stale remarks is worse than one.
  /** True while his opening line is still landing; nothing interrupts it. */
  const introducing = useRef(false);
  const pending = useRef<
    { line: string; clip: string; mood: Dove3DMood; at: number; priority: number }[]
  >([]);
  /** How many unspoken lines can stack up before the oldest is discarded. */
  const PENDING_MAX = 3;

  /** Add to the queue: dedupe by text, drop the stalest when it is full. */
  const enqueue = useCallback(
    (item: { line: string; clip: string; mood: Dove3DMood; priority: number }) => {
      const q = pending.current;
      if (q.some((p) => p.line === item.line)) return;
      q.push({ ...item, at: Date.now() });
      while (q.length > PENDING_MAX) q.shift();
    },
    [],
  );
  const sayRef = useRef<(text: string, clip: string, mood?: Dove3DMood) => void>(() => {});

  const clearNudge = useCallback(() => {
    if (nudgeTimer.current !== null) window.clearTimeout(nudgeTimer.current);
    nudgeTimer.current = null;
  }, []);

  /**
   * Play whatever is waiting, but never on top of the introduction. This was
   * the actual leak: the sentence-end timer called say() directly, so a queued
   * hint landed in the middle of "I'm Dove..." no matter what the nudge guard
   * said. Every path back to speaking goes through here now.
   */
  /** Same estimate say() uses, so the hand-off does not clip the last beat. */
  const msFor = (text: string) => Math.max(1800, Math.min(11_000, text.length * 46));

  const drain = useCallback(() => {
    if (introducing.current) return; // still meeting you; it keeps waiting
    const q = pending.current;
    if (!q.length) return;
    // Best line first (corrections beat chatter), oldest within a priority.
    q.sort((a, b) => b.priority - a.priority || a.at - b.at);
    const p = q.shift()!;
    // A line that waited too long is no longer about the current moment.
    // Corrections keep longer: "that isn't an email" is still true, and losing
    // it was the exact complaint that started this. Chatter expires quickly.
    const ttl = p.priority >= 2 ? 45_000 : 12_000;
    if (Date.now() - p.at > ttl) {
      drain();
      return;
    }
    sayRef.current(p.line, p.clip, p.mood);
  }, []);

  const say = useCallback(
    (text: string, clip: string, nextMood: Dove3DMood = 'idle') => {
      setLine(text);
      setMood(nextMood);
      setActiveClip(clip);
      setSpeaking(true);
      setSpeakingKey(`${text.slice(0, 12)}-${Date.now()}`);
      handleRef.current?.react(clip);
      onSpeakingChange?.(true);

      // Roughly how long the line takes at a natural rate, then release the
      // mouth so it does not sit open after the sentence ends.
      const ms = Math.max(1800, Math.min(11_000, text.length * 46));
      busyUntil.current = Date.now() + ms;
      const t = window.setTimeout(() => {
        setSpeaking(false);
        onSpeakingChange?.(false);
        busyUntil.current = 0;
        // His turn again — unless he is still introducing himself.
        drain();
      }, ms);
      speakTimers.current.push(t);
    },
    [onSpeakingChange, drain],
  );
  sayRef.current = say;

  /* ---- the introduction, once --------------------------------------- */
  useEffect(() => {
    // A tiny delay lets the GLB decode before the first line, so he is not
    // mid-sentence while still invisible.
    let met = false;
    try {
      met = window.localStorage.getItem(MET_KEY) === '1';
    } catch {
      // Private mode / storage disabled — treat it as a first visit so the
      // introduction still happens rather than the app opening in silence.
      met = false;
    }

    if (met) {
      const t = window.setTimeout(
        () => say(RETURNING.line, RETURNING.clip, 'inquisitive'),
        700,
      );
      speakTimers.current.push(t);
    } else {
      // The three beats land in sequence rather than all at once, so he reads
      // as introducing himself instead of reciting a paragraph.
      const schedule = (i: number, delay: number) => {
        // Intro beats are protected from start to finish: while he is meeting
        // you, a field hint queues instead of cutting him in half.
        //
        // Set ONCE, outside the recursion. Setting it per-beat meant beat 1's
        // synchronous reschedule (t===0 is false) cleared the flag the same tick
        // beat 0 set it, so only the first line was ever protected.
        const t = window.setTimeout(() => {
          const b = GREETING[i];
          if (!b) {
            introducing.current = false;
            return;
          }
          say(b.line, b.clip, 'inquisitive');
          if (GREETING[i + 1]) {
            schedule(i + 1, Math.max(2600, b.line.length * 72));
          } else {
            introducing.current = false;
            // Introduction is over. Anything that waited politely gets its turn.
            window.setTimeout(() => drain(), msFor(b.line));
          }
        }, delay);
        speakTimers.current.push(t);
      };
      introducing.current = true;
      schedule(0, 900);
      try {
        window.localStorage.setItem(MET_KEY, '1');
      } catch {
        /* nothing sensible to do if storage is unavailable */
      }
    }
    return () => {
      for (const t of speakTimers.current) window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- he keeps his own agenda: a nudge only after a real silence ---- */
  useEffect(() => {
    const onActivity = () => {
      // Only the nudge timer resets here. Touching the greet timers from this
      // effect is what silenced the introduction.
      clearNudge();
      nudgeTimer.current = window.setTimeout(() => {
        const n = NUDGES[nudge.current % NUDGES.length];
        nudge.current += 1;
        say(n.line, n.clip, 'idle');
      }, IDLE_NUDGE_MS);
    };
    onActivity();
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity);
    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      clearNudge();
    };
  }, [say, clearNudge]);

  /* ---- ambient awareness: one remark per genuinely new notification ---- */
  const seenNotes = useRef<Set<string>>(new Set());
  useEffect(() => {
    // Polling, not an event: the native bridge is a one-way JS interface, and
    // a 12 s poll costs nothing while keeping reaction time tolerable.
    const tick = () => {
      const ctx = readOverlayContext();
      if (!ctx) return;
      const app = (ctx.app || '').toLowerCase();
      if (PRIVATE_APPS.has(app)) return; // never remark on private context
      for (const n of ctx.notes || []) {
        const key = `${n.app || ''}|${n.title || ''}|${n.text || ''}`;
        if (!key.trim() || seenNotes.current.has(key)) continue;
        seenNotes.current.add(key);
        const who = n.app || 'something';
        say(
          `While you were signing up: ${who} had something to say. I read it. Briefly.`,
          'notice_you',
          'inquisitive',
        );
        return; // one at a time; the rest can wait
      }
    };
    const id = window.setInterval(tick, 12_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      nudge: (
        l: string,
        clip = 'notice_you',
        m: Dove3DMood = 'inquisitive',
        priority = 1,
      ) => {
        // The introduction owns the floor from its first beat to its last,
        // including the gaps between them. Checking this *only* while busy was
        // the bug: between beats he is momentarily free, so a field hint jumped
        // the queue and split the greeting in half.
        if (introducing.current) {
          enqueue({ line: l, clip, mood: m, priority });
          return true;
        }
        if (Date.now() < busyUntil.current) {
          // A "that isn't an email" must not be overwritten by the next
          // "welcome to the password field" — the correction is the useful
          // half of the exchange.
          enqueue({ line: l, clip, mood: m, priority });
          return true;
        }
        say(l, clip, m);
        return true;
      },
    }),
    [say, enqueue],
  );

  // Same character, drawn from the same trace as the 3D model. The old
  // fallback was a chipmunk from the discarded rig.
  // The 2D path is the new Swishy face, not a separate drawing: same character,
  // and it lip-syncs off the same line the 3D jaw uses. Mood comes from the
  // clip name so the face matches what he is saying.
  const fallback = useMemo(
    () => (
      <DoveFace
        size={compact ? 104 : 150}
        mood={moodForClip(activeClip)}
        speech={speaking ? line : null}
      />
    ),
    [compact, speaking, line, activeClip],
  );

  return (
    <div className="flex w-full max-w-[450px] flex-col items-center">
      <div className="relative flex items-end justify-center gap-3">
        <div className="shrink-0">
          {use3D ? (
            <Dove3D
              size={compact ? 'md' : 'lg'}
              mood={mood}
              speaking={speaking}
              speechText={line}
              speakingKey={speakingKey}
              label="Dove"
              onReady={(h) => {
                handleRef.current = h;
              }}
              onFail={() => setUse3D(false)}
            />
          ) : (
            fallback
          )}
        </div>
      </div>

      {/* His line. Reserved height so the form never jumps when he speaks. */}
      <div
        className="mt-1 flex min-h-[58px] w-full items-start justify-center px-2 text-center"
        aria-live="polite"
      >
        {line ? (
          <p className="rounded-2xl bg-white/90 px-3.5 py-2 text-[13px] font-medium leading-snug text-[#1F2421] shadow-sm ring-1 ring-[#E2DBCB] dark:bg-white/10 dark:text-zinc-100 dark:ring-white/15">
            {line}
          </p>
        ) : null}
      </div>
    </div>
  );
  },
);
