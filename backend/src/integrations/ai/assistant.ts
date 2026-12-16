import { createPeriodCounter } from '../../lib/period-counter.js';
import { aiPowerFor } from './power-policy.js';
import { selectConversationContext } from './conversation-context.js';
import { selectToolsForProfile, toolProfileFor } from './tool-profile.js';
import { guardScheduleConsistency, timeReasoningContext } from './time-verification.js';
import { parseReplyEnvelope } from './reply-envelope.js';
import { actionStatusReply, asksActionOutcome } from './action-status.js';
import { applyTurnJudgment } from './response-judgment.js';
import { CONNECTOR_SAFETY_PROMPT } from '../connectors/tools.js';
import { BRAIN_VERSION, buildTurnGuide, turnGuidePrompt } from './turn-guide.js';
import { createResponsePlan, CHARACTER_VERSION, type DoveResponsePlan } from './persona.js';
import { memoryContext, readDoveMemory } from '../../services/dove-memory.js';
import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { habits, workoutPlans } from '../../db/schema.js';
import { dayOfWeek, todayInTimezone } from '../../lib/dates.js';
import { assertCanRunCustomerTest, getPlan, normalizeTier } from '../../lib/subscriptions.js';
import type { AuthUser } from '../../types.js';
import { buildCoachInput } from './coach.js';
import {
  tryLocalAssistantReply,
  buildLocalReply,
  type AiCache,
  type CostTracker,
} from './cost-control.js';
import {
  buildDovePrompt,
  modelDoveReplySchema,
  normalizeDoveReply,
  type ModelDoveReply,
} from './dove.js';
import { toStrictJsonSchema } from './json-schema.js';
import { resolveDoveActivity } from './fleet.js';
import { lookupLiveInfo } from './live-data.js';
import { classifyChatComplexity } from './router.js';
import {
  simulateMarketPersonas,
  type CustomerTestStats,
  type PersonaResult,
  type SimulationDepthReport,
} from './simulation.js';
import { ToolError, createAssistantTools } from './tools.js';
import type {
  AiCallMeta,
  AiClient,
  AiComplexity,
  AiRoutingInfo,
  ChatMessage,
  ThinkingMode,
  ToolDefinition,
} from './types.js';
import {
  createVideoLookup,
  enrichDoveCards,
  type EnrichedDoveCard,
  type VideoLookup,
} from './videos.js';
import { draftWorkoutSchedule } from './workouts.js';

/** How many times the model may call tools before it has to answer. */
const MAX_TOOL_ROUNDS = 6;
/** Only the most recent turns are sent upstream to cut prompt token bloat. */
const MAX_PROMPT_HISTORY_TURNS = 8;
const CHECKIN_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const MUTATING_ASSISTANT_TOOLS = new Set([
  'create_habit',
  'update_habit',
  'delete_habit',
  'batch_checkin',
  'reschedule_habit',
  'draft_workout_schedule',
  'run_market_test',
]);

export type AssistantStageEvent = {
  stage: string;
  label: string;
  detail?: string;
  model?: string;
};

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export type AssistantAction = {
  tool: string;
  /** What the tool did, in a sentence for the user. */
  summary: string;
};

export type MarketTestReport = {
  productPitch: string;
  stats: CustomerTestStats;
  topPositiveFeedback: string[];
  topReasonsNotToBuy: string[];
  personas: PersonaResult[];
  simulationDepth: SimulationDepthReport;
};

const runMarketTestArgsSchema = z.object({
  productPitch: z
    .string()
    .trim()
    .min(5, 'Describe the specific product or service to sell.')
    .max(1500)
    .describe(
      'Specific product or service the user wants to sell, including price or target market if provided.',
    ),
  catalog: z
    .string()
    .trim()
    .max(2000)
    .nullable()
    .describe('Optional product list or variants from the user, or null.'),
  targetMarket: z
    .string()
    .trim()
    .max(120)
    .nullable()
    .optional()
    .describe('Optional target city/country/segment (e.g. "Ndola & Lusaka, Zambia"), or null.'),
  currency: z
    .string()
    .trim()
    .max(10)
    .nullable()
    .optional()
    .describe('Optional 3-letter currency code (e.g. "ZMW", "USD", "GHS"), or null.'),
});

const RUN_MARKET_TEST_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'run_market_test',
    description:
      'Simulate how 100 diverse artificially generated people react to a specific product or service the user wants to sell, returning buy-intent statistics, willingness-to-pay, positive feedback, and top reasons not to buy. ONLY call this after the user has explicitly stated what product or service they want to sell.',
    parameters: toStrictJsonSchema(runMarketTestArgsSchema),
  },
};

const lookupLiveInfoArgsSchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, 'Provide a clear search query or question.')
    .max(300)
    .describe(
      'The topic, city weather, currency pair, crypto asset, or factual query to look up live.',
    ),
  kind: z
    .enum(['auto', 'weather', 'currency', 'crypto', 'facts'])
    .nullable()
    .describe('Optional category hint (weather, currency, crypto, facts), or null for auto.'),
});

const LOOKUP_LIVE_INFO_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'lookup_live_info',
    description:
      'Look up real-life, up-to-date information from live web/API sources: current city weather & forecast, live currency exchange rates, live crypto prices, or factual web/Wikipedia summaries for people, places, science, news, or general knowledge.',
    parameters: toStrictJsonSchema(lookupLiveInfoArgsSchema),
  },
};

const draftWorkoutScheduleArgsSchema = z.object({
  goal: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .describe('Fitness or workout goal (e.g. "Build chest, arms & abs" or "Fat loss & stamina").'),
  fitnessLevel: z
    .enum(['beginner', 'intermediate', 'advanced'])
    .nullable()
    .describe('User fitness level, or null for beginner.'),
  equipment: z
    .enum(['bodyweight', 'dumbbells', 'bands', 'gym'])
    .nullable()
    .describe('Available equipment, or null for bodyweight.'),
  daysPerWeek: z
    .number()
    .int()
    .min(3)
    .max(7)
    .nullable()
    .describe('Active workout days per week (3-7), or null for 5.'),
  focusBodyParts: z
    .array(z.enum(['chest', 'back', 'shoulders', 'arms', 'core', 'legs', 'cardio_mobility']))
    .max(7)
    .nullable()
    .describe('Specific body regions to prioritize, or null for balanced full body.'),
});

const DRAFT_WORKOUT_SCHEDULE_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'draft_workout_schedule',
    description:
      'Study all workouts and target body parts to draft and save a personalized 7-day daily exercise schedule with exact exercise names, target muscles, sets, reps/timers, and step-by-step instructions. The saved schedule is immediately playable in the Workouts tab with voice coaching and exercise countdowns.',
    parameters: toStrictJsonSchema(draftWorkoutScheduleArgsSchema),
  },
};

export type AssistantReply = {
  response_plan: DoveResponsePlan;
  bubble_mood: ModelDoveReply['bubble_mood'];
  cards: EnrichedDoveCard[];
  quick_replies: string[];
  actions: AssistantAction[];
  /** The conversation so far, for the client to send back next time. */
  history: ChatTurn[];
  marketTest?: MarketTestReport;
  routing?: AiRoutingInfo;
};

function parseArguments(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new ToolError('The arguments were not valid JSON.');
  }
}

function tryParseDoveReply(content: string | null): ModelDoveReply | null {
  if (!content) return null;
  let text = content.trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced) text = fenced[1].trim();

  const tryValidate = (candidate: string): ModelDoveReply | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      return parseReplyEnvelope(parsed);
    } catch {
      // ignore parse failure
    }
    return null;
  };

  const direct = tryValidate(text);
  if (direct) return direct;

  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryValidate(text.slice(firstBrace, lastBrace + 1));
  }
  return null;
}

function coercePlainTextToDoveReply(content: string | null): ModelDoveReply | null {
  if (!content) return null;
  const cleaned = content
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();
  if (cleaned.length < 15) return null;
  // If it looks like broken/truncated JSON, let generateObject repair it properly.
  if (cleaned.startsWith('{') || cleaned.startsWith('```')) return null;

  const lines = cleaned
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const firstSentence = lines[0].split(/(?<=[.!?])\s+/)[0] ?? 'Dove';
  const titleWords = firstSentence
    .replace(/[.!?]+$/, '')
    .split(/\s+/)
    .slice(0, 6)
    .join(' ');
  const title = (titleWords || 'Here is my take').slice(0, 80);

  return normalizeDoveReply({
    bubble_mood: 'encouraging',
    cards: [
      {
        type: 'dove_message',
        title,
        body: cleaned.slice(0, 1950),
        items: null,
        video_query: null,
        action_label: null,
      },
    ],
    quick_replies: ['Tell me more', 'Turn into a habit'],
  });
}

function serializeReplyForHistory(reply: ModelDoveReply): string {
  const compact = {
    bubble_mood: reply.bubble_mood,
    cards: reply.cards.map((card) => ({
      type: card.type,
      title: card.title,
      body: card.body.slice(0, 180),
    })),
    quick_replies: reply.quick_replies,
  };
  return JSON.stringify(compact).slice(0, 1400);
}

/**
 * Runs one turn of Dove.
 *
 * Applies local $0 resolution for simple greetings/check-offs, 6h check-in
 * digest caching when habit data hasn't changed, windowed history, and
 * single-pass JSON output whenever possible.
 */
/** Legacy window retained for regression comparisons. Runtime uses selectConversationContext. */
export function compressHistory(
  history: ChatTurn[],
  complexity: AiComplexity,
  thinkingMode: ThinkingMode,
): ChatTurn[] {
  const maxTurns =
    thinkingMode === 'deep'
      ? 10
      : thinkingMode === 'fast' || complexity === 'low'
        ? 6
        : MAX_PROMPT_HISTORY_TURNS;
  const keepFullTail = thinkingMode === 'deep' ? 3 : 2;
  const olderCharCap = thinkingMode === 'deep' ? 800 : complexity === 'low' ? 220 : 340;

  const sliced = history.slice(-maxTurns);
  const cutoff = Math.max(0, sliced.length - keepFullTail);
  return sliced.map((turn, idx) => {
    if (idx < cutoff && turn.content.length > olderCharCap) {
      // Keep the end too: deadlines, corrections and constraints often come last.
      // Mark omission explicitly; this remains conversation data in its original role.
      const marker = '\n[Earlier turn shortened; middle omitted]\n';
      const budget = olderCharCap - marker.length;
      const head = Math.floor(budget / 2);
      return {
        role: turn.role,
        content: `${turn.content.slice(0, head)}${marker}${turn.content.slice(-(budget - head))}`,
      };
    }
    return turn;
  });
}

const deepTurnUsage = createPeriodCounter(72 * 3_600_000);

function consumeDeepTurnAllowance(userId: string, day: string, maxPerDay: number): boolean {
  return deepTurnUsage.take(`${userId}:${day}`, maxPerDay);
}

export async function runAssistant(options: {
  ai: AiClient;
  db: AppDatabase;
  user: AuthUser;
  message: string;
  history: ChatTurn[];
  intent?: 'chat' | 'check_in';
  thinkingMode?: ThinkingMode;
  videoLookup?: VideoLookup;
  cache?: AiCache;
  costTracker?: CostTracker;
  onBeforeMarketTest?: () => Promise<void> | void;
  onStage?: (event: AssistantStageEvent) => void;
  /**
   * Checked reply JSON, buffered until envelope/delivery/consistency checks finish.
   * Never expose raw generation to speech before checks can withhold a bad plan.
   */
  onTextDelta?: (text: string) => void;
}): Promise<AssistantReply> {
  const {
    ai,
    db,
    user,
    message,
    history,
    intent = 'chat',
    thinkingMode: requestedThinkingMode = 'auto',
    videoLookup = createVideoLookup(),
    cache,
    costTracker,
    onBeforeMarketTest,
    onStage,
    onTextDelta,
  } = options;

  onStage?.({
    stage: 'thinking',
    label:
      intent === 'check_in' ? 'Reviewing your 14-day progress…' : 'Thinking through your request…',
    detail: 'Selecting the best Dove AI model',
  });

  const today = todayInTimezone(user.timezone);
  if (intent === 'chat' && asksActionOutcome(message, history)) {
    const status = await actionStatusReply(db, user.id, message);
    await costTracker?.recordUsage({
      userId: user.id,
      task: 'action_status',
      model: 'local',
      slotName: 'local-zero-cost',
      promptTokens: 0,
      completionTokens: 0,
      cached: false,
    });
    return {
      ...buildLocalReply(
        status,
        [
          {
            tool: 'list_action_statuses',
            summary: 'Read owned local action records; no provider request or retry.',
          },
        ],
        history,
        message,
      ),
      routing: {
        thinkingMode: requestedThinkingMode,
        complexity: 'low',
        model: 'local',
        slotName: 'local-zero-cost',
        lane: 'low',
        localZeroCost: true,
      },
    };
  }
  const normalizedTier = normalizeTier(user.subscriptionTier);
  const plan = getPlan(normalizedTier, user.primaryMode);

  let thinkingMode: ThinkingMode = requestedThinkingMode;
  let deepCapped = false;
  if (requestedThinkingMode === 'deep') {
    if (normalizedTier === 'free') {
      // Free tier runs strictly on the fast low lane and never routes to deep flagship models.
      thinkingMode = 'fast';
      deepCapped = true;
    } else if (!consumeDeepTurnAllowance(user.id, today, plan.limits.deepTurnsPerDay)) {
      // Smooth fallback to smart medium lane once daily deep flagship turns are exhausted.
      thinkingMode = 'auto';
      deepCapped = true;
    }
  }

  // 1. $0 local handler for greetings, habit lists, and unambiguous check-offs
  // (skipped only if the user has an active Deep Think turn).
  if (thinkingMode !== 'deep') {
    const localReply = await tryLocalAssistantReply({ db, user, message, history, today, intent });
    if (localReply) {
      await costTracker?.recordUsage({
        userId: user.id,
        task: 'local_rule',
        model: 'local',
        slotName: 'local-zero-cost',
        promptTokens: 0,
        completionTokens: 0,
        cached: true,
      });
      return {
        ...localReply,
        routing: {
          thinkingMode,
          complexity: 'low',
          model: 'local',
          slotName: 'local-zero-cost',
          lane: 'low',
          localZeroCost: true,
        },
      };
    }
  }

  const turnGuide = buildTurnGuide(message, history);
  const firstName = user.name.trim().split(/\s+/)[0] || null;
  // Independent read-only context queries overlap. No parallel tool writes.
  const [memory, checkInInput, activeHabits] = await Promise.all([
    readDoveMemory(db, user.id),
    intent === 'check_in' ? buildCoachInput(db, user, 14) : Promise.resolve(null),
    intent === 'check_in'
      ? Promise.resolve([])
      : db
          .select({ id: habits.id, name: habits.name })
          .from(habits)
          .where(and(eq(habits.userId, user.id), isNull(habits.archivedAt)))
          .limit(10),
  ]);

  // 2. Check-in digest cache: reuse cached review if user's 14-day stats haven't changed.
  const checkInCacheKey =
    intent === 'check_in' && cache && !memory.enabled
      ? JSON.stringify({
          characterVersion: CHARACTER_VERSION,
          brainVersion: BRAIN_VERSION,
          userId: user.id,
          today,
          checkInInput,
          message,
          history: history.slice(-20),
          profile: {
            firstName,
            primaryMode: user.primaryMode,
            useCases: user.useCases,
            timezone: user.timezone,
            weekStartsOn: user.weekStartsOn,
            wakeTime: user.wakeTime,
            sleepTime: user.sleepTime,
            tier: normalizedTier,
          },
        })
      : null;

  if (checkInCacheKey && cache) {
    const storedReply = await cache.get<ModelDoveReply>('checkin_digest', checkInCacheKey);
    const cachedReply = storedReply
      ? applyTurnJudgment(guardScheduleConsistency(storedReply), turnGuide)
      : null;
    if (cachedReply) {
      await costTracker?.recordUsage({
        userId: user.id,
        task: 'dove_check_in',
        model: 'cache',
        slotName: 'cache',
        promptTokens: 0,
        completionTokens: 0,
        cached: true,
      });
      const cards = await enrichDoveCards(cachedReply.cards, videoLookup);
      return {
        response_plan: createResponsePlan(cachedReply),
        bubble_mood: cachedReply.bubble_mood,
        cards,
        quick_replies: cachedReply.quick_replies,
        actions: [],
        history: [
          ...history,
          { role: 'user', content: message },
          { role: 'assistant', content: serializeReplyForHistory(cachedReply) },
        ],
        routing: {
          thinkingMode,
          complexity: 'low',
          model: 'cache',
          slotName: 'cache',
          lane: 'low',
          cached: true,
        },
      };
    }
  }

  const hasHabits = intent === 'check_in' ? checkInInput !== null : activeHabits.length > 0;

  const tools = createAssistantTools(db, user);
  const toolProfile = toolProfileFor(message);
  const allToolDefinitions = selectToolsForProfile(
    [
      ...tools.definitions,
      RUN_MARKET_TEST_TOOL,
      LOOKUP_LIVE_INFO_TOOL,
      DRAFT_WORKOUT_SCHEDULE_TOOL,
    ],
    toolProfile,
  );
  const actions: AssistantAction[] = [];
  let marketTestReport: MarketTestReport | undefined;

  // Build compact executive snapshot so Dove always reasons with live user metrics.
  let executiveContext:
    | {
        wakeTime: string;
        sleepTime: string;
        tier: string;
        todayCompleted: number;
        todayTotal: number;
        consistencyScore7d: number | null;
        topStreak: { name: string; streak: number } | null;
        conflictCount: number;
      }
    | undefined;
  if (
    hasHabits &&
    (intent === 'check_in' ||
      /\b(?:habits?|routines?|progress|streaks?|consisten\w*|schedule|calendar|completed|check.?in)\b/i.test(
        message +
          ' ' +
          history
            .slice(-2)
            .map((t) => t.content)
            .join(' '),
      ))
  ) {
    try {
      const report = (await tools.execute('get_consistency_report', { days: 7 })).data as {
        consistencyScore7d?: number;
        todayCompleted?: number;
        todayTotal?: number;
        conflictsToday?: string[];
        topHabit?: { name: string; currentStreak: number } | null;
      };
      executiveContext = {
        wakeTime: user.wakeTime ?? '06:30',
        sleepTime: user.sleepTime ?? '22:30',
        tier: user.subscriptionTier,
        todayCompleted: report.todayCompleted ?? 0,
        todayTotal: report.todayTotal ?? 0,
        consistencyScore7d:
          typeof report.consistencyScore7d === 'number' ? report.consistencyScore7d : null,
        topStreak: report.topHabit
          ? { name: report.topHabit.name, streak: report.topHabit.currentStreak }
          : null,
        conflictCount: report.conflictsToday?.length ?? 0,
      };
    } catch {
      executiveContext = undefined;
    }
  }
  let complexity = classifyChatComplexity({
    message,
    historyCount: history.length,
    intent,
    thinkingMode,
  });
  if (normalizedTier === 'free') {
    complexity = 'low';
  }
  let userSoftThrottled = deepCapped;
  if (costTracker && thinkingMode !== 'deep') {
    try {
      const tokenSoftThrottled = await costTracker.isUserSoftThrottled(user.id, normalizedTier);
      userSoftThrottled = userSoftThrottled || tokenSoftThrottled;
      if (tokenSoftThrottled) {
        if (complexity === 'high') complexity = 'medium';
        else if (complexity === 'medium') complexity = 'low';
      }
    } catch {
      // ignore telemetry check errors
    }
  }

  const power = aiPowerFor(normalizedTier, complexity, thinkingMode);
  const task = intent === 'check_in' ? 'dove_check_in' : 'dove_chat';
  const meta: AiCallMeta = {
    requiresJson: true,
    reasoningEffort: power.reasoningEffort,
    task,
    activity: resolveDoveActivity(task, message),
    complexity,
    thinkingMode,
    escalateOnLowConfidence: thinkingMode !== 'fast',
    tier: normalizedTier,
    userId: user.id,
  };

  const tokenCap = power.outputTokens;
  const recentHistory = selectConversationContext(
    history,
    message,
    complexity,
    thinkingMode,
    normalizedTier,
  ).turns;
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content:
        buildDovePrompt({
          today,
          weekday: dayOfWeek(today),
          weekStartsOn: user.weekStartsOn,
          firstName,
          hasHabits,
          habitNames: activeHabits.map((h) => h.name),
          primaryMode: user.primaryMode,
          toolProfile,
          useCases: user.useCases,
          executiveContext,
        }) +
        `\n\n${CONNECTOR_SAFETY_PROMPT}\n\n${turnGuidePrompt(turnGuide)}\n\n${timeReasoningContext(message)}\n\n${memoryContext(memory)}`,
    },
    ...(intent === 'check_in'
      ? [
          {
            role: 'system' as const,
            content: checkInInput
              ? `14-day stats: ${JSON.stringify(checkInInput)}`
              : 'User has no active habits yet. Welcome them and offer a starter roadmap.',
          },
        ]
      : []),
    ...recentHistory.map((turn): ChatMessage => ({ role: turn.role, content: turn.content })),
    { role: 'user', content: message },
  ];

  let lastRouting: AiRoutingInfo = {
    thinkingMode,
    complexity,
    model: ai.model,
    downgraded: userSoftThrottled,
  };

  const finish = async (rawReply: ModelDoveReply): Promise<AssistantReply> => {
    const normalized = applyTurnJudgment(
      guardScheduleConsistency(normalizeDoveReply(rawReply)),
      turnGuide,
    );
    if (checkInCacheKey && cache) {
      await cache.set('checkin_digest', checkInCacheKey, normalized, CHECKIN_CACHE_TTL_MS);
    }
    const cards = await enrichDoveCards(normalized.cards, videoLookup);
    onTextDelta?.(JSON.stringify(normalized));
    return {
      response_plan: createResponsePlan(normalized),
      bubble_mood: normalized.bubble_mood,
      cards,
      quick_replies: normalized.quick_replies,
      actions,
      history: [
        ...history,
        { role: 'user', content: message },
        { role: 'assistant', content: serializeReplyForHistory(normalized) },
      ],
      ...(marketTestReport ? { marketTest: marketTestReport } : {}),
      routing: lastRouting,
    };
  };

  const toolCallResults = new Map<string, string>();
  let mutatingToolDone = false;
  let pinnedSlotName: string | undefined;

  const describeToolStage = (toolName: string, rawArgs: string): AssistantStageEvent => {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawArgs) as Record<string, unknown>;
    } catch {
      // ignore parse failure
    }
    switch (toolName) {
      case 'create_habit':
        return {
          stage: 'adding_feature',
          label: 'Adding habit to your tracker…',
          detail: typeof parsed.name === 'string' ? parsed.name : undefined,
        };
      case 'update_habit':
      case 'reschedule_habit':
        return {
          stage: 'updating_schedule',
          label: 'Updating your schedule…',
          detail: typeof parsed.name === 'string' ? parsed.name : undefined,
        };
      case 'draft_workout_schedule':
        return {
          stage: 'creating_schedule',
          label: 'Creating 7-day workout schedule…',
          detail: typeof parsed.goal === 'string' ? parsed.goal : 'Balancing muscles & recovery',
        };
      case 'run_market_test':
        return {
          stage: 'simulating_market',
          label: 'Simulating 100 customer personas…',
          detail:
            typeof parsed.productPitch === 'string' ? parsed.productPitch.slice(0, 70) : undefined,
        };
      case 'lookup_live_info':
        return {
          stage: 'fetching_live',
          label: 'Checking live web data…',
          detail: typeof parsed.query === 'string' ? parsed.query : undefined,
        };
      case 'get_consistency_report':
      case 'list_habits':
        return {
          stage: 'checking_schedule',
          label: 'Checking your habits & schedule…',
        };
      default:
        return {
          stage: 'adding_feature',
          label: `Running ${toolName.replace(/_/g, ' ')}…`,
        };
    }
  };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    // Check-ins already have full 14-day stats in context, so skip tools and force single-pass JSON.
    // Once mutating actions (like create_habit or draft_workout_schedule) succeed, ask directly
    // for the final Dove JSON summary instead of letting another round re-call creation tools.
    const includeTools =
      intent !== 'check_in' && !mutatingToolDone && allToolDefinitions.length > 0;
    // Two-stage cost optimization: in Auto mode, intermediate tool-dispatch rounds
    // step down one complexity notch (unless already low) before final synthesis.
    const roundMeta: AiCallMeta =
      includeTools &&
      toolProfile === 'full' &&
      thinkingMode === 'auto' &&
      round === 0 &&
      complexity === 'high'
        ? {
            ...meta,
            complexity: 'medium',
            reasoningEffort: 'low',
            task: 'dove_tool_dispatch',
            preferredSlotName: pinnedSlotName,
          }
        : { ...meta, preferredSlotName: pinnedSlotName };

    if (!includeTools && mutatingToolDone) {
      onStage?.({
        stage: 'crafting_plan',
        label: 'Building your personalized Dove plan…',
        model: lastRouting.model,
      });
    }

    const result = await ai.chat({
      messages,
      ...(includeTools ? { tools: allToolDefinitions } : {}),
      maxTokens: tokenCap,
      meta: roundMeta,
      // Buffer until finish(): provisional speech cannot bypass final checks.
    });
    if (result.routing) {
      lastRouting = {
        ...result.routing,
        downgraded: result.routing.downgraded || userSoftThrottled,
      };
      if (!pinnedSlotName && result.routing.slotName) {
        pinnedSlotName = result.routing.slotName;
      }
    }
    messages.push({
      role: 'assistant',
      content: result.message.content,
      ...(result.message.toolCalls.length > 0 && { tool_calls: result.message.toolCalls }),
    });

    if (result.message.toolCalls.length === 0) {
      const direct = tryParseDoveReply(result.message.content);
      if (direct) return finish(direct);

      onStage?.({
        stage: 'crafting_plan',
        label: 'Formatting your Dove cards…',
        model: lastRouting.model,
      });
      try {
        const formatted = await ai.generateObject({
          name: 'dove_reply',
          schema: modelDoveReplySchema,
          maxTokens: tokenCap,
          meta: { ...meta, preferredSlotName: pinnedSlotName },
          messages: [
            ...messages,
            {
              role: 'user',
              content:
                'Format the preceding answer as the required Dove JSON object. Preserve substantive answer text and items; do not add facts, new advice, claimed actions or permissions. Every card needs a nonempty string title/body; only items, video_query and action_label may be null. Use only the listed enum values; phrase_expressions contains expression labels, not sentences. Use [] for no suggested replies.',
            },
          ],
        });
        return finish(formatted);
      } catch (err) {
        const rescued = coercePlainTextToDoveReply(result.message.content);
        if (rescued) return finish(rescued);
        throw err;
      }
    }

    const advertisedNames = new Set(
      includeTools ? allToolDefinitions.map((d) => d.function.name) : [],
    );
    for (const call of result.message.toolCalls) {
      // Model-generated names are not authority. Enforce exactly this round's
      // advertised tool boundary even if an upstream ignores tools being absent.
      if (!advertisedNames.has(call.function.name)) {
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({
            error:
              'This tool was not advertised for this round. No action was executed. Answer within the available capabilities or explain the limitation.',
          }),
        });
        continue;
      }
      const dedupeSignature = `${call.function.name}::${call.function.arguments.trim()}`;
      const priorResult = toolCallResults.get(dedupeSignature);
      if (priorResult !== undefined) {
        // Suppression is not success: preserve the actual earlier error/result.
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({
            duplicate_suppressed: true,
            previous_result: JSON.parse(priorResult),
          }),
        });
        continue;
      }
      onStage?.({
        ...describeToolStage(call.function.name, call.function.arguments),
        model: lastRouting.model,
      });

      let content: string;
      try {
        if (call.function.name === 'lookup_live_info') {
          const parsedArgs = lookupLiveInfoArgsSchema.safeParse(
            parseArguments(call.function.arguments),
          );
          if (!parsedArgs.success) {
            throw new ToolError(
              parsedArgs.error.issues.map((i) => i.message).join('; ') ||
                'Invalid query for live lookup.',
            );
          }

          const live = await lookupLiveInfo({
            query: parsedArgs.data.query,
            kind: parsedArgs.data.kind ?? 'auto',
            cache,
          });
          actions.push({
            tool: 'lookup_live_info',
            summary: `Checked live ${live.kind} data for "${live.query}"`,
          });
          content = JSON.stringify(live);
        } else if (call.function.name === 'run_market_test') {
          try {
            assertCanRunCustomerTest(user);
            await onBeforeMarketTest?.();
          } catch (err) {
            throw new ToolError(
              err instanceof Error
                ? err.message
                : '100-Customer Market Test requires Plus or Ultra (or Business mode).',
            );
          }
          const parsedArgs = runMarketTestArgsSchema.safeParse(
            parseArguments(call.function.arguments),
          );
          if (!parsedArgs.success) {
            throw new ToolError(
              parsedArgs.error.issues.map((i) => i.message).join('; ') ||
                'Invalid product pitch for market test.',
            );
          }

          const sim = await simulateMarketPersonas({
            ai,
            pitch: parsedArgs.data.productPitch,
            catalog: parsedArgs.data.catalog ?? undefined,
            targetMarket: parsedArgs.data.targetMarket ?? undefined,
            currency: parsedArgs.data.currency ?? undefined,
            tier: user.subscriptionTier,
            userId: user.id,
            cache,
            costTracker,
          });

          marketTestReport = {
            productPitch: parsedArgs.data.productPitch,
            stats: sim.stats,
            topPositiveFeedback: sim.topPositiveFeedback,
            topReasonsNotToBuy: sim.topReasonsNotToBuy,
            personas: sim.personas,
            simulationDepth: sim.simulationDepth,
          };

          const likelyPct = Math.round((sim.stats.wouldBuy / Math.max(1, sim.stats.tested)) * 100);
          const maybePct = Math.round((sim.stats.maybe / Math.max(1, sim.stats.tested)) * 100);
          const noPct = Math.round((sim.stats.wouldNot / Math.max(1, sim.stats.tested)) * 100);

          actions.push({
            tool: 'run_market_test',
            summary: `${sim.simulationDepth.depthLabel} across ${sim.stats.tested} customers: ${likelyPct}% likely to buy, ${maybePct}% maybe, ${noPct}% unlikely`,
          });
          mutatingToolDone = true;

          content = JSON.stringify({
            productPitch: parsedArgs.data.productPitch,
            stats: sim.stats,
            simulationDepth: sim.simulationDepth,
            percentages: { likelyToBuy: likelyPct, maybe: maybePct, unlikelyToBuy: noPct },
            topPositiveFeedback: sim.topPositiveFeedback,
            topReasonsNotToBuy: sim.topReasonsNotToBuy,
          });
        } else if (call.function.name === 'draft_workout_schedule') {
          const parsedArgs = draftWorkoutScheduleArgsSchema.safeParse(
            parseArguments(call.function.arguments),
          );
          if (!parsedArgs.success) {
            throw new ToolError(
              parsedArgs.error.issues.map((i) => i.message).join('; ') ||
                'Invalid workout schedule request.',
            );
          }

          const drafted = await draftWorkoutSchedule({
            ai,
            user,
            input: {
              goal: parsedArgs.data.goal,
              fitnessLevel: parsedArgs.data.fitnessLevel ?? 'beginner',
              equipment: parsedArgs.data.equipment ?? 'bodyweight',
              daysPerWeek: parsedArgs.data.daysPerWeek ?? 5,
              focusBodyParts: parsedArgs.data.focusBodyParts ?? undefined,
            },
          });

          const now = new Date().toISOString();
          const planId = randomUUID();
          await db
            .update(workoutPlans)
            .set({ active: false, updatedAt: now })
            .where(and(eq(workoutPlans.userId, user.id), eq(workoutPlans.active, true)));
          await db.insert(workoutPlans).values({
            id: planId,
            userId: user.id,
            title: drafted.title,
            goal: parsedArgs.data.goal,
            fitnessLevel: parsedArgs.data.fitnessLevel ?? 'beginner',
            equipment: parsedArgs.data.equipment ?? 'bodyweight',
            daysPerWeek: parsedArgs.data.daysPerWeek ?? 5,
            scheduleJson: JSON.stringify(drafted.schedule),
            coachNotes: drafted.coachNotes,
            active: true,
            createdAt: now,
            updatedAt: now,
          });

          actions.push({
            tool: 'draft_workout_schedule',
            summary: `Drafted and saved 7-day workout schedule "${drafted.title}"`,
          });
          mutatingToolDone = true;

          content = JSON.stringify({
            planId,
            title: drafted.title,
            coachNotes: drafted.coachNotes,
            days: drafted.schedule.map((d) => ({
              day: d.dayLabel,
              isRestDay: d.isRestDay,
              focus: d.focusTitle,
              targetBodyParts: d.targetBodyParts,
              exercises: d.exercises.map((e) => ({
                name: e.name,
                muscles: e.musclesTargeted,
                prescription:
                  e.type === 'timed'
                    ? `${e.sets} x ${e.durationSeconds}s`
                    : `${e.sets} x ${e.reps} reps`,
                howTo: e.instructions[0],
              })),
            })),
          });
        } else {
          const outcome = await tools.execute(
            call.function.name,
            parseArguments(call.function.arguments),
          );
          actions.push({ tool: call.function.name, summary: outcome.summary });
          content = JSON.stringify(outcome.data);
          if (MUTATING_ASSISTANT_TOOLS.has(call.function.name)) {
            mutatingToolDone = true;
          }
        }
      } catch (error) {
        content = JSON.stringify({
          error: error instanceof Error ? error.message : 'The tool failed.',
        });
      }
      toolCallResults.set(dedupeSignature, content);
      messages.push({ role: 'tool', tool_call_id: call.id, content });
    }
  }

  onStage?.({
    stage: 'crafting_plan',
    label: 'Polishing your final Dove plan…',
    model: lastRouting.model,
  });
  const closing = await ai.generateObject({
    name: 'dove_reply',
    schema: modelDoveReplySchema,
    maxTokens: tokenCap,
    meta: { ...meta, preferredSlotName: pinnedSlotName },
    messages: [
      ...messages,
      {
        role: 'user',
        content:
          'Reply now with the Dove JSON object. Answer the actual request. Distinguish suggestions, pending review, attempted actions, errors and successful tool results. Claim completion only for what a successful tool result explicitly confirms. If the outcome is unknown, say so and do not advise blindly repeating an external action. Do not invent a success summary simply because the tool loop ended.',
      },
    ],
  });
  return finish(closing);
}
