import type { AiSlotConfig } from '../../config.js';
import type { SubscriptionTierId } from '../../lib/subscriptions.js';
import type { AiComplexity } from './types.js';

export type DoveAiActivity =
  | 'chat_fast'
  | 'parse_habits'
  | 'suggest_habits'
  | 'checklist_habits'
  | 'check_in'
  | 'coach_review'
  | 'dream_critique'
  | 'dream_schedule'
  | 'draft_workout_schedule'
  | 'customer_test_batch'
  | 'customer_test_summary'
  | 'translate'
  | 'code_productivity'
  | 'vision'
  | 'omni'
  | 'business_strategy'
  | 'deep_reasoning';

export type FreeModelSpec = {
  model: string;
  label: string;
  minTier: SubscriptionTierId;
  complexity: AiComplexity;
  activities: DoveAiActivity[];
  supportsTools: boolean;
  supportsJson: boolean;
  reasoningHeavy: boolean;
  priority: number;
};

/**
 * Complete 38-model free AI fleet allocated across Dove's 4 subscription tiers
 * and specialized by activity so every model has an automatic role, fast failover,
 * and efficient round-robin rotation.
 *
 * Tier pool totals (cumulative):
 * - Free  (Starter):      14 fast models
 * - Mid   (Essential):    23 smart models (+9)
 * - Plus  (Value Pro):    31 specialized models (+8)
 * - Ultra (Maximum Cap):  38 flagship & deep-reasoning models (+7)
 */
export const XKRIRO_FREE_MODELS: ReadonlyArray<FreeModelSpec> = [
  // ── FREE TIER (14 fast starter models) ──────────────────────────────────
  {
    model: 'qwen/qwen3.7-flash:free',
    label: 'Qwen3.7 Flash',
    minTier: 'free',
    complexity: 'low',
    activities: ['chat_fast', 'parse_habits', 'checklist_habits'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 1,
  },
  {
    model: 'qwen/qwen3.5-flash:free',
    label: 'Qwen3.5 Flash',
    minTier: 'free',
    complexity: 'low',
    activities: ['chat_fast', 'parse_habits'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 2,
  },
  {
    model: 'qwen/qwen3.6-27b:free',
    label: 'Qwen3.6 27B',
    minTier: 'free',
    complexity: 'low',
    activities: ['suggest_habits', 'checklist_habits'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 3,
  },
  {
    model: 'qwen/qwen3.6-35b-a3b:free',
    label: 'Qwen3.6 35B A3B',
    minTier: 'free',
    complexity: 'low',
    activities: ['checklist_habits', 'suggest_habits'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 4,
  },
  {
    model: 'qwen/qwen3-omni-flash:free',
    label: 'Qwen3 Omni Flash',
    minTier: 'free',
    complexity: 'low',
    activities: ['omni', 'chat_fast'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 5,
  },
  {
    model: 'sensenova/sensenova-6.8-flash-lite',
    label: 'SenseNova 6.8 Flash-Lite',
    minTier: 'free',
    complexity: 'low',
    activities: ['chat_fast', 'parse_habits'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 6,
  },
  {
    model: 'cohere/command-r7b-12-2024',
    label: 'Command R7B',
    minTier: 'free',
    complexity: 'low',
    activities: ['parse_habits', 'checklist_habits'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 7,
  },
  {
    model: 'cohere/command-r-08-2024',
    label: 'Command R',
    minTier: 'free',
    complexity: 'low',
    activities: ['suggest_habits', 'chat_fast'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 8,
  },
  {
    model: 'cohere/tiny-aya-global',
    label: 'Tiny Aya Global',
    minTier: 'free',
    complexity: 'low',
    activities: ['translate', 'parse_habits'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 9,
  },
  {
    model: 'cohere/tiny-aya-earth',
    label: 'Tiny Aya Earth',
    minTier: 'free',
    complexity: 'low',
    activities: ['translate'],
    supportsTools: true,
    supportsJson: false,
    reasoningHeavy: false,
    priority: 10,
  },
  {
    model: 'cohere/tiny-aya-fire',
    label: 'Tiny Aya Fire',
    minTier: 'free',
    complexity: 'low',
    activities: ['translate'],
    supportsTools: true,
    supportsJson: false,
    reasoningHeavy: false,
    priority: 11,
  },
  {
    model: 'cohere/tiny-aya-water',
    label: 'Tiny Aya Water',
    minTier: 'free',
    complexity: 'low',
    activities: ['translate'],
    supportsTools: true,
    supportsJson: false,
    reasoningHeavy: false,
    priority: 12,
  },
  {
    model: 'cohere/aya-expanse-32b',
    label: 'Aya Expanse 32B',
    minTier: 'free',
    complexity: 'low',
    activities: ['translate'],
    supportsTools: false,
    supportsJson: false,
    reasoningHeavy: false,
    priority: 13,
  },
  {
    model: 'cohere/north-small-translate',
    label: 'North Small Translate',
    minTier: 'free',
    complexity: 'low',
    activities: ['translate'],
    supportsTools: false,
    supportsJson: false,
    reasoningHeavy: false,
    priority: 14,
  },

  // ── MID TIER (+9 smart coaching & review models = 23 total) ──────────────
  {
    model: 'qwen/qwen3.7-plus:free',
    label: 'Qwen3.7 Plus',
    minTier: 'mid',
    complexity: 'medium',
    activities: ['check_in', 'coach_review', 'suggest_habits', 'chat_fast'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 1,
  },
  {
    model: 'qwen/qwen3.6-plus:free',
    label: 'Qwen3.6 Plus',
    minTier: 'mid',
    complexity: 'medium',
    activities: ['check_in', 'coach_review', 'dream_critique'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 2,
  },
  {
    model: 'qwen/qwen3.5-plus:free',
    label: 'Qwen3.5 Plus',
    minTier: 'mid',
    complexity: 'medium',
    activities: ['coach_review', 'check_in', 'dream_critique'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 3,
  },
  {
    model: 'qwen/qwen-plus-2025-07-28:free',
    label: 'Qwen Plus 0728',
    minTier: 'mid',
    complexity: 'medium',
    activities: ['dream_critique', 'suggest_habits'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 4,
  },
  {
    model: 'qwen/qwen3.5-omni-flash:free',
    label: 'Qwen3.5 Omni Flash',
    minTier: 'mid',
    complexity: 'medium',
    activities: ['omni', 'check_in'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 5,
  },
  {
    model: 'cohere/command-a',
    label: 'Command A',
    minTier: 'mid',
    complexity: 'medium',
    activities: ['dream_critique', 'coach_review'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 6,
  },
  {
    model: 'cohere/command-r-plus-08-2024',
    label: 'Command R+',
    minTier: 'mid',
    complexity: 'medium',
    activities: ['dream_critique', 'check_in'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 7,
  },
  {
    model: 'cohere/command-a-translate',
    label: 'Command A Translate',
    minTier: 'mid',
    complexity: 'medium',
    activities: ['translate'],
    supportsTools: true,
    supportsJson: false,
    reasoningHeavy: false,
    priority: 8,
  },
  {
    model: 'cohere/aya-vision-32b',
    label: 'Aya Vision 32B',
    minTier: 'mid',
    complexity: 'medium',
    activities: ['vision'],
    supportsTools: false,
    supportsJson: false,
    reasoningHeavy: false,
    priority: 9,
  },

  // ── PLUS TIER (+8 specialized workout, simulation & code models = 31 total) ─
  {
    model: 'qwen/qwen3.8-omni-flash:free',
    label: 'Qwen3.8 Omni Flash',
    minTier: 'plus',
    complexity: 'medium',
    activities: ['draft_workout_schedule', 'omni', 'vision', 'chat_fast'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 1,
  },
  {
    model: 'qwen/qwen3.5-omni-plus:free',
    label: 'Qwen3.5 Omni Plus',
    minTier: 'plus',
    complexity: 'medium',
    activities: ['draft_workout_schedule', 'omni'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 2,
  },
  {
    model: 'qwen/qwen3.6-max-preview:free',
    label: 'Qwen3.6 Max Preview',
    minTier: 'plus',
    complexity: 'medium',
    activities: ['customer_test_batch', 'business_strategy'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 3,
  },
  {
    model: 'qwen/qwen3.5-397b-a17b:free',
    label: 'Qwen3.5 397B A17B',
    minTier: 'plus',
    complexity: 'medium',
    activities: ['customer_test_batch', 'draft_workout_schedule'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 4,
  },
  {
    model: 'qwen/qwen3-coder-plus:free',
    label: 'Qwen3 Coder Plus',
    minTier: 'plus',
    complexity: 'medium',
    activities: ['code_productivity'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 5,
  },
  {
    model: 'qwen/qwen3-vl-plus:free',
    label: 'Qwen3 VL Plus',
    minTier: 'plus',
    complexity: 'medium',
    activities: ['vision', 'draft_workout_schedule'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 6,
  },
  {
    model: 'cohere/north-mini-code',
    label: 'North Mini Code',
    minTier: 'plus',
    complexity: 'medium',
    activities: ['code_productivity'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 7,
  },
  {
    model: 'cohere/command-a-vision',
    label: 'Command A Vision',
    minTier: 'plus',
    complexity: 'medium',
    activities: ['vision'],
    supportsTools: false,
    supportsJson: false,
    reasoningHeavy: false,
    priority: 8,
  },

  // ── ULTRA TIER (+7 flagship & deep-reasoning models = 38 total) ───────────
  {
    model: 'qwen/qwen3.8-max:free',
    label: 'Qwen3.8 Max',
    minTier: 'ultra',
    complexity: 'high',
    activities: [
      'dream_schedule',
      'customer_test_summary',
      'business_strategy',
      'deep_reasoning',
    ],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 1,
  },
  {
    model: 'qwen/qwen3.7-max:free',
    label: 'Qwen3.7 Max',
    minTier: 'ultra',
    complexity: 'high',
    activities: ['dream_schedule', 'business_strategy', 'customer_test_summary'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 2,
  },
  {
    model: 'qwen/qwen3.8-max-preview:free',
    label: 'Qwen3.8 Max Preview',
    minTier: 'ultra',
    complexity: 'high',
    activities: ['dream_schedule', 'deep_reasoning'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 3,
  },
  {
    model: 'qwen/qwen3-max:free',
    label: 'Qwen3 Max',
    minTier: 'ultra',
    complexity: 'high',
    activities: ['customer_test_summary', 'business_strategy'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: false,
    priority: 4,
  },
  {
    model: 'cohere/command-a-plus',
    label: 'Command A+',
    minTier: 'ultra',
    complexity: 'high',
    activities: ['business_strategy', 'customer_test_summary', 'deep_reasoning'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: true,
    priority: 5,
  },
  {
    model: 'cohere/command-a-reasoning',
    label: 'Command A Reasoning',
    minTier: 'ultra',
    complexity: 'high',
    activities: ['deep_reasoning', 'business_strategy'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: true,
    priority: 6,
  },
  {
    model: 'stealth/big-pickle',
    label: 'Big Pickle',
    minTier: 'ultra',
    complexity: 'high',
    activities: ['deep_reasoning', 'code_productivity'],
    supportsTools: true,
    supportsJson: true,
    reasoningHeavy: true,
    priority: 7,
  },
];

const MODEL_SPEC_BY_ID = new Map(XKRIRO_FREE_MODELS.map((m) => [m.model, m]));

export const TIER_RANK: Record<SubscriptionTierId, number> = {
  free: 0,
  mid: 1,
  plus: 2,
  ultra: 3,
};

export function isXkiroEndpoint(apiKey?: string, baseUrl?: string): boolean {
  if (apiKey?.trim().startsWith('sk-xt-')) return true;
  if (baseUrl?.toLowerCase().includes('api.xkiro.com')) return true;
  return false;
}

export function getFreeModelSpec(model: string): FreeModelSpec | undefined {
  return MODEL_SPEC_BY_ID.get(model);
}

/**
 * Expands any xKiro API configuration into the full 38-model tier- and
 * activity-allocated fleet while preserving and enriching explicit slots.
 */
export function expandXkiroFleetSlots(options: {
  apiKey: string;
  baseUrl?: string;
  timeoutMs: number;
  existingSlots: AiSlotConfig[];
}): AiSlotConfig[] {
  const baseUrl = (options.baseUrl || 'https://api.xkiro.com/v1').replace(/\/+$/, '');
  const enrichedExisting = options.existingSlots.map((slot) => {
    const spec = MODEL_SPEC_BY_ID.get(slot.model);
    if (!spec) return slot;
    return {
      ...slot,
      minTier: slot.minTier ?? spec.minTier,
      activities: slot.activities ?? spec.activities,
      supportsTools: slot.supportsTools ?? spec.supportsTools,
      supportsJson: slot.supportsJson ?? spec.supportsJson,
      reasoningHeavy: slot.reasoningHeavy ?? spec.reasoningHeavy,
      priority: slot.priority ?? spec.priority,
    };
  });

  const existingModels = new Set(enrichedExisting.map((s) => s.model));
  const fleetSlots: AiSlotConfig[] = [...enrichedExisting];

  let nextSlotNumber = 101;
  for (const spec of XKRIRO_FREE_MODELS) {
    if (existingModels.has(spec.model)) {
      nextSlotNumber += 1;
      continue;
    }
    fleetSlots.push({
      slot: nextSlotNumber,
      name: `fleet-${spec.minTier}-${spec.model.split('/').pop()?.replace(':free', '') ?? nextSlotNumber}`,
      provider: 'openai',
      apiKey: options.apiKey,
      baseUrl,
      model: spec.model,
      complexity: spec.complexity,
      timeoutMs: options.timeoutMs,
      minTier: spec.minTier,
      activities: spec.activities,
      supportsTools: spec.supportsTools,
      supportsJson: spec.supportsJson,
      reasoningHeavy: spec.reasoningHeavy,
      priority: spec.priority,
    });
    nextSlotNumber += 1;
  }

  return fleetSlots;
}

export function getFleetTierCounts(): Record<SubscriptionTierId, number> {
  return {
    free: XKRIRO_FREE_MODELS.filter((m) => TIER_RANK[m.minTier] <= TIER_RANK.free).length,
    mid: XKRIRO_FREE_MODELS.filter((m) => TIER_RANK[m.minTier] <= TIER_RANK.mid).length,
    plus: XKRIRO_FREE_MODELS.filter((m) => TIER_RANK[m.minTier] <= TIER_RANK.plus).length,
    ultra: XKRIRO_FREE_MODELS.filter((m) => TIER_RANK[m.minTier] <= TIER_RANK.ultra).length,
  };
}

/**
 * Infers the best activity tag for an AI call from its explicit task name
 * and optional user prompt text.
 */
export function resolveDoveActivity(task?: string, promptHint?: string): DoveAiActivity {
  switch (task) {
    case 'parse_habits':
      return 'parse_habits';
    case 'habit_suggestions':
    case 'suggest_habits':
      return 'suggest_habits';
    case 'checklist_habits':
      return 'checklist_habits';
    case 'dove_check_in':
    case 'check_in':
      return 'check_in';
    case 'coach_review':
      return 'coach_review';
    case 'dream_critique':
      return 'dream_critique';
    case 'dream_schedule':
      return 'dream_schedule';
    case 'draft_workout_schedule':
      return 'draft_workout_schedule';
    case 'customer_test_batch':
      return 'customer_test_batch';
    case 'customer_test_summary':
      return 'customer_test_summary';
    case 'dove_tool_dispatch':
      return 'chat_fast';
    default:
      break;
  }

  const text = (promptHint ?? '').toLowerCase();
  if (/\b(translate|translation|spanish|french|swahili|bemba|arabic|portuguese|chinese|japanese|german|hindi)\b/.test(text)) {
    return 'translate';
  }
  if (/\b(code|script|api|typescript|python|bug|debug|sql|function|automation|workflow)\b/.test(text)) {
    return 'code_productivity';
  }
  if (/\b(workout|exercise|muscle|pushup|squat|gym|cardio|stretch|fitness|body part)\b/.test(text)) {
    return 'draft_workout_schedule';
  }
  if (/\b(business|market|startup|pricing|sell|revenue|customer|pitch|competitor|launch)\b/.test(text)) {
    return 'business_strategy';
  }
  if (/\b(image|photo|screenshot|picture|visual|camera|look at)\b/.test(text)) {
    return 'vision';
  }
  if (/\b(voice|briefing|audio|read aloud|listen)\b/.test(text)) {
    return 'omni';
  }
  if (/\b(consistency|streak|progress|review|14[- ]day|check[- ]?in|stats)\b/.test(text)) {
    return 'check_in';
  }
  if (/\b(roadmap|curriculum|deep|architect|analyze|compare|comprehensive)\b/.test(text)) {
    return 'deep_reasoning';
  }
  return 'chat_fast';
}
