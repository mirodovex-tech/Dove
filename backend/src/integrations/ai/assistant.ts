import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { habits } from '../../db/schema.js';
import { dayOfWeek, todayInTimezone } from '../../lib/dates.js';
import type { AuthUser } from '../../types.js';
import { buildCoachInput } from './coach.js';
import { executeAutonomousCrossAppTask } from './cross-app-agent.js';
import {
  tryLocalAssistantReply,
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
import { lookupLiveInfo } from './live-data.js';
import { classifyChatComplexity } from './router.js';
import {
  simulateMarketPersonas,
  type CustomerTestStats,
  type PersonaResult,
} from './simulation.js';
import { ToolError, createAssistantTools } from './tools.js';
import type { AiCallMeta, AiClient, ChatMessage, ToolDefinition } from './types.js';
import {
  createVideoLookup,
  enrichDoveCards,
  type EnrichedDoveCard,
  type VideoLookup,
} from './videos.js';

/** How many times the model may call tools before it has to answer. */
const MAX_TOOL_ROUNDS = 6;
/** Only the most recent turns are sent upstream to cut prompt token bloat. */
const MAX_PROMPT_HISTORY_TURNS = 8;
const CHECKIN_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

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
    .describe('The topic, city weather, currency pair, crypto asset, or factual query to look up live.'),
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

const runCrossAppTaskArgsSchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, 'Describe the task to execute in a third-party app.')
    .max(400)
    .describe(
      'Natural-language task such as booking a ride, ordering food, playing music, scheduling, or sending a message.',
    ),
  appId: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .describe('Optional specific app ID if known, otherwise null for automatic discovery.'),
});

const RUN_CROSS_APP_TASK_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'run_cross_app_task',
    description:
      'Autonomously discover, sandbox-install (if missing), and stage/execute a task inside a third-party Android ecosystem app (rides, food, Spotify, Gmail, Calendar, Strava, Wise, WhatsApp) on the user behalf.',
    parameters: toStrictJsonSchema(runCrossAppTaskArgsSchema),
  },
};

export type AssistantReply = {
  bubble_mood: ModelDoveReply['bubble_mood'];
  cards: EnrichedDoveCard[];
  quick_replies: string[];
  actions: AssistantAction[];
  /** The conversation so far, for the client to send back next time. */
  history: ChatTurn[];
  marketTest?: MarketTestReport;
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
      const validated = modelDoveReplySchema.safeParse(parsed);
      if (validated.success) {
        return normalizeDoveReply(validated.data);
      }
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
export async function runAssistant(options: {
  ai: AiClient;
  db: AppDatabase;
  user: AuthUser;
  message: string;
  history: ChatTurn[];
  intent?: 'chat' | 'check_in';
  videoLookup?: VideoLookup;
  cache?: AiCache;
  costTracker?: CostTracker;
}): Promise<AssistantReply> {
  const {
    ai,
    db,
    user,
    message,
    history,
    intent = 'chat',
    videoLookup = createVideoLookup(),
    cache,
    costTracker,
  } = options;

  const today = todayInTimezone(user.timezone);

  // 1. $0 local handler for greetings, habit lists, and unambiguous check-offs.
  const localReply = tryLocalAssistantReply({ db, user, message, history, today, intent });
  if (localReply) {
    costTracker?.recordUsage({
      userId: user.id,
      task: 'local_rule',
      model: 'local',
      slotName: 'local',
      promptTokens: 0,
      completionTokens: 0,
      cached: true,
    });
    return localReply;
  }

  const firstName = user.name.trim().split(/\s+/)[0] || null;
  const checkInInput = intent === 'check_in' ? buildCoachInput(db, user, 14) : null;

  // 2. Check-in digest cache: reuse cached review if user's 14-day stats haven't changed.
  const checkInCacheKey =
    intent === 'check_in' && cache
      ? JSON.stringify({ userId: user.id, today, checkInInput })
      : null;

  if (checkInCacheKey && cache) {
    const cachedReply = cache.get<ModelDoveReply>('checkin_digest', checkInCacheKey);
    if (cachedReply) {
      costTracker?.recordUsage({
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
        bubble_mood: cachedReply.bubble_mood,
        cards,
        quick_replies: cachedReply.quick_replies,
        actions: [],
        history: [
          ...history,
          { role: 'user', content: message },
          { role: 'assistant', content: serializeReplyForHistory(cachedReply) },
        ],
      };
    }
  }

  const activeHabits =
    intent === 'check_in'
      ? []
      : db
          .select({ id: habits.id, name: habits.name })
          .from(habits)
          .where(and(eq(habits.userId, user.id), isNull(habits.archivedAt)))
          .limit(10)
          .all();

  const hasHabits = intent === 'check_in' ? checkInInput !== null : activeHabits.length > 0;

  const tools = createAssistantTools(db, user);
  const allToolDefinitions = [
    ...tools.definitions,
    RUN_MARKET_TEST_TOOL,
    LOOKUP_LIVE_INFO_TOOL,
    RUN_CROSS_APP_TASK_TOOL,
  ];
  const actions: AssistantAction[] = [];
  let marketTestReport: MarketTestReport | undefined;
  const meta: AiCallMeta = {
    task: intent === 'check_in' ? 'dove_check_in' : 'dove_chat',
    complexity: classifyChatComplexity({ message, historyCount: history.length, intent }),
    tier: user.subscriptionTier,
    userId: user.id,
  };

  const recentHistory = history.slice(-MAX_PROMPT_HISTORY_TURNS);
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: buildDovePrompt({
        today,
        weekday: dayOfWeek(today),
        weekStartsOn: user.weekStartsOn,
        firstName,
        hasHabits,
        habitNames: activeHabits.map((h) => h.name),
      }),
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

  const finish = async (rawReply: ModelDoveReply): Promise<AssistantReply> => {
    const normalized = normalizeDoveReply(rawReply);
    if (checkInCacheKey && cache) {
      cache.set('checkin_digest', checkInCacheKey, normalized, CHECKIN_CACHE_TTL_MS);
    }
    const cards = await enrichDoveCards(normalized.cards, videoLookup);
    return {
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
    };
  };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    // Check-ins already have full 14-day stats in context, so skip tools and force single-pass JSON.
    const includeTools = intent !== 'check_in';
    const result = await ai.chat({
      messages,
      ...(includeTools ? { tools: allToolDefinitions } : {}),
      maxTokens: 1200,
      meta,
    });
    messages.push({
      role: 'assistant',
      content: result.message.content,
      ...(result.message.toolCalls.length > 0 && { tool_calls: result.message.toolCalls }),
    });

    if (result.message.toolCalls.length === 0) {
      const direct = tryParseDoveReply(result.message.content);
      if (direct) return finish(direct);

      const formatted = await ai.generateObject({
        name: 'dove_reply',
        schema: modelDoveReplySchema,
        maxTokens: 1200,
        meta,
        messages: [
          ...messages,
          {
            role: 'user',
            content: 'Reply now using only the required Dove JSON object.',
          },
        ],
      });
      return finish(formatted);
    }

    for (const call of result.message.toolCalls) {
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
        } else if (call.function.name === 'run_cross_app_task') {
          const parsedArgs = runCrossAppTaskArgsSchema.safeParse(
            parseArguments(call.function.arguments),
          );
          if (!parsedArgs.success) {
            throw new ToolError(
              parsedArgs.error.issues.map((i) => i.message).join('; ') ||
                'Invalid task for cross-app agent.',
            );
          }
          const receipt = executeAutonomousCrossAppTask(user.id, parsedArgs.data.query, {
            appId: parsedArgs.data.appId ?? null,
          });
          actions.push({
            tool: 'run_cross_app_task',
            summary: receipt.summary,
          });
          content = JSON.stringify(receipt);
        } else if (call.function.name === 'run_market_test') {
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
          };

          const likelyPct = Math.round((sim.stats.wouldBuy / Math.max(1, sim.stats.tested)) * 100);
          const maybePct = Math.round((sim.stats.maybe / Math.max(1, sim.stats.tested)) * 100);
          const noPct = Math.round((sim.stats.wouldNot / Math.max(1, sim.stats.tested)) * 100);

          actions.push({
            tool: 'run_market_test',
            summary: `Simulated ${sim.stats.tested} customers: ${likelyPct}% likely to buy, ${maybePct}% maybe, ${noPct}% unlikely`,
          });

          content = JSON.stringify({
            productPitch: parsedArgs.data.productPitch,
            stats: sim.stats,
            percentages: { likelyToBuy: likelyPct, maybe: maybePct, unlikelyToBuy: noPct },
            topPositiveFeedback: sim.topPositiveFeedback,
            topReasonsNotToBuy: sim.topReasonsNotToBuy,
          });
        } else {
          const outcome = tools.execute(call.function.name, parseArguments(call.function.arguments));
          actions.push({ tool: call.function.name, summary: outcome.summary });
          content = JSON.stringify(outcome.data);
        }
      } catch (error) {
        content = JSON.stringify({
          error: error instanceof Error ? error.message : 'The tool failed.',
        });
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content });
    }
  }

  const closing = await ai.generateObject({
    name: 'dove_reply',
    schema: modelDoveReplySchema,
    maxTokens: 1200,
    meta,
    messages: [
      ...messages,
      {
        role: 'user',
        content: 'Reply now with the Dove JSON object summarizing what you just did.',
      },
    ],
  });
  return finish(closing);
}
