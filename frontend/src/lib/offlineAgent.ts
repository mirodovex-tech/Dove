import type {
  ChatIntent,
  ChatResponse,
  ChatTurn,
  HabitProposal,
  HabitWithStats,
  PrimaryModeId,
  TodayResponse,
} from './types';

export type OfflineIntent =
  | {
      kind: 'navigate';
      to: string;
      label: string;
      latencyMs: number;
    }
  | {
      kind: 'voice_control';
      action: 'female' | 'male' | 'instant' | 'neural' | 'stop';
      message: string;
      latencyMs: number;
    };

/**
 * Zero-latency on-device command classifier (<5ms).
 * Resolves navigation and voice mode switches locally before any cloud call.
 */
export function routeOfflineIntent(raw: string): OfflineIntent | null {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const text = raw.trim();
  if (!text) return null;
  const lower = text.toLowerCase();

  const elapsed = () => {
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return Math.max(1, Math.round((end - start) * 10) / 10);
  };

  if (/^(stop|quiet|mute|shut up|pause voice)\b/.test(lower)) {
    return {
      kind: 'voice_control',
      action: 'stop',
      message: 'Stopped voice playback locally.',
      latencyMs: elapsed(),
    };
  }
  if (/\b(male voice|andrew voice|switch to male|use andrew)\b/.test(lower)) {
    return {
      kind: 'voice_control',
      action: 'male',
      message: 'Switched Dove voice to Male (Andrew).',
      latencyMs: elapsed(),
    };
  }
  if (/\b(female voice|ava voice|switch to female|use ava)\b/.test(lower)) {
    return {
      kind: 'voice_control',
      action: 'female',
      message: 'Switched Dove voice to Female (Ava).',
      latencyMs: elapsed(),
    };
  }
  if (/\b(offline voice|instant voice|instant mode|zero latency voice)\b/.test(lower)) {
    return {
      kind: 'voice_control',
      action: 'instant',
      message: 'Switched to 0ms Instant offline voice mode.',
      latencyMs: elapsed(),
    };
  }
  if (/\b(neural voice|neural mode|studio voice)\b/.test(lower)) {
    return {
      kind: 'voice_control',
      action: 'neural',
      message: 'Switched to Neural expressive voice mode.',
      latencyMs: elapsed(),
    };
  }

  if (/^(open|go to|show)\s+(the\s+)?(today|home|dashboard)\b/.test(lower)) {
    return { kind: 'navigate', to: '/', label: 'Opened Today.', latencyMs: elapsed() };
  }
  if (/^(open|go to|show)\s+(the\s+)?habits\b/.test(lower)) {
    return { kind: 'navigate', to: '/habits', label: 'Opened Habits.', latencyMs: elapsed() };
  }
  if (/^(open|go to|show)\s+(the\s+)?settings\b/.test(lower)) {
    return { kind: 'navigate', to: '/settings', label: 'Opened Settings.', latencyMs: elapsed() };
  }
  if (/^(open|go to|show)\s+(the\s+)?plans\b/.test(lower)) {
    return { kind: 'navigate', to: '/plans', label: 'Opened Plans.', latencyMs: elapsed() };
  }

  return null;
}

export type LocalCoachContext = {
  userName?: string;
  primaryMode?: PrimaryModeId;
  history: ChatTurn[];
  intent?: ChatIntent;
  today?: TodayResponse | null;
  habits?: HabitWithStats[];
  actionsExecuted?: Array<{ tool: string; summary: string }>;
};

export function generateLocalDoveReply(
  message: string,
  ctx: LocalCoachContext,
): ChatResponse {
  const trimmed = message.trim();
  const lower = trimmed.toLowerCase();
  const firstName = (ctx.userName || 'there').trim().split(/\s+/)[0] || 'there';
  const habits = ctx.habits ?? [];
  const todayHabits = ctx.today?.habits ?? [];
  const totalToday = ctx.today?.summary.total ?? habits.length;
  const completedToday =
    ctx.today?.summary.completed ?? habits.filter((h) => h.stats?.completedToday).length;
  const remainingToday = Math.max(0, totalToday - completedToday);
  const rate = totalToday > 0 ? Math.round((completedToday / totalToday) * 100) : 0;
  const actions = ctx.actionsExecuted ?? [];

  const avg30 =
    habits.length > 0
      ? Math.round(
          (habits.reduce((sum, h) => sum + (h.stats?.range.rate ?? 0), 0) / habits.length) * 100,
        )
      : 0;
  const topHabit = [...habits].sort(
    (a, b) => (b.stats?.currentStreak ?? 0) - (a.stats?.currentStreak ?? 0),
  )[0];

  const wrap = (
    title: string,
    body: string,
    options?: {
      mood?: ChatResponse['bubble_mood'];
      items?: string[] | null;
      quickReplies?: string[];
      extraCards?: ChatResponse['cards'];
    },
  ): ChatResponse => ({
    bubble_mood: options?.mood ?? 'encouraging',
    cards: [
      {
        type: 'dove_message',
        title,
        body,
        items: options?.items ?? null,
        video_query: null,
        action_label: null,
      },
      ...(options?.extraCards ?? []),
    ],
    quick_replies: options?.quickReplies ?? [
      'Consistency score',
      'Plan my day',
      'Tired-day mode',
    ],
    actions,
    history: [
      ...ctx.history,
      { role: 'user', content: message },
      { role: 'assistant', content: body },
    ],
    routing: {
      thinkingMode: 'fast',
      complexity: 'low',
      model: 'dove-on-device',
      lane: 'low',
      localZeroCost: true,
    },
  });

  if (actions.length > 0) {
    return wrap(
      actions[0].summary,
      `Done, ${firstName}! ${actions.map((a) => a.summary).join(' · ')}.`,
      {
        mood: 'celebratory',
        quickReplies: ['Consistency score', 'What is left today?'],
      },
    );
  }

  if (/(who made|created|built)\s+dove/.test(lower)) {
    return wrap(
      'About Mirodove',
      'Dove was crafted by Mirodove — a focused team building a calm, voice-first life and habit OS.',
      { mood: 'celebratory', quickReplies: ['Plan my day', 'Consistency score'] },
    );
  }

  if (/^(hi|hello|hey|yo|sup|good morning|good afternoon|good evening)\b/.test(lower)) {
    const statusLine =
      totalToday > 0
        ? `You have ${completedToday}/${totalToday} habits done today (${rate}%).`
        : 'Ready whenever you want to add your first daily habit or plan your focus block.';
    return wrap(
      `Hey ${firstName}`,
      `Good to hear from you! ${statusLine} What would you like to tackle right now?`,
      {
        mood: 'encouraging',
        quickReplies: ['Plan my day', 'Consistency score', 'Add habit Read 15m'],
      },
    );
  }

  if (/\b(tired|exhausted|low energy|burnout|overwhelmed|stressed|rough day|hard day)\b/.test(lower)) {
    const pendingNames = todayHabits
      .filter((h) => h.status === 'pending')
      .slice(0, 3)
      .map((h) => (h.minimumLabel ? `${h.name} (minimum: ${h.minimumLabel})` : `${h.name} (5-min micro version)`));
    return wrap(
      'Tired-Day Mode Activated',
      `Take a breath, ${firstName}. On low-energy days, protect your streak with tiny 2–5 minute versions instead of forcing full sessions.`,
      {
        mood: 'encouraging',
        items:
          pendingNames.length > 0
            ? pendingNames
            : ['Drink one glass of water', '2 minutes of slow breathing', 'Write 1 priority for tomorrow'],
        quickReplies: ['Complete all today', '25-min focus sprint'],
      },
    );
  }

  if (
    ctx.intent === 'check_in' ||
    /\b(check[- ]?in|consistency|stats|progress|streak|review|14[- ]?day|two weeks|how am i|habits)\b/.test(
      lower,
    )
  ) {
    const body =
      habits.length > 0
        ? `Today you completed ${completedToday} of ${totalToday} habits (${rate}%). Your 30-day average consistency is ${avg30}%. ${
            remainingToday > 0
              ? `Finish just one of your ${remainingToday} remaining habits to keep momentum rolling.`
              : 'Every habit on your slate today is complete!'
          }`
        : `You don't have active habits logged yet. Start with 1–2 small daily habits so we can build your streak and consistency score.`;
    return wrap(`Consistency Check-in · ${avg30}%`, body, {
      mood: rate >= 75 ? 'celebratory' : 'focused',
      quickReplies: ['Plan my day', 'Add habit Read 15m', 'Tired-day mode'],
      extraCards: [
        {
          type: 'insight_stat',
          title: 'Live Habit Snapshot',
          body: 'Calculated directly from your Dove workspace.',
          items: [
            `Today: ${completedToday}/${totalToday} completed (${rate}%)`,
            `30-day consistency: ${avg30}%`,
            `Active habits: ${habits.length}`,
            ...(topHabit
              ? [`Top streak: ${topHabit.name} (${topHabit.stats?.currentStreak ?? 0}d)`]
              : []),
          ],
          video_query: null,
          action_label: null,
        },
      ],
    });
  }

  if (/\b(motivat|tip|advice|encourage|quote|inspire|how do i build|stick to)\b/.test(lower)) {
    const topicMatch = lower.match(/\b(?:for|about|on|building)\s+(?:a\s+|an\s+)?([a-z0-9\s-]{3,35})/);
    const topic = topicMatch ? topicMatch[1].trim().replace(/[.?!]+$/, '') : 'a daily habit';
    return wrap(
      'Momentum Principle',
      `Make ${topic} laughably easy to start, ${firstName}: shrink day one to a 2-minute floor (e.g., 2 pages or 1 tiny rep) and anchor it right after something you already do every day. Showing up daily beats intense bursts.`,
      {
        mood: 'encouraging',
        items: [
          'Anchor it to an existing cue (coffee, commute, or bedtime)',
          'Set a 2-minute minimum so you never break the chain',
          'Track the win immediately so your brain links effort to progress',
        ],
        quickReplies: ['Add habit Read 10m', 'Plan my day', 'Consistency score'],
      },
    );
  }

  if (/\b(plan|schedule|roadmap|morning|routine|today|focus|sprint|what should i do|next)\b/.test(lower)) {
    const nextHabits = todayHabits
      .filter((h) => h.status === 'pending')
      .slice(0, 4)
      .map((h) => `${h.name}${h.startTime ? ` (${h.startTime})` : ''}`);
    const body =
      nextHabits.length > 0
        ? `Here is your cleanest path forward today, ${firstName}: start with the first item below for 15–25 minutes before checking notifications.`
        : totalToday > 0
          ? `All ${totalToday} habits for today are done! Use this margin to recharge or set one clear intention for tomorrow morning.`
          : `Start with a simple 3-step anchor: 10 minutes of movement, one 25-minute deep work sprint, and a 5-minute evening reset.`;
    return wrap('Today’s Clean Action Plan', body, {
      mood: 'focused',
      items:
        nextHabits.length > 0
          ? nextHabits
          : ['10 min morning stretch or walk', '25 min distraction-free deep focus', '5 min evening wind-down'],
      quickReplies: ['Consistency score', 'Tired-day mode', 'Add habit Deep Focus 25m'],
    });
  }

  if (/\b(business|startup|sell|product|market|customer|pricing|idea)\b/.test(lower)) {
    return wrap(
      'Business & Product Validation Strategy',
      `To validate an offer fast, ${firstName}, narrow down: (1) who feels the pain weekly, (2) one clear outcome in 7 days, and (3) a concrete price anchor. Share your product name + price and I’ll help stress-test positioning, objections, and first-customer channels.`,
      {
        mood: 'focused',
        items: [
          'Define the single painful problem & target buyer',
          'Pick a concrete price point ($10–$99/mo or one-time)',
          'List 3 objections buyers will raise before paying',
        ],
        quickReplies: ['Plan my day', 'Consistency score'],
      },
    );
  }

  return wrap(
    `Dove Coach`,
    `Got it, ${firstName}: "${trimmed.slice(0, 140)}". Right now you’re at ${completedToday}/${totalToday} habits today (${avg30}% consistency). Tell me if you want to plan your next hour, log a habit (e.g. "add habit Walk 20m"), or switch into Tired-Day mode.`,
    {
      mood: 'encouraging',
      quickReplies: ['Plan my day', 'Consistency score', 'Tired-day mode'],
    },
  );
}

const WEEKDAY_MAP: Array<[RegExp, number]> = [
  [/\bmon(?:day)?\b/i, 1],
  [/\btue(?:sday)?\b/i, 2],
  [/\bwed(?:nesday)?\b/i, 3],
  [/\bthu(?:rsday)?\b/i, 4],
  [/\bfri(?:day)?\b/i, 5],
  [/\bsat(?:urday)?\b/i, 6],
  [/\bsun(?:day)?\b/i, 0],
];

export function parseHabitsLocally(raw: string): { habits: HabitProposal[]; notes: string } {
  const parts = raw
    .split(/\s*(?:,|;|\band\b|\bthen\b|\n)+\s*/i)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);

  const merged: string[] = [];
  for (const part of parts) {
    // Re-attach isolated weekday tokens like "Monday, Wednesday and Friday"
    const isJustDays = WEEKDAY_MAP.some(([rx]) => rx.test(part)) && part.split(/\s+/).length <= 3;
    if (isJustDays && merged.length > 0) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${part}`;
    } else {
      merged.push(part);
    }
  }

  const proposals: HabitProposal[] = (merged.length > 0 ? merged : [raw.trim()])
    .slice(0, 5)
    .map((chunk) => {
      const days = WEEKDAY_MAP.filter(([rx]) => rx.test(chunk)).map(([, d]) => d);
      const isMorning = /\b(morning|wake|breakfast|am)\b/i.test(chunk);
      const isEvening = /\b(night|evening|bed|sleep|pm)\b/i.test(chunk);
      const isAfternoon = /\b(afternoon|lunch|noon)\b/i.test(chunk);
      const cleanName = chunk
        .replace(/\b(every\s+day|daily|every\s+night|every\s+morning|on\s+weekdays|on\s+(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)\b/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      const name = (cleanName || chunk).slice(0, 60);
      return {
        name: name.charAt(0).toUpperCase() + name.slice(1),
        description: null,
        icon: isEvening ? 'Moon' : isMorning ? 'Sun' : 'Sparkles',
        color: isEvening ? '#6366f1' : '#10b981',
        schedule: days.length > 0 ? { type: 'specific_days' as const, daysOfWeek: days } : { type: 'daily' as const },
        startTime: isMorning ? '07:30' : isAfternoon ? '13:00' : isEvening ? '21:00' : null,
        durationMinutes: 20,
        timeOfDay: isMorning ? 'morning' : isAfternoon ? 'afternoon' : isEvening ? 'evening' : 'anytime',
        energyLevel: isEvening ? 'low' : 'medium',
        targetValue: null,
        targetUnit: null,
        minimumLabel: '5 min quick version',
        reason: 'Structured locally from your description.',
      };
    });

  return {
    habits: proposals,
    notes: 'Parsed locally into structured schedules. Review and tap Add to save.',
  };
}

export function suggestHabitsLocally(goal: string, count: number): HabitProposal[] {
  const lower = goal.toLowerCase();
  const base: HabitProposal[] =
    /\b(sleep|rest|insomnia|bed)\b/.test(lower)
      ? [
          {
            name: 'No screens 30m before bed',
            description: 'Keep phone outside arm’s reach during wind-down.',
            icon: 'Moon',
            color: '#6366f1',
            schedule: { type: 'daily' },
            startTime: '22:00',
            durationMinutes: 30,
            timeOfDay: 'evening',
            energyLevel: 'low',
            minimumLabel: '10m dim lights',
            reason: 'Boosts natural melatonin release.',
          },
          {
            name: 'Morning sunlight for 10m',
            description: 'Step outside soon after waking to anchor circadian rhythm.',
            icon: 'Sun',
            color: '#f59e0b',
            schedule: { type: 'daily' },
            startTime: '07:15',
            durationMinutes: 10,
            timeOfDay: 'morning',
            energyLevel: 'low',
            minimumLabel: '2m by open window',
            reason: 'Sets your internal clock 14–16h ahead.',
          },
          {
            name: 'Write tomorrow’s top 3',
            description: 'Clear open mental loops onto paper before sleep.',
            icon: 'BookOpen',
            color: '#0ea5e9',
            schedule: { type: 'daily' },
            startTime: '21:30',
            durationMinutes: 5,
            timeOfDay: 'evening',
            energyLevel: 'low',
            minimumLabel: 'Write 1 item',
            reason: 'Reduces late-night rumination.',
          },
          {
            name: 'Caffeine cutoff by 2:00 PM',
            description: 'Switch to water or herbal tea in the afternoon.',
            icon: 'Coffee',
            color: '#10b981',
            schedule: { type: 'daily' },
            startTime: '14:00',
            durationMinutes: 5,
            timeOfDay: 'afternoon',
            energyLevel: 'low',
            minimumLabel: 'Swap 1 cup to water',
            reason: 'Protects deep sleep quality.',
          },
        ]
      : /\b(fit|gym|workout|run|weight|muscle|health|exercise)\b/.test(lower)
        ? [
            {
              name: '20-minute movement session',
              description: 'Walk, bodyweight circuit, or gym session.',
              icon: 'Dumbbell',
              color: '#10b981',
              schedule: { type: 'specific_days', daysOfWeek: [1, 3, 5] },
              startTime: '07:30',
              durationMinutes: 25,
              timeOfDay: 'morning',
              energyLevel: 'deep',
              minimumLabel: '5m mobility',
              reason: 'Consistent 3x/week cadence prevents burnout.',
            },
            {
              name: '8,000 daily steps',
              description: 'Take a 10-minute walk after meals.',
              icon: 'Footprints',
              color: '#0ea5e9',
              schedule: { type: 'daily' },
              startTime: '12:30',
              durationMinutes: 20,
              timeOfDay: 'afternoon',
              energyLevel: 'medium',
              minimumLabel: '10m walk',
              reason: 'Low-friction daily energy baseline.',
            },
            {
              name: 'Hydrate 2L water',
              description: 'Start with a glass right after waking.',
              icon: 'Droplets',
              color: '#38bdf8',
              schedule: { type: 'daily' },
              startTime: '07:00',
              durationMinutes: 5,
              timeOfDay: 'morning',
              energyLevel: 'low',
              minimumLabel: '1 full glass',
              reason: 'Supports recovery and focus.',
            },
            {
              name: '5-minute stretch & mobility',
              description: 'Loosen hips, shoulders, and lower back.',
              icon: 'Activity',
              color: '#a855f7',
              schedule: { type: 'daily' },
              startTime: '20:30',
              durationMinutes: 5,
              timeOfDay: 'evening',
              energyLevel: 'low',
              minimumLabel: '2m neck & back stretch',
              reason: 'Keeps joints ready for next session.',
            },
          ]
        : [
            {
              name: `25m focus sprint toward "${goal.slice(0, 28)}"`,
              description: 'Single-task with notifications silenced.',
              icon: 'Target',
              color: '#0ea5e9',
              schedule: { type: 'daily' },
              startTime: '09:00',
              durationMinutes: 25,
              timeOfDay: 'morning',
              energyLevel: 'deep',
              minimumLabel: '10m starter block',
              reason: 'Builds compounding daily momentum.',
            },
            {
              name: 'Review progress & next action',
              description: 'Log what worked today in 3 minutes.',
              icon: 'CheckCircle2',
              color: '#10b981',
              schedule: { type: 'daily' },
              startTime: '20:00',
              durationMinutes: 5,
              timeOfDay: 'evening',
              energyLevel: 'low',
              minimumLabel: '1 bullet note',
              reason: 'Closes the feedback loop daily.',
            },
            {
              name: '15m deliberate reading / study',
              description: 'Learn one practical concept and apply it.',
              icon: 'BookOpen',
              color: '#6366f1',
              schedule: { type: 'daily' },
              startTime: '18:30',
              durationMinutes: 15,
              timeOfDay: 'evening',
              energyLevel: 'medium',
              minimumLabel: '3 pages',
              reason: 'Compounds skill every week.',
            },
            {
              name: 'Weekly Sunday reset & planning',
              description: 'Clear backlog and set next week’s priority.',
              icon: 'Calendar',
              color: '#f59e0b',
              schedule: { type: 'specific_days', daysOfWeek: [0] },
              startTime: '17:00',
              durationMinutes: 20,
              timeOfDay: 'evening',
              energyLevel: 'medium',
              minimumLabel: '5m calendar check',
              reason: 'Removes Monday friction.',
            },
          ];

  return base.slice(0, Math.max(1, Math.min(count, base.length)));
}
