import { createHash, randomUUID } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { aiCache, aiUsageLogs } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { normalizeTier, type SubscriptionTierId } from '../../lib/subscriptions.js';
import type { AuthUser } from '../../types.js';
import type { AssistantAction, AssistantReply, ChatTurn } from './assistant.js';
import type { ModelDoveReply } from './dove.js';
import type { HabitProposal } from './proposals.js';
import { createAssistantTools } from './tools.js';
import { matchFastIntent, mentionsFutureDate, type FastIntent } from './fast-intent.js';
import { buildCannedReply, type LocalContext } from './canned-replies.js';

export type BudgetState = {
  monthlyMicroUsd: number;
  monthlyBudgetMicroUsd: number;
  ratio: number;
  softThrottled: boolean;
  downgraded: boolean;
};

export type UsageSummary = {
  userDailyTokensUsed: number;
  userDailyTokenLimit: number;
  userSoftThrottled: boolean;
  monthlySpentUsd: number;
  monthlyBudgetUsd: number;
  budgetStatus: 'healthy' | 'soft_throttle' | 'cheap_only';
  callsThisMonth: number;
  cachedHits: number;
  localZeroCostHits: number;
  byLane: Array<{ slotName: string; model: string; calls: number; tokens: number; microUsd: number }>;
};

export type CostTracker = {
  getMonthlyMicroUsd(month?: string): Promise<number>;
  getBudgetState(month?: string): Promise<BudgetState>;
  isMonthlyBudgetDowngraded(month?: string): Promise<boolean>;
  getUserDailyTokens(userId: string, day?: string): Promise<number>;
  dailyTokenLimitFor(tier: SubscriptionTierId): number;
  isUserSoftThrottled(userId: string, tier: SubscriptionTierId): Promise<boolean>;
  assertUserWithinTokenBudget(userId: string, tier: SubscriptionTierId): Promise<void>;
  getUsageSummary(userId: string, tier: SubscriptionTierId): Promise<UsageSummary>;
  recordUsage(entry: {
    userId?: string | null;
    task: string;
    model: string;
    slotName: string;
    promptTokens: number;
    completionTokens: number;
    cached?: boolean;
  }): Promise<number>;
};

export type AiCache = {
  get<T>(namespace: string, rawKey: string): Promise<T | null>;
  set<T>(namespace: string, rawKey: string, value: T, ttlMs: number): Promise<void>;
};

/**
 * Per-1M token USD pricing table used to estimate live spend in micro-USD.
 * 1 USD = 1,000,000 micro-USD, so `tokens * pricePer1M` equals micro-USD directly!
 */
const MODEL_PRICING_PER_1M: Array<{ match: RegExp; inputUsd: number; outputUsd: number }> = [
  {
    match: /:free$|^cohere\/|^stealth\/big-pickle$|^sensenova\/sensenova-6\.8-flash-lite$/i,
    inputUsd: 0,
    outputUsd: 0,
  },
  { match: /8b-instant|flash-lite/i, inputUsd: 0.05, outputUsd: 0.1 },
  { match: /gpt-4o-mini|gpt-5-mini|deepseek.*flash|gemini.*flash/i, inputUsd: 0.15, outputUsd: 0.6 },
  { match: /deepseek-chat|llama-3\.3-70b/i, inputUsd: 0.27, outputUsd: 1.1 },
  { match: /haiku/i, inputUsd: 0.8, outputUsd: 4.0 },
  { match: /gpt-4\.1|gpt-6/i, inputUsd: 2.0, outputUsd: 8.0 },
  { match: /sonnet|claude/i, inputUsd: 3.0, outputUsd: 15.0 },
  { match: /opus/i, inputUsd: 15.0, outputUsd: 75.0 },
];

export function estimateCallMicroUsd(
  model: string,
  promptTokens: number,
  completionTokens: number,
): number {
  const pricing = MODEL_PRICING_PER_1M.find((p) => p.match.test(model)) ?? {
    inputUsd: 0.5,
    outputUsd: 1.5,
  };
  return Math.max(
    0,
    Math.round(promptTokens * pricing.inputUsd + completionTokens * pricing.outputUsd),
  );
}

function utcMonth(now = new Date()): string {
  return now.toISOString().slice(0, 7);
}

function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function hashCacheKey(namespace: string, rawKey: string): string {
  return createHash('sha256').update(`${namespace}:${rawKey}`).digest('hex');
}

export function createAiCache(db: AppDatabase): AiCache {
  return {
    async get<T>(namespace: string, rawKey: string): Promise<T | null> {
      const key = hashCacheKey(namespace, rawKey);
      const nowIso = new Date().toISOString();
      const [row] = await db
        .select({ value: aiCache.value })
        .from(aiCache)
        .where(and(eq(aiCache.key, key), gt(aiCache.expiresAt, nowIso)))
        .limit(1);
      if (!row) return null;
      try {
        return JSON.parse(row.value) as T;
      } catch {
        return null;
      }
    },
    async set<T>(namespace: string, rawKey: string, value: T, ttlMs: number): Promise<void> {
      const key = hashCacheKey(namespace, rawKey);
      const now = Date.now();
      const createdAt = new Date(now).toISOString();
      const expiresAt = new Date(now + ttlMs).toISOString();
      const serialized = JSON.stringify(value);
      await db
        .insert(aiCache)
        .values({ key, namespace, value: serialized, expiresAt, createdAt })
        .onConflictDoUpdate({
          target: aiCache.key,
          set: { value: serialized, expiresAt, createdAt },
        });
    },
  };
}

export function createCostTracker(
  db: AppDatabase,
  options: { monthlyBudgetUsd: number; userDailyTokenLimit: number },
): CostTracker {
  const { monthlyBudgetUsd, userDailyTokenLimit } = options;

  const getMonthlyMicroUsd = async (month = utcMonth()): Promise<number> => {
    const [row] = await db
      .select({
        total: sql<number>`coalesce(sum(${aiUsageLogs.microUsd}), 0)`,
      })
      .from(aiUsageLogs)
      .where(eq(aiUsageLogs.month, month))
      .limit(1);
    return Number(row?.total ?? 0);
  };

  const getUserDailyTokens = async (userId: string, day = utcDay()): Promise<number> => {
    const [row] = await db
      .select({
        total: sql<number>`coalesce(sum(${aiUsageLogs.promptTokens} + ${aiUsageLogs.completionTokens}), 0)`,
      })
      .from(aiUsageLogs)
      .where(and(eq(aiUsageLogs.userId, userId), eq(aiUsageLogs.day, day)))
      .limit(1);
    return Number(row?.total ?? 0);
  };

  const dailyTokenLimitFor = (tier: SubscriptionTierId): number => {
    const normalized = normalizeTier(tier);
    if (normalized === 'ultra') return userDailyTokenLimit * 20;
    if (normalized === 'plus') return userDailyTokenLimit * 5;
    if (normalized === 'mid') return Math.round(userDailyTokenLimit * 3.25);
    return userDailyTokenLimit;
  };

  const getBudgetState = async (month = utcMonth()): Promise<BudgetState> => {
    const monthlyMicroUsd = await getMonthlyMicroUsd(month);
    if (monthlyBudgetUsd <= 0) {
      return {
        monthlyMicroUsd,
        monthlyBudgetMicroUsd: 0,
        ratio: 0,
        softThrottled: false,
        downgraded: false,
      };
    }
    const monthlyBudgetMicroUsd = Math.round(monthlyBudgetUsd * 1_000_000);
    const ratio = monthlyMicroUsd / Math.max(1, monthlyBudgetMicroUsd);
    return {
      monthlyMicroUsd,
      monthlyBudgetMicroUsd,
      ratio,
      softThrottled: ratio >= 0.8 && ratio < 1,
      downgraded: ratio >= 1,
    };
  };

  return {
    getMonthlyMicroUsd,
    getBudgetState,
    async isMonthlyBudgetDowngraded(month = utcMonth()): Promise<boolean> {
      return (await getBudgetState(month)).downgraded;
    },
    getUserDailyTokens,
    dailyTokenLimitFor,
    async isUserSoftThrottled(userId: string, tier: SubscriptionTierId): Promise<boolean> {
      const limit = dailyTokenLimitFor(tier);
      const used = await getUserDailyTokens(userId);
      return used >= limit * 0.8;
    },
    async assertUserWithinTokenBudget(userId: string, tier: SubscriptionTierId): Promise<void> {
      const limit = dailyTokenLimitFor(tier);
      const used = await getUserDailyTokens(userId);
      if (used >= limit) {
        throw new AppError(
          429,
          'AI_DAILY_LIMIT',
          `Daily token allowance (${limit.toLocaleString()} tokens) reached for today. Try again tomorrow.`,
        );
      }
    },
    async getUsageSummary(userId: string, tier: SubscriptionTierId): Promise<UsageSummary> {
      const month = utcMonth();
      const [budget, userDailyTokensUsed, rows] = await Promise.all([
        getBudgetState(month),
        getUserDailyTokens(userId),
        db
          .select({
            slotName: aiUsageLogs.slotName,
            model: aiUsageLogs.model,
            promptTokens: aiUsageLogs.promptTokens,
            completionTokens: aiUsageLogs.completionTokens,
            microUsd: aiUsageLogs.microUsd,
            cached: aiUsageLogs.cached,
          })
          .from(aiUsageLogs)
          .where(and(eq(aiUsageLogs.userId, userId), eq(aiUsageLogs.month, month))),
      ]);

      const laneMap = new Map<
        string,
        { slotName: string; model: string; calls: number; tokens: number; microUsd: number }
      >();
      let cachedHits = 0;
      let localZeroCostHits = 0;

      for (const r of rows) {
        if (r.cached) cachedHits += 1;
        if (r.slotName === 'local-zero-cost') localZeroCostHits += 1;
        const key = `${r.slotName}::${r.model}`;
        const existing = laneMap.get(key) ?? {
          slotName: r.slotName,
          model: r.model,
          calls: 0,
          tokens: 0,
          microUsd: 0,
        };
        existing.calls += 1;
        existing.tokens += r.promptTokens + r.completionTokens;
        existing.microUsd += r.microUsd;
        laneMap.set(key, existing);
      }

      const limit = dailyTokenLimitFor(tier);
      return {
        userDailyTokensUsed,
        userDailyTokenLimit: limit,
        userSoftThrottled: userDailyTokensUsed >= limit * 0.8,
        monthlySpentUsd: Number((budget.monthlyMicroUsd / 1_000_000).toFixed(4)),
        monthlyBudgetUsd,
        budgetStatus: budget.downgraded
          ? 'cheap_only'
          : budget.softThrottled
            ? 'soft_throttle'
            : 'healthy',
        callsThisMonth: rows.length,
        cachedHits,
        localZeroCostHits,
        byLane: Array.from(laneMap.values()),
      };
    },
    async recordUsage(entry): Promise<number> {
      const now = new Date();
      const microUsd = entry.cached
        ? 0
        : estimateCallMicroUsd(entry.model, entry.promptTokens, entry.completionTokens);
      await db.insert(aiUsageLogs).values({
        id: randomUUID(),
        userId: entry.userId ?? null,
        month: utcMonth(now),
        day: utcDay(now),
        task: entry.task,
        model: entry.model,
        slotName: entry.slotName,
        promptTokens: entry.promptTokens,
        completionTokens: entry.completionTokens,
        microUsd,
        cached: Boolean(entry.cached),
        createdAt: now.toISOString(),
      });
      return microUsd;
    },
  };
}

const SIMPLE_GREETING_RE =
  /^(?:hi|hello|hey|good morning|good afternoon|good evening|yo|sup|thanks|thank you)(?:[\s!.,]+dove)?[!.\s]*$/i;

const LIST_HABITS_RE =
  /^(?:list|show|view|what are|see)\s+(?:all\s+)?(?:my\s+)?habits[?!.\s]*$/i;

const CONSISTENCY_RE =
  /^(?:consistency\s+score|my\s+stats|my\s+analytics|streak\s+report|weekly\s+summary)[?!.\s]*$/i;

const BATCH_COMPLETE_RE =
  /^(?:complete|check\s*off|finish|mark)\s+(?:all|every)(?:\s+(?:remaining|pending|my))?(?:\s+habits)?(?:\s+today|\s+for\s+today)?[!.\s]*$/i;

const CHECKIN_VERB_RE =
  /^(?:mark|check off|check|log|complete|finish|did)\s+(.+?)(?:\s+(?:as\s+)?(?:done|completed?|today|for today))?[!.\s]*$/i;

const UNDO_CHECKIN_RE =
  /^(?:undo|uncheck|unmark|remove)\s+(?:check-?in\s+(?:for\s+)?)?(.+?)(?:\s+(?:for\s+)?today)?[!.\s]*$/i;

function buildLocalReply(
  rawReply: ModelDoveReply,
  actions: AssistantAction[],
  history: ChatTurn[],
  message: string,
): AssistantReply {
  return {
    bubble_mood: rawReply.bubble_mood,
    cards: rawReply.cards.map((card) => ({ ...card, video: null })),
    quick_replies: rawReply.quick_replies,
    actions,
    history: [
      ...history,
      { role: 'user', content: message },
      { role: 'assistant', content: JSON.stringify(rawReply) },
    ],
  };
}

/**
 * Resolves clear, unambiguous greetings, habit lists, and single-habit check-ins
 * directly in TypeScript against SQLite tools for $0 AI cost.
 */
export async function tryLocalAssistantReply(options: {
  db: AppDatabase;
  user: AuthUser;
  message: string;
  history: ChatTurn[];
  today: string;
  intent: 'chat' | 'check_in';
}): Promise<AssistantReply | null> {
  const { db, user, message, history, today, intent } = options;
  if (intent !== 'chat') return null;

  const trimmed = message.trim();
  if (!trimmed) return null;

  // The old gate here was `trimmed.length > 90` plus a date regex, which meant
  // almost everything reached a paid model. matchFastIntent does the same job
  // with scoring, typo tolerance and an explicit live-data refusal, so the $0
  // lane now covers greetings, thanks, goodbyes, habit lists, habit counts,
  // consistency questions and capability questions of any sane length.
  // NOTE: a null match must NOT end the handler. The matcher covers read-only
  // Q&A; the regexes below cover state-changing intents it deliberately never
  // matches (check-offs, undo, batch complete). Returning early here made every
  // check-off fall through to a paid model call — a silent cost regression.
  const match = matchFastIntent(trimmed);

  const firstName = user.name.trim().split(/\s+/)[0] || 'there';
  const tools = createAssistantTools(db, user);

  // --- matcher-driven replies -------------------------------------------
  // These cover intents the old full-string regexes below never reached
  // (thanks, goodbye, capabilities, "who made you", habit counts). Each one
  // returns without touching a model.
  // NOTE: only intents with NO state-changing equivalent belong here. Habit
  // check-offs must fall through to CHECKIN_VERB_RE below, which returns the
  // [list_habits, log_checkin] action pair the app relies on — intercepting
  // "mark X done" here silently dropped the check-in.
  const MATCHER_ONLY: ReadonlySet<string> = new Set([
    'thanks', 'goodbye', 'capabilities', 'who_made_you', 'count_habits',
  ]);
  // a message that names a habit to check off is never a pure Q&A match
  const looksLikeCheckoff = CHECKIN_VERB_RE.test(trimmed) || UNDO_CHECKIN_RE.test(trimmed);
  if (match && match.confidence >= 0.8 && MATCHER_ONLY.has(match.intent) && !looksLikeCheckoff) {
    // habit counts need the list; everything else in this block does not
    let listed2: Awaited<ReturnType<typeof tools.execute>> | null = null;
    let habits2: Array<{ name: string; completedToday: boolean }> = [];
    if (match.intent === 'count_habits') {
      listed2 = await tools.execute('list_habits', { includeArchived: false });
      habits2 = (listed2.data as { habits: Array<{ name: string; completedToday: boolean }> })
        .habits;
    }
    const ctxLocal: LocalContext = {
      firstName,
      totalHabits: habits2.length,
      completedToday: habits2.filter((h) => h.completedToday).length,
    };
    const canned = buildCannedReply(match.intent as FastIntent, ctxLocal, habits2);
    if (canned) {
      return buildLocalReply(
        canned,
        listed2 ? [{ tool: 'list_habits', summary: listed2.summary }] : [],
        history,
        message,
      );
    }
  }


  if (SIMPLE_GREETING_RE.test(trimmed)) {
    const listed = await tools.execute('list_habits', { includeArchived: false });
    const listData = listed.data as { habits: Array<{ name: string; completedToday: boolean }> };
    const active = listData.habits;
    const doneCount = active.filter((h) => h.completedToday).length;

    const body =
      active.length === 0
        ? `Hello ${firstName}. Ask me any real-world question, chat about whatever is on your mind, or share a goal or business idea.`
        : `Hello ${firstName}. You have completed ${doneCount} of ${active.length} active habits today. Want to chat, look up live real-world info, or check in on your goals?`;

    return buildLocalReply(
      {
        bubble_mood: active.length > 0 && doneCount === active.length ? 'celebratory' : 'encouraging',
        cards: [
          {
            type: 'dove_message',
            title: `Good to see you, ${firstName}`,
            body,
            items: null,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies:
          active.length === 0
            ? ['Live weather & news', 'Build a morning routine', 'Test a business idea']
            : ['Ask a real-world question', 'List my habits', 'Check my progress'],
      },
      [{ tool: 'list_habits', summary: listed.summary }],
      history,
      message,
    );
  }

  if (LIST_HABITS_RE.test(trimmed)) {
    const listed = await tools.execute('list_habits', { includeArchived: false });
    const listData = listed.data as {
      habits: Array<{ name: string; completedToday: boolean; currentStreak: number }>;
    };
    const active = listData.habits;
    if (active.length === 0) {
      return buildLocalReply(
        {
          bubble_mood: 'encouraging',
          cards: [
            {
              type: 'dove_message',
              title: 'No active habits yet',
              body: 'Your tracker is ready for a fresh start. Share one small daily habit you want to build.',
              items: null,
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: ['Build a morning routine', 'Learn a new skill'],
        },
        [{ tool: 'list_habits', summary: listed.summary }],
        history,
        message,
      );
    }

    return buildLocalReply(
      {
        bubble_mood: 'focused',
        cards: [
          {
            type: 'dove_message',
            title: `Your ${active.length} active habits`,
            body: 'Here is where your routine stands today. Tell me which one to check off.',
            items: null,
            video_query: null,
            action_label: null,
          },
          {
            type: 'task_checklist',
            title: 'Active habits today',
            body: 'Ticked items are already completed today.',
            items: active.slice(0, 10).map(
              (h) => `${h.name} (${h.completedToday ? 'Done today' : 'Pending'})`,
            ),
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['Check my progress', 'Add a new habit'],
      },
      [{ tool: 'list_habits', summary: listed.summary }],
      history,
      message,
    );
  }

  if (CONSISTENCY_RE.test(trimmed)) {
    const report = await tools.execute('get_consistency_report', { days: 30 });
    const data = report.data as {
      activeCount: number;
      consistencyScore7d: number;
      consistencyScoreWindow: number;
      todayCompleted: number;
      todayTotal: number;
      topHabit: { name: string; currentStreak: number } | null;
      atRiskHabit: { name: string; rate7d: number } | null;
    };

    if (data.activeCount === 0) {
      return buildLocalReply(
        {
          bubble_mood: 'encouraging',
          cards: [
            {
              type: 'dove_message',
              title: 'Start your baseline',
              body: 'Add your first habit so I can calculate your 7-day and 30-day Consistency Score.',
              items: null,
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: ['Build a morning routine', 'List my habits'],
        },
        [{ tool: 'get_consistency_report', summary: report.summary }],
        history,
        message,
      );
    }

    const items = [
      `7-day Consistency Score: ${data.consistencyScore7d}%`,
      `30-day Consistency Score: ${data.consistencyScoreWindow}%`,
      `Today completed: ${data.todayCompleted} of ${data.todayTotal}`,
      ...(data.topHabit
        ? [`Top streak: ${data.topHabit.name} (${data.topHabit.currentStreak}d)`]
        : []),
      ...(data.atRiskHabit
        ? [`Needs focus: ${data.atRiskHabit.name} (${data.atRiskHabit.rate7d}% 7d)`]
        : []),
    ];

    return buildLocalReply(
      {
        bubble_mood: data.consistencyScore7d >= 75 ? 'celebratory' : 'focused',
        cards: [
          {
            type: 'dove_message',
            title: `Consistency Score: ${data.consistencyScore7d}%`,
            body: `You completed ${data.todayCompleted} of ${data.todayTotal} scheduled habits today. Here is your live execution breakdown.`,
            items: null,
            video_query: null,
            action_label: null,
          },
          {
            type: 'insight_stat',
            title: 'Executive Habit Metrics',
            body: 'Live 7-day and 30-day consistency telemetry.',
            items,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['Complete all today', 'List my habits'],
      },
      [{ tool: 'get_consistency_report', summary: report.summary }],
      history,
      message,
    );
  }

  // A check-in for a future date belongs to the model, which can refuse it
  // properly. Handling it locally would mark the wrong day.
  if (mentionsFutureDate(trimmed)) return null;

  if (BATCH_COMPLETE_RE.test(trimmed)) {
    const batch = await tools.execute('batch_checkin', { habitIdsOrNames: null, date: today });
    const data = batch.data as { completedNames: string[]; alreadyDoneCount: number };
    return buildLocalReply(
      {
        bubble_mood: 'celebratory',
        cards: [
          {
            type: 'dove_message',
            title:
              data.completedNames.length > 0
                ? `Completed ${data.completedNames.length} habits`
                : 'All habits already complete',
            body:
              data.completedNames.length > 0
                ? `Checked off ${data.completedNames.join(', ')} for today. Strong execution.`
                : `All ${data.alreadyDoneCount} due habits for today were already marked complete.`,
            items: data.completedNames.length > 0 ? data.completedNames.slice(0, 10) : null,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['Consistency score', 'List my habits'],
      },
      [{ tool: 'batch_checkin', summary: batch.summary }],
      history,
      message,
    );
  }

  const undoMatch = trimmed.match(UNDO_CHECKIN_RE);
  const doneMatch = undoMatch ? null : trimmed.match(CHECKIN_VERB_RE);
  const targetPhrase = (undoMatch?.[1] ?? doneMatch?.[1] ?? '').trim().toLowerCase();

  if (!targetPhrase || targetPhrase.length < 2) return null;
  // Ignore multi-habit conjunctions so Dove AI handles complex requests cleanly.
  if (/\b(?:and|then|also)\b|,/.test(targetPhrase)) return null;

  const cleanTarget = targetPhrase.replace(/^my\s+/, '').trim();
  if (!cleanTarget) return null;

  const listed = await tools.execute('list_habits', { includeArchived: false });
  const listData = listed.data as {
    habits: Array<{ id: string; name: string; completedToday: boolean }>;
  };

  const exact = listData.habits.filter((h) => h.name.toLowerCase() === cleanTarget);
  const partial =
    exact.length > 0
      ? exact
      : listData.habits.filter(
          (h) =>
            h.name.toLowerCase().includes(cleanTarget) ||
            cleanTarget.includes(h.name.toLowerCase()),
        );

  if (partial.length !== 1) return null;

  const habit = partial[0];
  if (undoMatch) {
    const undone = await tools.execute('undo_checkin', { habitId: habit.id, date: today });
    return buildLocalReply(
      {
        bubble_mood: 'focused',
        cards: [
          {
            type: 'dove_message',
            title: 'Check-in removed',
            body: `${undone.summary}. Let me know whenever you are ready to log it again.`,
            items: null,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['List my habits', 'Check my progress'],
      },
      [
        { tool: 'list_habits', summary: listed.summary },
        { tool: 'undo_checkin', summary: undone.summary },
      ],
      history,
      message,
    );
  }

  const logged = await tools.execute('log_checkin', { habitId: habit.id, date: today });
  return buildLocalReply(
    {
      bubble_mood: 'celebratory',
      cards: [
        {
          type: 'dove_message',
          title: 'Nice work today',
          body: `${logged.summary}. Every check-in builds your momentum.`,
          items: null,
          video_query: null,
          action_label: null,
        },
      ],
      quick_replies: ['List my habits', 'Check my progress'],
    },
    [
      { tool: 'list_habits', summary: listed.summary },
      { tool: 'log_checkin', summary: logged.summary },
    ],
    history,
    message,
  );
}

/**
 * Curated starter schedules used when monthly budget cap is active (or AI is offline).
 */
export function matchOnboardingTemplate(
  profile: {
    firstName: string | null;
    educationLevel: string;
    interestedSkills: string[];
    dreamsText: string;
  },
  targetCount: number,
): { strategyNote: string; activities: HabitProposal[] } {
  const combined = `${profile.interestedSkills.join(' ')} ${profile.dreamsText}`.toLowerCase();
  const isBusiness = /\b(business|startup|sell|shop|market|sales|brand|product|coffee|store|client)\b/.test(
    combined,
  );
  const isTech = /\b(code|coding|software|web|app|data|ai|design|ui|programming|developer)\b/.test(
    combined,
  );
  const isHealth = /\b(fit|fitness|run|gym|health|sleep|meditat|workout|walk|nutrition)\b/.test(
    combined,
  );

  const pool: HabitProposal[] = [];

  if (isTech) {
    pool.push({
      name: 'Build or study software for 25 mins',
      description: 'Write real code or complete one focused technical lesson.',
      icon: '💻',
      color: '#4F46E5',
      schedule: { type: 'daily' },
      startTime: '07:30',
      durationMinutes: 25,
      timeOfDay: 'morning',
      energyLevel: 'deep',
      targetValue: 25,
      targetUnit: 'mins',
      minimumLabel: 'Read docs 5 mins',
      reason: 'Compounds practical technical skill every single day.',
    });
  }

  if (isBusiness) {
    pool.push({
      name: 'Reach out to 2 potential customers',
      description: 'Have two real conversations or follow-ups to validate demand.',
      icon: '📈',
      color: '#0EA5E9',
      schedule: { type: 'specific_days', daysOfWeek: [1, 2, 3, 4, 5] },
      startTime: '12:30',
      durationMinutes: 20,
      timeOfDay: 'afternoon',
      energyLevel: 'medium',
      targetValue: 2,
      targetUnit: 'outreaches',
      minimumLabel: 'Send 1 message',
      reason: 'Keeps business momentum grounded in real customer feedback.',
    });
  }

  if (isHealth) {
    pool.push(
      {
        name: 'Upper Body Compound Strength (40m)',
        description:
          'Proven push-pull superset: Push-Ups or Bench Press 3x8-12, Dumbbell/Inverted Rows 3x10, Overhead Press 3x8-10, Plank 3x45s. Rest 90s; add 1 rep weekly.',
        icon: '🏋️',
        color: '#16A34A',
        schedule: { type: 'specific_days', daysOfWeek: [1, 4] },
        startTime: '06:45',
        durationMinutes: 40,
        timeOfDay: 'morning',
        energyLevel: 'deep',
        targetValue: 40,
        targetUnit: 'mins',
        minimumLabel: '2x12 push-ups + 2x10 rows',
        reason: 'Builds upper-body strength with 72h recovery between sessions.',
      },
      {
        name: 'Lower Body & Zone 2 Cardio (40m)',
        description:
          'Goblet/Barbell Squats 3x8-10, Romanian Deadlifts 3x10, Walking Lunges 3x10/leg + 15-min Zone 2 brisk incline walk or jog at conversational pace.',
        icon: '🏃',
        color: '#06B6D4',
        schedule: { type: 'specific_days', daysOfWeek: [2, 5] },
        startTime: '06:45',
        durationMinutes: 40,
        timeOfDay: 'morning',
        energyLevel: 'deep',
        targetValue: 40,
        targetUnit: 'mins',
        minimumLabel: '3x15 bodyweight squats + 10m walk',
        reason: 'Develops lower-body power and aerobic capacity.',
      },
    );
  }

  const firstSkill = profile.interestedSkills[0] ?? 'your primary skill';
  pool.push(
    {
      name: `Practice ${firstSkill} for 20 mins`,
      description: `Steady daily practice tailored to your ${profile.educationLevel} background.`,
      icon: '🎯',
      color: '#4F46E5',
      schedule: { type: 'daily' },
      startTime: '18:00',
      durationMinutes: 20,
      timeOfDay: 'evening',
      energyLevel: 'deep',
      targetValue: 20,
      targetUnit: 'mins',
      minimumLabel: '5-min quick drill',
      reason: `Builds mastery in ${firstSkill}.`,
    },
    {
      name: 'Complete 1 milestone toward my goal',
      description: 'Break your dream into one visible daily deliverable.',
      icon: '🚀',
      color: '#0EA5E9',
      schedule: { type: 'daily' },
      startTime: '18:30',
      durationMinutes: 25,
      timeOfDay: 'evening',
      energyLevel: 'medium',
      targetValue: null,
      targetUnit: null,
      minimumLabel: '1 tiny task',
      reason: 'Turns long-term vision into daily execution.',
    },
    {
      name: '5-minute evening review & tomorrow plan',
      description: 'Note what worked today and set tomorrow’s top priority.',
      icon: '📝',
      color: '#F59E0B',
      schedule: { type: 'daily' },
      startTime: '21:15',
      durationMinutes: 10,
      timeOfDay: 'evening',
      energyLevel: 'low',
      targetValue: null,
      targetUnit: null,
      minimumLabel: '1-line note',
      reason: 'Keeps consistency high without burnout.',
    },
  );

  const deduped: HabitProposal[] = [];
  const seen = new Set<string>();
  for (const item of pool) {
    if (seen.has(item.name)) continue;
    seen.add(item.name);
    deduped.push(item);
    if (deduped.length >= Math.max(1, targetCount)) break;
  }

  const greeting = profile.firstName ? `${profile.firstName}, here` : 'Here';
  return {
    strategyNote: `${greeting} is a tailored daily rhythm built around ${firstSkill} and your stated goal. Check off each activity as you complete it.`,
    activities: deduped,
  };
}
