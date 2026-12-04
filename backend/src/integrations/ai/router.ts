import { AppError } from '../../lib/errors.js';
import type { SubscriptionTierId } from '../../lib/subscriptions.js';
import type {
  AiCallMeta,
  AiClient,
  AiComplexity,
  ChatOptions,
  ChatResult,
  GenerateObjectOptions,
} from './types.js';

export type RoutedSlot = {
  slot: number;
  name: string;
  complexity: AiComplexity;
  model: string;
  client: AiClient;
};

const COOLDOWN_MS = 60_000;

const RETRYABLE_ERROR_CODES = new Set([
  'AI_AUTH_ERROR',
  'AI_RATE_LIMITED',
  'AI_UNAVAILABLE',
  'AI_PROVIDER_ERROR',
  'AI_INVALID_RESPONSE',
]);

const HIGH_COMPLEXITY_RE =
  /\b(business|market|pricing|price|strategy|launch|revenue|roadmap|catalog|csv|competitor|customer|pitch|dream|curriculum|analyze|compare|financial|growth|outreach|consistency|analytics|optimize|schedule|conflict|audit|routine|workout|architecture|debug|explain)\b/i;

const LOW_COMPLEXITY_RE =
  /\b(hi|hello|hey|mark|done|check off|log|add|create|undo|remove|yes|no|ok|thanks|list)\b/i;

/**
 * Classifies an incoming Dove chat turn into low / medium / high complexity
 * so simple check-ins use fast models while strategy/business turns use flagship models.
 */
export function classifyChatComplexity(options: {
  message: string;
  historyCount: number;
  intent?: 'chat' | 'check_in';
}): AiComplexity {
  const { message, historyCount, intent = 'chat' } = options;
  const trimmed = message.trim();

  if (
    trimmed.length > 280 ||
    historyCount >= 8 ||
    HIGH_COMPLEXITY_RE.test(trimmed)
  ) {
    return 'high';
  }

  if (
    intent === 'chat' &&
    trimmed.length <= 90 &&
    historyCount <= 2 &&
    LOW_COMPLEXITY_RE.test(trimmed)
  ) {
    return 'low';
  }

  return 'medium';
}

export function laneOrderFor(
  complexity: AiComplexity,
  tier: SubscriptionTierId = 'free',
  options: { cheapOnly?: boolean; allowHighFallback?: boolean } = {},
): AiComplexity[] {
  const cheapOnly = options.cheapOnly ?? tier === 'free';
  if (cheapOnly) {
    const base: AiComplexity[] =
      complexity === 'low' ? ['low', 'medium'] : ['medium', 'low'];
    return options.allowHighFallback ? [...base, 'high'] : base;
  }

  if (complexity === 'low') return ['low', 'medium', 'high'];
  if (complexity === 'medium') return ['medium', 'high', 'low'];
  return ['high', 'medium', 'low'];
}

function isRetryableFailure(error: unknown): boolean {
  if (error instanceof AppError) {
    return RETRYABLE_ERROR_CODES.has(error.code);
  }
  return true;
}

/**
 * Combines up to 10 configured AI API slots behind a single `AiClient`.
 * Picks the best slot for the call's `(complexity, tier)` and automatically
 * falls back through remaining configured slots if an upstream provider fails.
 */
export function createRoutedAiClient(
  slots: RoutedSlot[],
  options: {
    now?: () => number;
    isBudgetDowngraded?: () => Promise<boolean> | boolean;
  } = {},
): AiClient & {
  readonly slots: ReadonlyArray<Omit<RoutedSlot, 'client'>>;
  getCandidateOrder(meta?: AiCallMeta): string[];
} {
  if (slots.length === 0) {
    throw new Error('createRoutedAiClient requires at least one AI slot');
  }

  const now = options.now ?? (() => Date.now());
  const isBudgetDowngraded = options.isBudgetDowngraded ?? (() => false);
  const cooldownUntil = new Map<number, number>();
  const hasLowOrMedium = slots.some((s) => s.complexity === 'low' || s.complexity === 'medium');

  const orderedSlots = (meta?: AiCallMeta, downgraded?: boolean): RoutedSlot[] => {
    const complexity = meta?.complexity ?? 'medium';
    const tier = meta?.tier ?? 'free';
    const syncDowngraded =
      downgraded !== undefined
        ? downgraded
        : (() => {
            const r = isBudgetDowngraded();
            return typeof r === 'boolean' ? r : false;
          })();
    const cheapOnly = tier === 'free' || syncDowngraded;
    const lanes = laneOrderFor(complexity, tier, {
      cheapOnly,
      allowHighFallback: !hasLowOrMedium,
    });
    const currentNow = now();

    const healthy: RoutedSlot[] = [];
    const cooling: RoutedSlot[] = [];

    for (const lane of lanes) {
      const matching = slots
        .filter((s) => s.complexity === lane)
        .sort((a, b) => a.slot - b.slot);
      for (const candidate of matching) {
        const until = cooldownUntil.get(candidate.slot) ?? 0;
        if (until > currentNow) {
          cooling.push(candidate);
        } else {
          healthy.push(candidate);
        }
      }
    }

    return [...healthy, ...cooling];
  };

  async function runWithFallback<T>(
    meta: AiCallMeta | undefined,
    runner: (slot: RoutedSlot) => Promise<T>,
  ): Promise<T> {
    const downgraded = await isBudgetDowngraded();
    const candidates = orderedSlots(meta, downgraded);
    let lastError: unknown;

    for (let idx = 0; idx < candidates.length; idx += 1) {
      const candidate = candidates[idx];
      try {
        const result = await runner(candidate);
        cooldownUntil.delete(candidate.slot);
        return result;
      } catch (error) {
        lastError = error;
        if (!isRetryableFailure(error) || idx === candidates.length - 1) {
          throw error;
        }
        cooldownUntil.set(candidate.slot, now() + COOLDOWN_MS);
        const code = error instanceof AppError ? error.code : 'ERROR';
        console.warn(
          `[ai-router] slot #${candidate.slot} (${candidate.name}/${candidate.model}) failed with ${code}; falling back to #${candidates[idx + 1].slot} (${candidates[idx + 1].name})`,
        );
      }
    }

    throw lastError;
  }

  const modelSummary =
    slots.length === 1
      ? slots[0].model
      : `${slots[slots.length - 1].model} (+${slots.length - 1} routed)`;

  return {
    model: modelSummary,
    slots: slots.map(({ slot, name, complexity, model }) => ({ slot, name, complexity, model })),
    getCandidateOrder(meta?: AiCallMeta) {
      return orderedSlots(meta).map((s) => s.name);
    },
    chat(callOptions: ChatOptions): Promise<ChatResult> {
      return runWithFallback(callOptions.meta, (slot) => slot.client.chat(callOptions));
    },
    generateObject<T>(callOptions: GenerateObjectOptions<T>): Promise<T> {
      return runWithFallback(callOptions.meta, (slot) => slot.client.generateObject(callOptions));
    },
  };
}
