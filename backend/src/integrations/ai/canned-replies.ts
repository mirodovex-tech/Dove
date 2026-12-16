/**
 * Deterministic answers for the $0 lane.
 *
 * Same output shape as a model reply (ModelDoveReply), so nothing downstream
 * can tell the difference. This is the whole trick: a reply that never touches
 * an LLM still arrives as a normal Dove card with cards, mood and quick
 * replies.
 *
 * Every builder takes live data (habit counts, streaks) so the answers are
 * actually about this user — cheap AND specific beats cheap AND generic.
 */
import { DOVE_ORIGIN_INTRO } from './story-seed.js';
import type { ModelDoveReply } from './dove.js';
import type { FastIntent } from './fast-intent.js';
import type { AttitudeProfile } from './attitude.js';
import { attitudeLabel } from './attitude.js';

export type LocalContext = {
  firstName: string;
  totalHabits: number;
  completedToday: number;
  topStreak?: { name: string; streak: number } | null;
  consistency7d?: number | null;
  attitude?: AttitudeProfile;
};

function card(
  title: string,
  body: string,
  extra: Partial<ModelDoveReply['cards'][number]> = {},
): ModelDoveReply['cards'][number] {
  return {
    type: 'dove_message',
    title,
    body,
    items: null,
    video_query: null,
    action_label: null,
    ...extra,
  };
}

/** Social turns stay social; a hello is not an unsolicited progress audit. */
export function greetingReply(ctx: LocalContext): ModelDoveReply {
  return {
    bubble_mood: 'encouraging',
    delivery: {
      mode: 'conversational',
      expression: 'happy',
      laugh: 'none',
      phrase_expressions: [],
    },
    cards: [
      card(
        `Good to see you, ${ctx.firstName}`,
        'What is on your mind? A plan, a problem, or a gloriously unnecessary question—all welcome.',
      ),
    ],
    quick_replies: ['Just chatting', 'Help me focus', 'Explore an idea'],
  };
}
export function thanksReply(ctx: LocalContext): ModelDoveReply {
  return {
    bubble_mood: 'encouraging',
    delivery: {
      mode: 'conversational',
      expression: 'happy',
      laugh: 'none',
      phrase_expressions: [],
    },
    cards: [card('Anytime', `Anytime, ${ctx.firstName}.`)],
    quick_replies: [],
  };
}
export function goodbyeReply(ctx: LocalContext): ModelDoveReply {
  return {
    bubble_mood: 'encouraging',
    delivery: {
      mode: 'conversational',
      expression: 'neutral',
      laugh: 'none',
      phrase_expressions: [],
    },
    cards: [
      card(
        'Until next time',
        `See you, ${ctx.firstName}. Take care. We can pick this up whenever you are ready.`,
      ),
    ],
    quick_replies: [],
  };
}

export function listHabitsReply(
  habits: Array<{ name: string; completedToday: boolean; currentStreak?: number }>,
): ModelDoveReply {
  if (habits.length === 0) {
    return {
      bubble_mood: 'encouraging',
      cards: [card('No habits yet', 'Nothing on the list. Name one habit and I will add it.')],
      quick_replies: ['Build a morning routine', 'Learn a new skill'],
    };
  }

  const open = habits.filter((h) => !h.completedToday);
  const done = habits.filter((h) => h.completedToday);

  const body =
    open.length === 0
      ? `All ${habits.length} are done today. Clean sheet.`
      : `${done.length} of ${habits.length} done. ${open.length} still open.`;

  // The app renders habit lists as a task_checklist card (that is what the
  // frontend keys off), so this is not a generic dove_message.
  return {
    bubble_mood: open.length === 0 ? 'celebratory' : 'encouraging',
    cards: [
      // The spoken line. Without a dove_message the reply is silent — the
      // checklist renders but there is no sentence for TTS to read.
      card(open.length === 0 ? 'All clear' : 'Here is your list', body),
      card('Your habits', body, {
        type: 'task_checklist',
        items: habits.slice(0, 10).map((h) => `${h.completedToday ? '✓' : '○'} ${h.name}`),
      }),
    ],
    quick_replies: ['Mark all done', 'Check my progress'],
  };
}

export function countHabitsReply(
  habits: Array<{ name: string; completedToday: boolean }>,
): ModelDoveReply {
  const done = habits.filter((h) => h.completedToday).length;
  return {
    bubble_mood: done === habits.length && habits.length > 0 ? 'celebratory' : 'encouraging',
    cards: [
      card(
        `${habits.length} habit${habits.length === 1 ? '' : 's'}`,
        habits.length === 0 ? 'None yet.' : `${done} done today, ${habits.length - done} left.`,
      ),
    ],
    quick_replies: ['Show my habits', 'Mark all done'],
  };
}

export function consistencyReply(
  ctx: LocalContext,
  stats: { consistency7d?: number | null; topStreak?: { name: string; streak: number } | null },
): ModelDoveReply {
  const { firstName } = ctx;
  const pct = stats.consistency7d;
  const streak = stats.topStreak;

  if (pct == null && !streak) {
    return {
      bubble_mood: 'encouraging',
      cards: [
        card('Not enough data yet', 'Check a few habits off and I will start showing trends.'),
      ],
      quick_replies: ['Show my habits'],
    };
  }

  const bits: string[] = [];
  if (pct != null) bits.push(`${pct}% consistency over the last 7 days`);
  if (streak) bits.push(`longest live streak is ${streak.name} at ${streak.streak} days`);

  // The reply schema requires at least one dove_message card, so the insight
  // card rides alongside it rather than replacing it.
  return {
    bubble_mood: pct != null && pct >= 80 ? 'celebratory' : 'encouraging',
    cards: [
      card(`Here is where you are, ${firstName}`, `${bits.join('. ')}.`),
      {
        type: 'insight_stat',
        title: 'Last 7 days',
        body: 'The numbers behind that summary.',
        items: [
          ...(pct != null ? [`7-day consistency: ${pct}%`] : []),
          ...(streak ? [`Longest streak: ${streak.name} (${streak.streak}d)`] : []),
        ],
        video_query: null,
        action_label: null,
      },
    ],
    quick_replies: ['Show my habits', 'What should I fix?'],
  };
}

export function capabilitiesReply(): ModelDoveReply {
  return {
    bubble_mood: 'focused',
    cards: [
      card(
        'What I actually do',
        'Habits, streaks and check-ins. Calendar scheduling and free-slot finding. Workouts with form coaching. Business ideas run through a market test. Live lookups for weather, prices and news. Email drafting.',
        {
          items: [
            'Track and check off habits',
            'Find a free slot in your calendar',
            'Build a workout schedule',
            'Test a product idea',
            'Look up live information',
            'Draft an email',
          ],
        },
      ),
    ],
    quick_replies: ['Show my habits', 'Test a business idea', 'Build a workout'],
  };
}

export function whoMadeYouReply(): ModelDoveReply {
  return {
    bubble_mood: 'encouraging',
    cards: [card('My creator', DOVE_ORIGIN_INTRO)],
    quick_replies: ['What can you do?', 'Show my habits'],
  };
}

export function helpReply(): ModelDoveReply {
  return capabilitiesReply();
}

export function affirmReply(): ModelDoveReply {
  return {
    bubble_mood: 'focused',
    cards: [card('Good', 'What would you like to do next?')],
    quick_replies: ['Show my habits', 'Check my progress'],
  };
}

export function denyReply(): ModelDoveReply {
  return {
    bubble_mood: 'encouraging',
    cards: [card('No problem', 'Tell me what you would rather do.')],
    quick_replies: ['Show my habits', 'What can you do?'],
  };
}

/**
 * Single entry point: intent + live context -> a reply that looks and behaves
 * exactly like a model reply.
 */
export function buildCannedReply(
  intent: FastIntent,
  ctx: LocalContext,
  habits: Array<{ name: string; completedToday: boolean; currentStreak?: number }> = [],
  stats: {
    consistency7d?: number | null;
    topStreak?: { name: string; streak: number } | null;
  } = {},
): ModelDoveReply | null {
  switch (intent) {
    case 'greeting':
      return greetingReply(ctx);
    case 'thanks':
      return thanksReply(ctx);
    case 'goodbye':
      return goodbyeReply(ctx);
    case 'list_habits':
      return listHabitsReply(habits);
    case 'count_habits':
      return countHabitsReply(habits);
    case 'consistency':
      return consistencyReply(ctx, stats);
    case 'capabilities':
      return capabilitiesReply();
    case 'who_made_you':
      return whoMadeYouReply();
    case 'help':
      return helpReply();
    case 'affirm':
      return affirmReply();
    case 'deny':
      return denyReply();
    case 'unsupported':
      return null;
    default:
      return null;
  }
}

/**
 * Small debug surface — used by tests and the admin panel to explain why a
 * message did or did not hit the free lane.
 */
export function describeAttitude(ctx: LocalContext): string {
  return ctx.attitude ? attitudeLabel(ctx.attitude) : 'Balanced';
}
