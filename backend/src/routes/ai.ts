import { codeReply } from '../lib/codeReplies.js';
import { buildLocalReply } from '../integrations/ai/cost-control.js';
import { createPeriodCounter } from '../lib/period-counter.js';
import { createBoundedSse } from '../lib/bounded-sse.js';
import { createAiAdmission } from '../integrations/ai/admission.js';
import { randomUUID } from 'node:crypto';
import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import { streamSSE } from 'hono/streaming';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { habits, type HabitRow } from '../db/schema.js';
import { runAssistant, type AssistantReply } from '../integrations/ai/assistant.js';
import {
  createSpokenDeltaExtractor,
  replyToSpokenText,
  splitSentences,
} from '../integrations/ai/speech.js';
import type { AiCache, CostTracker } from '../integrations/ai/cost-control.js';
import { DOVE_CHECKLIST_PROMPT } from '../integrations/ai/dove.js';
import { HABIT_PARSER_PROMPT, HABIT_SUGGESTER_PROMPT } from '../integrations/ai/prompts.js';
import {
  habitSuggestionsSchema,
  parsedHabitsSchema,
  toHabitProposal,
} from '../integrations/ai/proposals.js';
import { createAiRateLimiter } from '../integrations/ai/rate-limit.js';
import { interviewSimulatedPersona, runCustomerTest } from '../integrations/ai/simulation.js';
import type { AiClient } from '../integrations/ai/types.js';
import { createVideoLookup, type VideoLookup } from '../integrations/ai/videos.js';
import { todayInTimezone } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { getFleetTierCounts, TIER_RANK, XKRIRO_FREE_MODELS } from '../integrations/ai/fleet.js';
import {
  assertCanCreateHabits,
  assertCanRunCustomerTest,
  getPlan,
  normalizeTier,
  resolveEffectiveTierAndBonuses,
} from '../lib/subscriptions.js';
import { createRequireAuth } from '../middleware/auth.js';
import { errorResponse, jsonContent } from '../openapi.js';
import {
  aiFleetResponseSchema,
  aiStatusSchema,
  aiUsageResponseSchema,
  chatRequestSchema,
  chatResponseSchema,
  checklistHabitsRequestSchema,
  checklistHabitsResponseSchema,
  customerInterviewRequestSchema,
  customerInterviewResponseSchema,
  customerTestRequestSchema,
  customerTestResponseSchema,
  parseHabitsRequestSchema,
  parseHabitsResponseSchema,
  suggestionsRequestSchema,
  suggestionsResponseSchema,
} from '../schemas/ai.js';
import { createHabitSchema } from '../schemas/habits.js';
import { buildStats, toHabitResponse, toScheduleColumns } from '../services/habits.js';
import type { AppBindings } from '../types.js';

const TAGS = ['AI'];
const MAX_CONCURRENT_SSE_STREAMS = 200;
/** Rough spoken duration, used to give the client a playback schedule. */
function estimateSpeechMs(sentence: string): number {
  const words = sentence.split(/\s+/).filter(Boolean).length;
  return Math.round((words / 2.6) * 1000); // ~156 wpm
}

let activeSseStreams = 0;

const aiErrors = {
  400: errorResponse('The request was invalid'),
  401: errorResponse('Missing, invalid or expired credentials'),
  429: errorResponse('The user has made too many AI requests'),
  502: errorResponse('The AI service returned an error or an unusable response'),
  503: errorResponse('AI is not configured, or the AI service is unavailable'),
} as const;

const statusRoute = createRoute({
  method: 'get',
  path: '/status',
  tags: TAGS,
  summary: 'Is AI available?',
  description: 'Lets a client hide AI features when the server has no API key.',
  security: [{ bearerAuth: [] }],
  responses: {
    200: { description: 'AI availability', ...jsonContent(aiStatusSchema) },
    401: aiErrors[401],
  },
});

const usageRoute = createRoute({
  method: 'get',
  path: '/usage',
  tags: TAGS,
  summary: 'AI spend, token usage, and cost-savings telemetry',
  description:
    'Reports daily user token usage, monthly spend vs budget cap, soft-throttle status, and $0 local/cache hits.',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Current usage and savings metrics',
      ...jsonContent(aiUsageResponseSchema),
    },
    401: aiErrors[401],
  },
});

const fleetRoute = createRoute({
  method: 'get',
  path: '/fleet',
  tags: TAGS,
  summary: 'Tier-allocated AI model fleet and activity mapping',
  description:
    'Returns the 38-model free fleet breakdown across tiers and which specialized models are unlocked for the signed-in user.',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Tier model pool and activity mapping',
      ...jsonContent(aiFleetResponseSchema),
    },
    401: aiErrors[401],
  },
});

const parseHabitsRoute = createRoute({
  method: 'post',
  path: '/habits/from-text',
  tags: TAGS,
  summary: 'Turn plain English into habits',
  description:
    'Reads a description such as "run Mon, Wed and Fri, and read every night" and returns habits with the right schedules, ready to create. Nothing is saved. Only the text you send is shared with the AI service.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(parseHabitsRequestSchema) } },
  responses: {
    200: { description: 'The habits the AI understood', ...jsonContent(parseHabitsResponseSchema) },
    ...aiErrors,
  },
});

const suggestionsRoute = createRoute({
  method: 'post',
  path: '/habits/suggestions',
  tags: TAGS,
  summary: 'Suggest habits for a goal',
  description:
    'Returns habits that would help with a goal, each with a reason. Nothing is saved. Only the goal you send is shared with the AI service.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(suggestionsRequestSchema) } },
  responses: {
    200: { description: 'Suggested habits', ...jsonContent(suggestionsResponseSchema) },
    ...aiErrors,
  },
});

const checklistHabitsRoute = createRoute({
  method: 'post',
  path: '/habits/from-checklist',
  tags: TAGS,
  summary: "Save Dove's checklist items as habits",
  description:
    'Turns items from a Dove task_checklist card into real habits with schedules and saves them to the tracker.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(checklistHabitsRequestSchema) } },
  responses: {
    200: { description: 'The habits created', ...jsonContent(checklistHabitsResponseSchema) },
    ...aiErrors,
  },
});

const chatRoute = createRoute({
  method: 'post',
  path: '/chat',
  tags: TAGS,
  summary: 'Chat with Dove',
  description:
    'Dove answers with typed cards and quick replies, and can act on the user\'s habits: list, create, update and delete them, and log or undo check-ins. Use `intent: "check_in"` for a progress review.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(chatRequestSchema) } },
  responses: {
    200: {
      description: "Dove's structured card reply and what changed",
      ...jsonContent(chatResponseSchema),
    },
    ...aiErrors,
  },
});

const customerTestRoute = createRoute({
  method: 'post',
  path: '/customer-test',
  tags: TAGS,
  summary: 'Run a 100-persona customer stress-test',
  description:
    "Evaluates a product pitch (and optional catalog) across 100 diverse fictional customer personas and returns aggregate stats, individual reactions, and Dove's insight breakdown.",
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(customerTestRequestSchema) } },
  responses: {
    200: {
      description: '100-persona simulation results and Dove summary',
      ...jsonContent(customerTestResponseSchema),
    },
    ...aiErrors,
  },
});

const customerInterviewRoute = createRoute({
  method: 'post',
  path: '/customer-test/interview',
  tags: TAGS,
  summary: 'Interview any simulated buyer 1-on-1 (Mirofish-style Mom Test)',
  description:
    'Runs a 1-on-1 in-character interview with one of the 100 simulated buyer personas so founders can probe objections, pricing triggers, and current workarounds.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(customerInterviewRequestSchema) } },
  responses: {
    200: {
      description: 'In-character buyer interview reply',
      ...jsonContent(customerInterviewResponseSchema),
    },
    ...aiErrors,
  },
});

/**
 * @param ai  the AI client, or null when no API key is configured
 * @param limits  per-user request budgets; defaults to the server's settings
 */
export function createAiRoutes({
  db,
  ai,
  limits = {},
  youtubeApiKey = config.videos.youtubeApiKey,
  videoLookup,
  cache,
  costTracker,
  onChatReply,
}: {
  db: AppDatabase;
  ai: AiClient | null;
  limits?: { perMinute?: number; perDay?: number; simulationPerDay?: number };
  youtubeApiKey?: string;
  videoLookup?: VideoLookup;
  cache?: AiCache;
  costTracker?: CostTracker;
  onChatReply?: (reply: AssistantReply) => void;
}) {
  const perMinute = limits.perMinute ?? config.ai.rateLimitPerMinute;
  const perDay = limits.perDay ?? config.ai.dailyLimit;
  const simulationPerDay = limits.simulationPerDay ?? config.ai.simulationDailyLimit;
  const cacheTtlMs = config.ai.cacheTtlHours * 60 * 60 * 1000;

  const app = new OpenAPIHono<AppBindings>();
  const limiter = createAiRateLimiter({ perMinute, perDay });
  const simulationLimiter = createAiRateLimiter({ perMinute, perDay: simulationPerDay });
  const monthlySimulationCounts = createPeriodCounter(65 * 86_400_000);
  const lookup = videoLookup ?? createVideoLookup(youtubeApiKey);
  const admission = createAiAdmission(8);
  const requestLeases = new WeakMap<Request, { release: () => void; deferred: boolean }>();

  app.use('*', createRequireAuth(db));

  const requireAi = (): AiClient => {
    if (!ai) {
      throw new AppError(
        503,
        'AI_NOT_CONFIGURED',
        'AI features are not configured on this server. Set AI_API_KEY to enable them.',
      );
    }
    return ai;
  };

  app.openapi(statusRoute, (c) =>
    c.json(
      {
        configured: ai !== null,
        model: ai?.model ?? null,
        videoSearch: Boolean(youtubeApiKey || videoLookup),
      },
      200,
    ),
  );

  app.openapi(usageRoute, async (c) => {
    const user = c.get('user');
    if (!costTracker) {
      return c.json(
        {
          userDailyTokensUsed: 0,
          userDailyTokenLimit: config.ai.userDailyTokenLimit,
          userSoftThrottled: false,
          monthlySpentUsd: 0,
          monthlyBudgetUsd: config.ai.monthlyBudgetUsd,
          budgetStatus: 'healthy' as const,
          callsThisMonth: 0,
          cachedHits: 0,
          localZeroCostHits: 0,
          byLane: [],
        },
        200,
      );
    }
    const summary = await costTracker.getUsageSummary(user.id, user.subscriptionTier);
    return c.json(summary, 200);
  });

  app.openapi(fleetRoute, (c) => {
    const user = c.get('user');
    const currentTier = normalizeTier(user.subscriptionTier);
    const unlockedModels = XKRIRO_FREE_MODELS.filter(
      (m) => TIER_RANK[m.minTier] <= TIER_RANK[currentTier],
    ).map((m) => ({
      model: m.model,
      label: m.label,
      minTier: m.minTier,
      complexity: m.complexity,
      activities: m.activities,
      supportsTools: m.supportsTools,
      supportsJson: m.supportsJson,
    }));
    return c.json(
      {
        configured: ai !== null,
        currentTier,
        totalCatalogModels: XKRIRO_FREE_MODELS.length,
        tierPoolCounts: getFleetTierCounts(),
        unlockedModels,
      },
      200,
    );
  });

  // Pure social/help turns work without AI credentials, admission, paid quota,
  // token budget checks, or provider voice prewarm. Auth + schema validation
  // still apply. Never reuse the broader legacy local mutation handlers here.
  app.use('*', async (c, next) => {
    const chatPath = c.req.path.endsWith('/chat'), ssePath = c.req.path.endsWith('/chat/stream');
    if (c.req.method === 'POST' && (chatPath || ssePath)) {
      const parsed = chatRequestSchema.safeParse(await c.req.raw.clone().json().catch(() => null));
      if (parsed.success && parsed.data.intent === 'chat') {
        const local = codeReply(parsed.data.message);
        if (local) {
          const reply = buildLocalReply({
            bubble_mood: 'encouraging',
            cards: [{ type: 'dove_message', title: 'Dove', body: local.text, items: null, video_query: null, action_label: null }],
            quick_replies: [],
          }, [], parsed.data.history.slice(-18), parsed.data.message);
          reply.routing = { thinkingMode: parsed.data.thinkingMode, complexity: 'low', model: 'local', slotName: 'local-zero-cost', lane: 'low', localZeroCost: true };
          c.header('Cache-Control', 'no-store');
          c.header('X-Dove-Response-Source', 'code');
          // Deliberately no onChatReply: that callback can prewarm provider TTS.
          if (ssePath) return streamSSE(c, async (stream) => {
            await stream.writeSSE({ event: 'result', data: JSON.stringify(reply) });
          });
          return c.json(reply, 200);
        }
      }
    }
    await next();
  });

  // Every route below spends money when it calls the AI, so each user gets a
  // tier-aware budget, token cap, and in-flight admission held until actual completion (also for SSE).
  app.use('*', async (c, next) => {
    if (!ai) {
      await next();
      return;
    }

    const user = c.get('user');
    // Atomic admission before DB/quota awaits; disconnected work still counts.
    const lease = { release: admission.acquire(user.id), deferred: false };
    requestLeases.set(c.req.raw, lease);
    try {
      const bonuses = await resolveEffectiveTierAndBonuses(db, user);
      const effectiveUser = { ...user, subscriptionTier: bonuses.effectiveTier };

      const enforceCustomerTestQuota = (targetUser: typeof user) => {
        if (bonuses.extraMarketTests <= 0) {
          assertCanRunCustomerTest(targetUser);
        }
        const targetPlan = getPlan(targetUser.subscriptionTier, targetUser.primaryMode);
        const monthlyCap = targetPlan.limits.customerTestMonthlyLimit;
        if (monthlyCap !== null && bonuses.extraMarketTests <= 0) {
          const monthKey = `${targetUser.id}:${new Date().toISOString().slice(0, 7)}`;
          if (!monthlySimulationCounts.take(monthKey, monthlyCap)) {
            throw new AppError(
              403,
              'PLAN_LIMIT_REACHED',
              `Your ${targetPlan.name} plan includes ${monthlyCap} Market Test${monthlyCap === 1 ? '' : 's'} per month. Upgrade to Plus (2/day) or Ultra (15/day) for daily simulations.`,
            );
          }
        }
        simulationLimiter.consume(targetUser.id, {
          perDay:
            limits.simulationPerDay ??
            Math.max(targetPlan.limits.customerTestDailyLimit, bonuses.extraMarketTests),
        });
      };

      const plan = getPlan(effectiveUser.subscriptionTier, effectiveUser.primaryMode);
      if (c.req.path.endsWith('/customer-test')) {
        enforceCustomerTestQuota(effectiveUser);
      } else {
        limiter.consume(effectiveUser.id, {
          perDay: limits.perDay ?? plan.limits.aiDailyLimit,
        });
      }
      await costTracker?.assertUserWithinTokenBudget(
        effectiveUser.id,
        effectiveUser.subscriptionTier,
      );
      await next();
    } finally {
      // SSE response creation is not worker completion. Its worker owns release.
      if (!lease.deferred) lease.release();
    }
  });

  app.openapi(parseHabitsRoute, async (c) => {
    const client = requireAi();
    const user = c.get('user');
    const { text } = c.req.valid('json');
    const cacheKey = text.trim().toLowerCase();

    const cached = await cache?.get<{
      habits: ReturnType<typeof toHabitProposal>[];
      notes: string | null;
    }>('parse_habits', cacheKey);
    if (cached) {
      await costTracker?.recordUsage({
        userId: user.id,
        task: 'parse_habits',
        model: 'cache',
        slotName: 'cache',
        promptTokens: 0,
        completionTokens: 0,
        cached: true,
      });
      return c.json(cached, 200);
    }

    const result = await client.generateObject({
      name: 'parsed_habits',
      schema: parsedHabitsSchema,
      maxTokens: 350,
      meta: {
        task: 'parse_habits',
        activity: 'parse_habits',
        complexity: 'low',
        tier: user.subscriptionTier,
        userId: user.id,
      },
      messages: [
        { role: 'system', content: HABIT_PARSER_PROMPT },
        { role: 'user', content: text },
      ],
    });

    const payload = { habits: result.habits.map(toHabitProposal), notes: result.notes };
    await cache?.set('parse_habits', cacheKey, payload, cacheTtlMs);
    return c.json(payload, 200);
  });

  app.openapi(suggestionsRoute, async (c) => {
    const client = requireAi();
    const user = c.get('user');
    const { goal, count } = c.req.valid('json');
    const cacheKey = `${goal.trim().toLowerCase()}::${count}`;

    const cached = await cache?.get<{ suggestions: ReturnType<typeof toHabitProposal>[] }>(
      'habit_suggestions',
      cacheKey,
    );
    if (cached) {
      await costTracker?.recordUsage({
        userId: user.id,
        task: 'habit_suggestions',
        model: 'cache',
        slotName: 'cache',
        promptTokens: 0,
        completionTokens: 0,
        cached: true,
      });
      return c.json(cached, 200);
    }

    const result = await client.generateObject({
      name: 'habit_suggestions',
      schema: habitSuggestionsSchema,
      maxTokens: 550,
      meta: {
        task: 'habit_suggestions',
        activity: 'suggest_habits',
        complexity: 'medium',
        tier: user.subscriptionTier,
        userId: user.id,
      },
      messages: [
        { role: 'system', content: HABIT_SUGGESTER_PROMPT },
        { role: 'user', content: `Goal: ${goal}\nNumber of suggestions: ${count}` },
      ],
    });

    const payload = { suggestions: result.suggestions.slice(0, count).map(toHabitProposal) };
    await cache?.set('habit_suggestions', cacheKey, payload, cacheTtlMs);
    return c.json(payload, 200);
  });

  app.openapi(checklistHabitsRoute, async (c) => {
    const client = requireAi();
    const user = c.get('user');
    const { items } = c.req.valid('json');
    await assertCanCreateHabits(db, user, Math.min(items.length, 10));

    const result = await client.generateObject({
      name: 'checklist_habits',
      schema: parsedHabitsSchema,
      maxTokens: 450,
      meta: {
        task: 'checklist_habits',
        activity: 'checklist_habits',
        complexity: 'low',
        tier: user.subscriptionTier,
        userId: user.id,
      },
      messages: [
        { role: 'system', content: DOVE_CHECKLIST_PROMPT },
        { role: 'user', content: JSON.stringify({ items }) },
      ],
    });

    const proposals = result.habits.map(toHabitProposal);
    const toCreate =
      proposals.length > 0
        ? proposals
        : items.map((item) => ({
            name: item.slice(0, 80),
            description: null,
            icon: null,
            color: null,
            schedule: { type: 'daily' as const },
            startTime: null,
            durationMinutes: null,
            timeOfDay: null,
            energyLevel: null,
            targetValue: null,
            targetUnit: null,
            minimumLabel: null,
            reason: null,
          }));

    const planned = toCreate.slice(0, 10);
    await assertCanCreateHabits(db, user, planned.length);

    const now = new Date().toISOString();
    const today = todayInTimezone(user.timezone);

    const rows = await db.transaction(async (tx) => {
      const inserted: HabitRow[] = [];
      for (const proposal of planned) {
        const parsed = createHabitSchema.safeParse({
          name: proposal.name,
          description: proposal.description ?? undefined,
          icon: proposal.icon ?? undefined,
          color: proposal.color ?? undefined,
          schedule: proposal.schedule,
        });
        if (!parsed.success) continue;

        const row: HabitRow = {
          id: randomUUID(),
          userId: user.id,
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          color: parsed.data.color ?? null,
          icon: parsed.data.icon ?? null,
          ...toScheduleColumns(parsed.data.schedule),
          startDate: parsed.data.startDate ?? null,
          endDate: parsed.data.endDate ?? null,
          startTime: parsed.data.startTime ?? proposal.startTime ?? null,
          durationMinutes: parsed.data.durationMinutes ?? proposal.durationMinutes ?? null,
          timeOfDay: parsed.data.timeOfDay ?? proposal.timeOfDay ?? null,
          energyLevel: parsed.data.energyLevel ?? proposal.energyLevel ?? null,
          stackedAfterHabitId: null,
          targetValue: parsed.data.targetValue ?? proposal.targetValue ?? null,
          targetUnit: parsed.data.targetUnit ?? proposal.targetUnit ?? null,
          minimumLabel: parsed.data.minimumLabel ?? proposal.minimumLabel ?? null,
          reminderTime: parsed.data.reminderTime ?? null,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        await tx.insert(habits).values(row);
        inserted.push(row);
      }
      return inserted;
    });

    return c.json(
      {
        habits: rows.map((row) => ({
          ...toHabitResponse(row),
          stats: buildStats(row, [], today, user),
        })),
      },
      200,
    );
  });

  app.openapi(chatRoute, async (c) => {
    const client = requireAi();
    const rawUser = c.get('user');
    const bonuses = await resolveEffectiveTierAndBonuses(db, rawUser);
    const effectiveTier =
      bonuses.extraDeepTurns > 0 && bonuses.effectiveTier === 'free'
        ? 'mid'
        : bonuses.effectiveTier;
    const user = { ...rawUser, subscriptionTier: effectiveTier };
    const { message, history, intent, thinkingMode } = c.req.valid('json');

    const assistantStarted = performance.now();
    const result = await runAssistant({
      ai: client,
      db,
      user,
      message,
      history,
      intent,
      thinkingMode,
      videoLookup: lookup,
      cache,
      costTracker,
      onBeforeMarketTest: () => {
        const userPlan = getPlan(user.subscriptionTier, user.primaryMode);
        const monthlyCap = userPlan.limits.customerTestMonthlyLimit;
        if (monthlyCap !== null && bonuses.extraMarketTests <= 0) {
          const monthKey = `${user.id}:${new Date().toISOString().slice(0, 7)}`;
          if (!monthlySimulationCounts.take(monthKey, monthlyCap)) {
            throw new AppError(
              403,
              'PLAN_LIMIT_REACHED',
              `Your ${userPlan.name} plan includes ${monthlyCap} Market Test${monthlyCap === 1 ? '' : 's'} per month. Upgrade to Plus (2/day) or Ultra (15/day) for daily simulations.`,
            );
          }
        }
        simulationLimiter.consume(user.id, {
          perDay:
            limits.simulationPerDay ??
            Math.max(userPlan.limits.customerTestDailyLimit, bonuses.extraMarketTests),
        });
      },
    });
    c.header('Server-Timing', `assistant;dur=${(performance.now() - assistantStarted).toFixed(1)}`);
    onChatReply?.(result);
    return c.json(result, 200);
  });

  app.post('/chat/stream', async (c) => {
    const client = requireAi();
    const rawUser = c.get('user');
    const bonuses = await resolveEffectiveTierAndBonuses(db, rawUser);
    const effectiveTier =
      bonuses.extraDeepTurns > 0 && bonuses.effectiveTier === 'free'
        ? 'mid'
        : bonuses.effectiveTier;
    const user = { ...rawUser, subscriptionTier: effectiveTier };
    const rawBody = await c.req.json().catch(() => null);
    const parsed = chatRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues.map((i) => i.message).join('; ') || 'Invalid chat request.',
      );
    }

    const { message, history, intent, thinkingMode } = parsed.data;
    const beforeMarketTest = () => {
      const userPlan = getPlan(user.subscriptionTier, user.primaryMode);
      const monthlyCap = userPlan.limits.customerTestMonthlyLimit;
      if (monthlyCap !== null && bonuses.extraMarketTests <= 0) {
        const monthKey = `${user.id}:${new Date().toISOString().slice(0, 7)}`;
        if (!monthlySimulationCounts.take(monthKey, monthlyCap)) {
          throw new AppError(
            403,
            'PLAN_LIMIT_REACHED',
            `Your ${userPlan.name} plan includes ${monthlyCap} Market Test${monthlyCap === 1 ? '' : 's'} per month. Upgrade to Plus (2/day) or Ultra (15/day) for daily simulations.`,
          );
        }
      }
      simulationLimiter.consume(user.id, {
        perDay:
          limits.simulationPerDay ??
          Math.max(userPlan.limits.customerTestDailyLimit, bonuses.extraMarketTests),
      });
    };

    if (activeSseStreams >= MAX_CONCURRENT_SSE_STREAMS) {
      throw new AppError(
        503,
        'AI_STREAM_BUSY',
        'Dove live stream capacity is temporarily full. Please retry in a few seconds.',
      );
    }

    activeSseStreams += 1;
    const response = streamSSE(c, async (stream) => {
      let closed = false;
      const output = createBoundedSse(stream);
      const onAbort = () => {
        closed = true;
        output.stop();
      };
      stream.onAbort(onAbort);
      c.req.raw.signal?.addEventListener('abort', onAbort, { once: true });
      const keepAlive = setInterval(() => {
        if (!closed) {
          output.optional({ event: 'ping', data: '{}' });
        }
      }, 7_000);

      try {
        if (!closed) {
          output.optional({
            event: 'stage',
            data: JSON.stringify({
              stage: 'connected',
              label:
                thinkingMode === 'fast'
                  ? 'Fast-lane active · generating instant Dove reply…'
                  : 'Connected · assembling your Dove context…',
            }),
          });
        }
        // Sentence events remain provisional. Clients must wait for checked
        // final output; bounded progress events are never speech authorization.
        const extractor = createSpokenDeltaExtractor();
        let sentenceIndex = 0;
        let hearingOffsetMs = 0;
        const emitSentences = (sentences: string[]) => {
          for (const sentence of sentences) {
            if (closed) return;
            output.optional({
              event: 'sentence',
              data: JSON.stringify({
                text: sentence,
                index: sentenceIndex,
                offsetMs: hearingOffsetMs,
                timing: 'estimate_only',
                provisional: true,
              }),
            });
            sentenceIndex += 1;
            hearingOffsetMs += estimateSpeechMs(sentence);
          }
        };

        const result = await runAssistant({
          ai: client,
          db,
          user,
          message,
          history,
          intent,
          thinkingMode,
          videoLookup: lookup,
          cache,
          costTracker,
          onBeforeMarketTest: beforeMarketTest,
          onStage: (stage) => {
            if (!closed) {
              output.optional({ event: 'stage', data: JSON.stringify(stage) });
            }
          },
          onTextDelta: (delta) => emitSentences(extractor.push(delta)),
        });
        onChatReply?.(result);
        if (!closed)
          await output.required({
            event: 'performance_plan',
            data: JSON.stringify(result.response_plan),
          });
        // Flush anything the extractor held back, then — if streaming produced
        // no usable sentences at all (provider fell back to buffered, or the
        // reply was assembled from cards rather than streamed text) — emit the
        // whole reply so the client always has something to read out.
        if (!closed) {
          emitSentences(extractor.flush());
          if (sentenceIndex === 0) {
            emitSentences(splitSentences(replyToSpokenText(result.cards ?? [])));
          }
        }
        if (!closed) {
          await output.required({ event: 'result', data: JSON.stringify(result) });
        }
      } catch (err) {
        if (!closed) {
          const status = err instanceof AppError ? err.status : 500;
          const code = err instanceof AppError ? err.code : 'AI_ERROR';
          const msg =
            err instanceof AppError
              ? err.message
              : 'Something went wrong while thinking. Please try again.';
          await output.required({
            event: 'error',
            data: JSON.stringify({ status, code, message: msg }),
          });
        }
      } finally {
        closed = true;
        activeSseStreams = Math.max(0, activeSseStreams - 1);
        c.req.raw.signal?.removeEventListener('abort', onAbort);
        clearInterval(keepAlive);
        requestLeases.get(c.req.raw)?.release();
      }
    });
    const lease = requestLeases.get(c.req.raw);
    if (lease) lease.deferred = true;
    return response;
  });

  app.openapi(customerTestRoute, async (c) => {
    const client = requireAi();
    const user = c.get('user');
    const bonuses = await resolveEffectiveTierAndBonuses(db, user);
    const effectiveUser = { ...user, subscriptionTier: bonuses.effectiveTier };
    if (bonuses.extraMarketTests <= 0) {
      assertCanRunCustomerTest(effectiveUser);
    }
    const { pitch, catalog, targetMarket, currency } = c.req.valid('json');

    const result = await runCustomerTest({
      ai: client,
      pitch,
      catalog,
      targetMarket,
      currency,
      videoLookup: lookup,
      tier: effectiveUser.subscriptionTier,
      userId: user.id,
      cache,
      costTracker,
    });
    return c.json(result, 200);
  });

  app.openapi(customerInterviewRoute, async (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');
    const bonuses = await resolveEffectiveTierAndBonuses(db, user);
    const result = await interviewSimulatedPersona({
      ai,
      pitch: body.pitch,
      question: body.question,
      persona: body.persona,
      history: body.history,
      tier: bonuses.effectiveTier,
      userId: user.id,
    });
    return c.json(result, 200);
  });

  return app;
}
