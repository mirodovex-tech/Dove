/**
 * doveContext — what Dove actually knows.
 *
 * The floating Dove used to react to the route and to a timer. That is why he
 * felt accurate about *nothing*: on `/today` he said "this is the day, yours to
 * win or lose" whether you had finished everything or touched nothing all week.
 *
 * This module turns real state into one of a handful of readable situations.
 * It is deliberately pure — no React, no timers, no fetching — so it can be
 * reasoned about and tested without a browser.
 *
 * The governing rule from the brief: **silence is valid.** Most of the time
 * the honest answer is "nothing worth saying", and that returns null.
 */
import type { Dove3DMood } from './Dove3D';

/** Everything Dove is allowed to know. Absent fields are simply unknown. */
export type DoveFacts = {
  /** Local hour, 0–23. */
  hour: number;
  /** Today's checklist, if the app has loaded it. */
  completed?: number;
  total?: number;
  /** Best current streak across habits. */
  streak?: number;
  /** Was anything completed today at all? */
  touchedToday?: boolean;
  /** Hours since the user last completed something. Undefined = never. */
  hoursSinceLastDone?: number;
  /** Consecutive days with at least one completion. */
  daysInARow?: number;
};

export type DoveSituation =
  | 'late_night'
  | 'fresh_start'
  | 'nothing_yet'
  | 'half_done'
  | 'all_done'
  | 'on_streak'
  | 'slipping'
  | 'returning'
  | 'quiet';

export type DoveRead = {
  situation: DoveSituation;
  mood: Dove3DMood;
  /** Why he thinks so — kept for the debug readout, never shown as a reason. */
  reason: string;
  /** How urgent it is. 2 = worth interrupting, 1 = only if he is free. */
  priority: number;
};

/**
 * One read of the facts. Ordered by what overrides what: how late it is beats
 * a streak, but "you finished everything" beats "you are on a streak", because
 * finishing is the rarer and better news.
 */
export function readSituation(f: DoveFacts): DoveRead {
  const { hour } = f;
  const total = f.total ?? 0;
  const completed = f.completed ?? 0;
  const remaining = Math.max(0, total - completed);

  // 1. Late night. Nothing else he could say matters at 1am.
  if (hour >= 23 || hour < 5) {
    return {
      situation: 'late_night',
      mood: 'empathetic',
      reason: `local hour is ${hour}`,
      priority: 1,
    };
  }

  // 2. Everything done. This is the one he is allowed to celebrate.
  if (total > 0 && remaining === 0) {
    return {
      situation: 'all_done',
      mood: 'celebratory',
      reason: `${completed}/${total} complete`,
      priority: 2,
    };
  }

  // 3. Genuinely long gap. Warmth, never a lecture.
  if (f.hoursSinceLastDone !== undefined && f.hoursSinceLastDone >= 72) {
    return {
      situation: 'returning',
      mood: 'empathetic',
      reason: `${Math.round(f.hoursSinceLastDone)}h since the last one`,
      priority: 1,
    };
  }

  // 4. A real streak, and it is still alive.
  if ((f.streak ?? 0) >= 3 && (f.touchedToday || completed > 0)) {
    return {
      situation: 'on_streak',
      mood: 'encouraging',
      reason: `streak of ${f.streak} and today is still green`,
      priority: 1,
    };
  }

  // 5. Started, not finished. He names the actual remainder.
  if (total > 0 && completed > 0 && remaining > 0) {
    return {
      situation: 'half_done',
      mood: 'focused',
      reason: `${completed} of ${total} done, ${remaining} left`,
      priority: 1,
    };
  }

  // 6. The day exists and nothing has moved on it.
  if (total > 0 && completed === 0) {
    // Late afternoon with nothing done is a different sentence from 9am.
    if (hour >= 17) {
      return {
        situation: 'slipping',
        mood: 'empathetic',
        reason: `${total} scheduled, none done, and it is ${hour}:00`,
        priority: 1,
      };
    }
    return {
      situation: 'nothing_yet',
      mood: 'inquisitive',
      reason: `${total} scheduled, none done yet`,
      priority: 1,
    };
  }

  // 7. New account, or a day with nothing planned.
  if (total === 0 && (f.daysInARow ?? 0) === 0) {
    return {
      situation: 'fresh_start',
      mood: 'encouraging',
      reason: 'nothing scheduled yet',
      priority: 1,
    };
  }

  // 8. Nothing worth saying. This is the common case and it is not a failure.
  return { situation: 'quiet', mood: 'idle', reason: 'nothing notable', priority: 0 };
}

/* --------------------------------------------------------------- the words */

/**
 * Lines per situation. `pick` rotates so he does not repeat himself on the same
 * screen, which is the thing that makes a companion feel like a ringtone.
 */
const LINES: Record<DoveSituation, string[]> = {
  late_night: [
    'It is late. Whatever this is can also be done tomorrow, and I will still be here.',
    'You are up. I noticed. Sleep is also a strategy.',
  ],
  all_done: [
    'All of it. Done. I would like that noted somewhere official.',
    'Everything on today is finished. I am going to be smug about this.',
  ],
  returning: [
    'There you are. No lecture. I kept your place.',
    'You were gone a while. I did not take it personally. Mostly.',
  ],
  on_streak: [
    'That is another day on the streak. I am keeping count, and I am pleased.',
    'Still going. Streaks like this are how people accidentally get good at things.',
  ],
  half_done: [
    'You started. That is the hard part and it is already behind you.',
    'Part of the way. The rest is just the same thing again.',
  ],
  slipping: [
    'Nothing yet today. No drama, just noticing it out loud.',
    'The day got away a bit. There is still time for one thing.',
  ],
  nothing_yet: [
    'Today is still untouched. Pick the smallest one and I will shut up.',
    'Nothing started yet. I am not worried. Slightly worried.',
  ],
  fresh_start: [
    'Nothing on the list yet. Add one thing and I will have something to nag you about.',
    'Clean slate. I like it. Let us put one small thing on it.',
  ],
  quiet: [],
};

/** A line for a situation, skipped if it is the one he just said. */
export function lineFor(read: DoveRead, lastSaid: string): string | null {
  const pool = LINES[read.situation];
  if (!pool.length) return null;
  const fresh = pool.filter((l) => l !== lastSaid);
  const use = fresh.length ? fresh : pool;
  return use[Math.floor(Math.random() * use.length)] ?? null;
}

/** Which reaction clip sells the read. Kept here so mood and motion agree. */
export const READ_CLIP: Record<DoveSituation, string> = {
  late_night: 'listen_nod',
  all_done: 'dance_3',
  returning: 'nod_hello',
  on_streak: 'hop_small',
  half_done: 'look_up',
  slipping: 'think_hmm',
  nothing_yet: 'listen_tilt',
  fresh_start: 'notice_you',
  quiet: 'sway_loop',
};
