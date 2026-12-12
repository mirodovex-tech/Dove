import { DOVE_EXPRESSIONS } from '../integrations/ai/persona.js';
import { z } from '@hono/zod-openapi';
import { sanitizeText } from '../lib/sanitize.js';
import { habitWithStatsSchema, scheduleSchema } from './habits.js';

export const CARD_TYPES = [
  'dove_message',
  'quote_banner',
  'task_checklist',
  'video_card',
  'action_draft',
  'insight_stat',
] as const;

export const BUBBLE_MOODS = ['encouraging', 'focused', 'celebratory'] as const;

export const videoResultSchema = z
  .object({
    title: z.string().nullable(),
    channel: z.string().nullable(),
    url: z.string(),
    thumbnailUrl: z.string().nullable(),
    isDirectVideo: z.boolean(),
  })
  .openapi('VideoResult');

/** One card in a reply from Dove. Optional fields are `null` when not used. */
export const doveCardSchema = z
  .object({
    type: z.enum(CARD_TYPES),
    title: z.string(),
    body: z.string(),
    items: z.array(z.string()).nullable(),
    video_query: z.string().nullable(),
    action_label: z.string().nullable(),
    video: videoResultSchema.nullable().optional(),
  })
  .openapi('DoveCard');

/** The reply format Dove answers in. See `src/integrations/ai/dove.ts`. */
export const doveReplySchema = z
  .object({
    bubble_mood: z.enum(BUBBLE_MOODS),
    cards: z.array(doveCardSchema).min(1).max(4),
    quick_replies: z.array(z.string()).min(2).max(3),
  })
  .openapi('DoveReply');

export const chatTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(8000),
});

export const THINKING_MODES = ['auto', 'fast', 'deep'] as const;

export const chatRequestSchema = z
  .object({
    message: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(1, 'Type a message').max(2000)),
    history: z
      .array(chatTurnSchema)
      .max(20)
      .default([])
      .openapi({
        description:
          'Earlier messages, oldest first. Send back the `history` from the previous reply, keeping only the most recent 20 turns.',
      }),
    intent: z
      .enum(['chat', 'check_in'])
      .default('chat')
      .openapi({ description: "`check_in` asks Dove to review the user's recent progress." }),
    thinkingMode: z
      .enum(THINKING_MODES)
      .default('auto')
      .openapi({
        description:
          "`auto` dynamically picks cheap/fast vs strong models; `fast` forces low-cost fast models; `deep` unlocks stronger reasoning models.",
      }),
  })
  .openapi('ChatRequest');

export const customerTestStatsSchema = z.object({
  tested: z.number().int(),
  wouldBuy: z.number().int(),
  maybe: z.number().int(),
  wouldNot: z.number().int(),
  averageInterest: z.number(),
  currency: z.string(),
  typicalPrice: z.number().nullable(),
  priceLow: z.number().nullable(),
  priceHigh: z.number().nullable(),
});

export const personaResultSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  age: z.number().int(),
  role: z.string(),
  income: z.string(),
  location: z.string(),
  context: z.string(),
  interest: z.number().int().min(1).max(5),
  wouldBuy: z.enum(['yes', 'maybe', 'no']),
  maxPrice: z.number().nullable(),
  liked: z.string(),
  objection: z.string(),
});

export const day1StressRoundSchema = z.object({
  round: z.number().int(),
  label: z.string(),
  focus: z.string(),
  wouldBuy: z.number().int(),
  maybe: z.number().int(),
  wouldNot: z.number().int(),
  averageInterest: z.number(),
  typicalPrice: z.number().nullable(),
  deltaBuyers: z.number().int(),
  insight: z.string(),
});

export const simulatedMarketDaySchema = z.object({
  day: z.number().int(),
  title: z.string(),
  subtitle: z.string(),
  passesRun: z.number().int(),
  wouldBuy: z.number().int(),
  maybe: z.number().int(),
  wouldNot: z.number().int(),
  averageInterest: z.number(),
  typicalPrice: z.number().nullable(),
  retentionRatePct: z.number().nullable(),
  keySignal: z.string(),
});

export const simulationDepthReportSchema = z.object({
  tier: z.enum(['free', 'mid', 'plus', 'ultra']),
  depthLabel: z.string(),
  daysSimulated: z.number().int(),
  day1Passes: z.number().int(),
  isPremiumMultiDay: z.boolean(),
  day1Rounds: z.array(day1StressRoundSchema),
  days: z.array(simulatedMarketDaySchema),
  convergenceDeltaPct: z.number().int(),
  day3RetentionPct: z.number().nullable(),
  verdict: z.string(),
});

export const marketTestReportSchema = z
  .object({
    productPitch: z.string(),
    stats: customerTestStatsSchema,
    topPositiveFeedback: z.array(z.string()),
    topReasonsNotToBuy: z.array(z.string()),
    personas: z.array(personaResultSchema),
    simulationDepth: simulationDepthReportSchema.optional(),
  })
  .openapi('MarketTestReport');

export const aiRoutingSchema = z
  .object({
    thinkingMode: z.enum(THINKING_MODES),
    complexity: z.enum(['low', 'medium', 'high']),
    model: z.string(),
    slotName: z.string().optional(),
    lane: z.enum(['low', 'medium', 'high']).optional(),
    escalated: z.boolean().optional(),
    downgraded: z.boolean().optional(),
    cached: z.boolean().optional(),
    localZeroCost: z.boolean().optional(),
  })
  .openapi('AiRoutingInfo');


export const responsePlanSchema = z.object({
  version: z.literal(1), characterVersion: z.string(),
  mode: z.enum(['conversational', 'focused']), expression: z.enum(DOVE_EXPRESSIONS), restingExpression: z.enum(DOVE_EXPRESSIONS),
  voice: z.object({ style: z.enum(['gentle', 'bright', 'amused', 'firm', 'warm']), laugh: z.enum(['none', 'amused']) }),
  utterances: z.array(z.object({ id: z.string(), text: z.string(), expression: z.enum(DOVE_EXPRESSIONS), voiceStyle: z.enum(['gentle', 'bright', 'amused', 'firm', 'warm']), laugh: z.enum(['none', 'amused']) })),
  timing: z.literal('awaiting_audio_alignment'),
});

export const chatResponseSchema = doveReplySchema
  .extend({
    response_plan: responsePlanSchema,
    actions: z
      .array(z.object({ tool: z.string(), summary: z.string() }))
      .openapi({ description: "What Dove changed in the user's habits, in the order it happened." }),
    history: z.array(chatTurnSchema),
    marketTest: marketTestReportSchema.optional(),
    routing: aiRoutingSchema.optional(),
  })
  .openapi('ChatResponse');

export const habitProposalSchema = z
  .object({
    name: z.string(),
    description: z.string().nullable(),
    icon: z.string().nullable(),
    color: z.string().nullable(),
    schedule: scheduleSchema,
    startTime: z.string().nullable().optional(),
    durationMinutes: z.number().int().nullable().optional(),
    timeOfDay: z.enum(['morning', 'afternoon', 'evening', 'anytime']).nullable().optional(),
    energyLevel: z.enum(['low', 'medium', 'deep']).nullable().optional(),
    targetValue: z.number().int().nullable().optional(),
    targetUnit: z.string().nullable().optional(),
    minimumLabel: z.string().nullable().optional(),
    reason: z.string().nullable(),
  })
  .openapi('HabitProposal');

export const parseHabitsRequestSchema = z
  .object({
    text: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(1, 'Describe what you want to do').max(1000))
      .openapi({ example: 'Run on Monday, Wednesday and Friday, and read 20 pages every night' }),
  })
  .openapi('ParseHabitsRequest');

export const parseHabitsResponseSchema = z
  .object({
    habits: z.array(habitProposalSchema),
    notes: z.string().nullable(),
  })
  .openapi('ParseHabitsResponse');

export const suggestionsRequestSchema = z
  .object({
    goal: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(1, 'Describe your goal').max(500))
      .openapi({ example: 'Sleep better' }),
    count: z.number().int().min(1).max(8).default(4),
  })
  .openapi('SuggestionsRequest');

export const suggestionsResponseSchema = z
  .object({
    suggestions: z.array(habitProposalSchema),
  })
  .openapi('SuggestionsResponse');

export const checklistHabitsRequestSchema = z
  .object({
    items: z
      .array(z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(200)))
      .min(1, 'The checklist is empty')
      .max(10)
      .openapi({ example: ['Read 10 pages before bed', 'Stretch for 5 minutes'] }),
  })
  .openapi('ChecklistHabitsRequest');

export const checklistHabitsResponseSchema = z
  .object({ habits: z.array(habitWithStatsSchema) })
  .openapi('ChecklistHabitsResponse');

export const customerTestRequestSchema = z
  .object({
    pitch: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(10, 'Describe your product or idea in a sentence or two').max(4000))
      .openapi({ example: 'A monthly box of single-origin espresso beans, roasted to order.' }),
    catalog: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().max(6000))
      .optional()
      .openapi({ description: 'Optional product list (for example rows from a CSV), as plain text.' }),
    targetMarket: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().max(120))
      .optional()
      .openapi({ example: 'Ndola & Lusaka, Zambia' }),
    currency: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().max(10))
      .optional()
      .openapi({ example: 'ZMW' }),
  })
  .openapi('CustomerTestRequest');

export const customerTestResponseSchema = doveReplySchema
  .extend({
    stats: customerTestStatsSchema,
    topPositiveFeedback: z.array(z.string()),
    topReasonsNotToBuy: z.array(z.string()),
    personas: z.array(personaResultSchema),
    simulationDepth: simulationDepthReportSchema.optional(),
  })
  .openapi('CustomerTestResponse');

export const customerInterviewRequestSchema = z
  .object({
    pitch: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(3).max(4000))
      .optional(),
    question: z
      .string()
      .trim()
      .transform(sanitizeText)
      .pipe(z.string().min(2, 'Ask a question').max(600)),
    persona: z.object({
      id: z.union([z.number(), z.string()]),
      name: z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(100)),
      age: z.number().int().min(13).max(110),
      role: z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(140)),
      income: z.string().trim().transform(sanitizeText).pipe(z.string().max(60)).optional(),
      location: z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(120)),
      wouldBuy: z.enum(['yes', 'maybe', 'no']),
      interest: z.number().int().min(1).max(5),
      maxPrice: z.number().nullable(),
      currency: z.string().trim().max(10).optional(),
      liked: z.string().trim().transform(sanitizeText).pipe(z.string().max(400)),
      objection: z.string().trim().transform(sanitizeText).pipe(z.string().max(400)),
    }),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'buyer']),
          text: z.string().trim().transform(sanitizeText).pipe(z.string().min(1).max(800)),
        }),
      )
      .max(10)
      .optional(),
  })
  .openapi('CustomerInterviewRequest');

export const customerInterviewResponseSchema = z
  .object({
    personaName: z.string(),
    reply: z.string(),
    followUpSuggestions: z.array(z.string()),
    mode: z.enum(['ai', 'grounded']),
  })
  .openapi('CustomerInterviewResponse');

export const aiStatusSchema = z
  .object({
    configured: z.boolean(),
    model: z.string().nullable(),
    videoSearch: z.boolean().openapi({ description: 'True when video cards can show real videos.' }),
  })
  .openapi('AiStatus');

export const aiFleetResponseSchema = z
  .object({
    configured: z.boolean(),
    currentTier: z.enum(['free', 'mid', 'plus', 'ultra']),
    totalCatalogModels: z.number().int(),
    tierPoolCounts: z.object({
      free: z.number().int(),
      mid: z.number().int(),
      plus: z.number().int(),
      ultra: z.number().int(),
    }),
    unlockedModels: z.array(
      z.object({
        model: z.string(),
        label: z.string(),
        minTier: z.enum(['free', 'mid', 'plus', 'ultra']),
        complexity: z.enum(['low', 'medium', 'high']),
        activities: z.array(z.string()),
        supportsTools: z.boolean(),
        supportsJson: z.boolean(),
      }),
    ),
  })
  .openapi('AiFleetResponse');

export const aiUsageResponseSchema = z
  .object({
    userDailyTokensUsed: z.number().int(),
    userDailyTokenLimit: z.number().int(),
    userSoftThrottled: z.boolean(),
    monthlySpentUsd: z.number(),
    monthlyBudgetUsd: z.number(),
    budgetStatus: z.enum(['healthy', 'soft_throttle', 'cheap_only']),
    callsThisMonth: z.number().int(),
    cachedHits: z.number().int(),
    localZeroCostHits: z.number().int(),
    byLane: z.array(
      z.object({
        slotName: z.string(),
        model: z.string(),
        calls: z.number().int(),
        tokens: z.number().int(),
        microUsd: z.number().int(),
      }),
    ),
  })
  .openapi('AiUsageResponse');
