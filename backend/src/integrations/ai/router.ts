import { AppError } from '../../lib/errors.js';
import { normalizeTier, type SubscriptionTierId } from '../../lib/subscriptions.js';
import { resolveDoveActivity, TIER_RANK } from './fleet.js';
import {
  createUpstreamCircuit,
  isSharedUpstreamFailure,
  type UpstreamHealth,
} from './upstream-circuit.js';
import type {
  AiCallMeta,
  AiClient,
  AiComplexity,
  ChatOptions,
  ChatResult,
  GenerateObjectOptions,
  ReasoningEffort,
  ThinkingMode,
} from './types.js';

export type RoutedSlot = {
  slot: number;
  name: string;
  complexity: AiComplexity;
  model: string;
  minTier?: SubscriptionTierId;
  activities?: string[];
  supportsTools?: boolean;
  supportsJson?: boolean;
  reasoningHeavy?: boolean;
  priority?: number;
  /** Opaque configured origin/credential identity; never returned in routing metadata. */
  failureDomain?: object;
  client: AiClient;
};

export type BudgetThrottleState = {
  downgraded: boolean;
  softThrottled?: boolean;
};

const COOLDOWN_MS = 60_000;

const RETRYABLE_ERROR_CODES = new Set([
  'AI_AUTH_ERROR',
  'AI_QUOTA_EXCEEDED',
  'AI_RATE_LIMITED',
  'AI_UNAVAILABLE',
  'AI_PROVIDER_ERROR',
  'AI_INVALID_RESPONSE',
]);

const HIGH_COMPLEXITY_RE =
  /\b(business|market|pricing|price|strategy|launch|revenue|roadmap|catalog|csv|competitor|customer|pitch|dream|curriculum|analyze|compare|financial|growth|outreach|consistency|analytics|optimize|schedule|conflict|audit|routine|workout|architecture|debug|explain)\b/i;

const LOW_COMPLEXITY_RE =
  /\b(hi|hello|hey|mark|done|check off|log|add|create|undo|remove|yes|no|ok|thanks|list)\b/i;

const LANE_RANK: Record<AiComplexity, number> = { low: 0, medium: 1, high: 2 };

/**
 * Classifies an incoming Dove chat turn into low / medium / high complexity
 * respecting user thinking mode (`fast` | `auto` | `deep`) so simple turns
 * use fast cheap models while strategy/deep turns smoothly upgrade.
 */
export function classifyChatComplexity(options: {
  message: string;
  historyCount: number;
  intent?: 'chat' | 'check_in';
  thinkingMode?: ThinkingMode;
}): AiComplexity {
  const { message, historyCount, intent = 'chat', thinkingMode = 'auto' } = options;
  if (thinkingMode === 'fast') return 'low';
  if (thinkingMode === 'deep') return 'high';

  const trimmed = message.trim();

  if (
    trimmed.length > 280 ||
    (intent === 'check_in' && historyCount >= 8) ||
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

export function reasoningEffortFor(
  complexity: AiComplexity,
  thinkingMode: ThinkingMode = 'auto',
): ReasoningEffort {
  if (thinkingMode === 'fast' || complexity === 'low') return 'low';
  if (thinkingMode === 'deep') return 'high';
  return complexity === 'high' ? 'medium' : 'low';
}

export function laneOrderFor(
  complexity: AiComplexity,
  tier: SubscriptionTierId = 'free',
  options: {
    cheapOnly?: boolean;
    softThrottled?: boolean;
    allowHighFallback?: boolean;
    thinkingMode?: ThinkingMode;
  } = {},
): AiComplexity[] {
  const normalizedTier = normalizeTier(tier);
  const thinkingMode = options.thinkingMode ?? 'auto';
  // Free tier is strictly locked away from flagship `high` models at all times.
  const cheapOnly = options.cheapOnly ?? normalizedTier === 'free';

  if (cheapOnly) {
    const base: AiComplexity[] = complexity === 'low' ? ['low', 'medium'] : ['medium', 'low'];
    return options.allowHighFallback ? [...base, 'high'] : base;
  }

  // Smooth soft-throttle (e.g. 80%+ budget used or daily deep cap reached):
  // route via cheaper lanes first, keeping higher lanes as fallback only when not deep-capped.
  if (options.softThrottled && thinkingMode !== 'deep') {
    if (complexity === 'high') return ['medium', 'low', 'high'];
    if (complexity === 'medium') return ['low', 'medium', 'high'];
    return ['low', 'medium'];
  }

  if (thinkingMode === 'deep' || (complexity === 'high' && normalizedTier === 'ultra')) {
    return ['high', 'medium', 'low'];
  }
  if (complexity === 'high') {
    // Mid / Plus auto-mode handles complex tasks on smart medium lane first, escalating if needed
    return ['medium', 'low', 'high'];
  }
  if (complexity === 'low') {
    return ['low', 'medium', 'high'];
  }
  return ['medium', 'low', 'high'];
}

function isRetryableFailure(error: unknown): boolean {
  if (error instanceof AppError) {
    return RETRYABLE_ERROR_CODES.has(error.code);
  }
  return true;
}

/**
 * Checks whether a cheap-lane response is empty or broken JSON when JSON was expected,
 * allowing smooth upward escalation to a stronger lane.
 */
export function isLowConfidenceChatResult(result: ChatResult, expectsJson: boolean): boolean {
  if (result.message.toolCalls.length > 0) return false;
  const content = result.message.content?.trim() ?? '';
  if (!content) return true;
  if (expectsJson) {
    try {
      JSON.parse(content);
    } catch {
      return true;
    }
  }
  return false;
}

/**
 * Combines up to 10 configured AI API slots behind a single `AiClient`.
 * Picks the best slot for `(complexity, thinkingMode, tier, budget)` and smoothly
 * transitions between cheap low-thinking models and stronger flagship models:
 * - Downward smooth throttling when monthly/user budget nears cap
 * - Upward smooth escalation when a cheap model fails or produces weak/broken output
 * - 60s cooldown on failing upstream slots
 */
export function createRoutedAiClient(
  slots: RoutedSlot[],
  options: {
    now?: () => number;
    isBudgetDowngraded?: () => Promise<boolean> | boolean;
    getBudgetState?: () => Promise<BudgetThrottleState> | BudgetThrottleState;
  } = {},
): AiClient & {
  readonly slots: ReadonlyArray<Omit<RoutedSlot, 'client' | 'failureDomain'>>;
  getCandidateOrder(meta?: AiCallMeta): string[];
  getUpstreamHealth(): UpstreamHealth;
} {
  if (slots.length === 0) {
    throw new Error('createRoutedAiClient requires at least one AI slot');
  }

  const now = options.now ?? (() => Date.now());
  const readBudgetState = async (): Promise<BudgetThrottleState> => {
    if (options.getBudgetState) return options.getBudgetState();
    if (options.isBudgetDowngraded) {
      return { downgraded: await options.isBudgetDowngraded(), softThrottled: false };
    }
    return { downgraded: false, softThrottled: false };
  };
  const readSyncBudgetState = (): BudgetThrottleState => {
    if (options.getBudgetState) {
      const r = options.getBudgetState();
      if (typeof r === 'object' && !('then' in r)) return r;
    }
    if (options.isBudgetDowngraded) {
      const r = options.isBudgetDowngraded();
      if (typeof r === 'boolean') return { downgraded: r, softThrottled: false };
    }
    return { downgraded: false, softThrottled: false };
  };

  const domains = new Map(slots.map((slot) => [slot, slot.failureDomain ?? {}]));
  const circuit = createUpstreamCircuit([...domains.values()], now);
  const cooldownUntil = new Map<number, number>();
  const rotationCursor = new Map<string, number>();
  const hasLowOrMedium = slots.some((s) => s.complexity === 'low' || s.complexity === 'medium');

  const orderedSlots = (
    meta?: AiCallMeta,
    budget?: BudgetThrottleState,
    options?: {
      requiresTools?: boolean;
      requiresJson?: boolean;
      advanceRotation?: boolean;
    },
  ): RoutedSlot[] => {
    const complexity = meta?.complexity ?? 'medium';
    const thinkingMode = meta?.thinkingMode ?? 'auto';
    const tier = normalizeTier(meta?.tier ?? 'free');
    const activity = meta?.activity ?? resolveDoveActivity(meta?.task);
    const requiresTools = Boolean(options?.requiresTools);
    const requiresJson = Boolean(options?.requiresJson || meta?.requiresJson);
    const state = budget ?? readSyncBudgetState();
    const cheapOnly = state.downgraded || tier === 'free';
    const lanes = laneOrderFor(complexity, tier, {
      cheapOnly,
      softThrottled: state.softThrottled,
      allowHighFallback: !hasLowOrMedium,
      thinkingMode,
    });
    const currentNow = now();

    // Filter fleet slots by subscription tier and hard tool/JSON capabilities.
    const tierEligible = slots.filter((s) => !s.minTier || TIER_RANK[s.minTier] <= TIER_RANK[tier]);
    const tierPool = tierEligible;
    const capEligible = tierPool.filter((s) => {
      if (requiresTools && s.supportsTools === false) return false;
      if (requiresJson && s.supportsJson === false) return false;
      return true;
    });
    const pool = capEligible;

    const healthy: RoutedSlot[] = [];
    const cooling: RoutedSlot[] = [];

    const rotKey = `${tier}:${activity}`;
    const cursor = rotationCursor.get(rotKey) ?? 0;

    for (const lane of lanes) {
      const matching = pool
        .filter((s) => s.complexity === lane)
        .sort((a, b) => {
          // 1. Prefer exact activity match
          const aMatch = a.activities?.includes(activity) ? 0 : 1;
          const bMatch = b.activities?.includes(activity) ? 0 : 1;
          if (aMatch !== bMatch) return aMatch - bMatch;

          // 2. For tool/JSON/fast calls, prefer non-reasoning-heavy models first
          if (requiresTools || requiresJson || thinkingMode === 'fast') {
            const aHeavy = a.reasoningHeavy ? 1 : 0;
            const bHeavy = b.reasoningHeavy ? 1 : 0;
            if (aHeavy !== bHeavy) return aHeavy - bHeavy;
          }

          // 3. Tier elevation preference for higher tiers (prefer richer tier models when eligible)
          const aTier = a.minTier ? TIER_RANK[a.minTier] : -1;
          const bTier = b.minTier ? TIER_RANK[b.minTier] : -1;
          if (aMatch === 0 && bMatch === 0 && aTier !== bTier) {
            return bTier - aTier;
          }

          // 4. Priority then deterministic slot order
          const aPrio = a.priority ?? a.slot;
          const bPrio = b.priority ?? b.slot;
          if (aPrio !== bPrio) return aPrio - bPrio;
          return a.slot - b.slot;
        });

      // Efficient round-robin rotation across healthy activity-matched fleet slots
      const activityFleetHealthy = matching.filter(
        (s) =>
          (s.slot >= 100 || Boolean(s.minTier && s.activities?.length)) &&
          s.activities?.includes(activity) &&
          (cooldownUntil.get(s.slot) ?? 0) <= currentNow,
      );
      let rotatedMatching = matching;
      if (activityFleetHealthy.length > 1) {
        const offset = cursor % activityFleetHealthy.length;
        const rotatedFleet = [
          ...activityFleetHealthy.slice(offset),
          ...activityFleetHealthy.slice(0, offset),
        ];
        const fleetIds = new Set(activityFleetHealthy.map((s) => s.slot));
        let fleetIdx = 0;
        rotatedMatching = matching.map((s) =>
          fleetIds.has(s.slot) ? rotatedFleet[fleetIdx++] : s,
        );
      }

      for (const candidate of rotatedMatching) {
        const until = cooldownUntil.get(candidate.slot) ?? 0;
        if (until > currentNow) {
          cooling.push(candidate);
        } else {
          healthy.push(candidate);
        }
      }
    }

    // Keep a multi-round tool loop on the exact healthy model that started it.
    if (meta?.preferredSlotName) {
      const pinnedIdx = healthy.findIndex((s) => s.name === meta.preferredSlotName);
      if (pinnedIdx > 0) {
        const [pinned] = healthy.splice(pinnedIdx, 1);
        healthy.unshift(pinned);
      }
    }

    if (options?.advanceRotation && !meta?.preferredSlotName) {
      rotationCursor.set(rotKey, (cursor + 1) % 1000);
    }

    // Scan the configured pool so sibling aliases cannot conceal an independent
    // eligible provider. The actual attempt budget is enforced below, not here.
    return [...healthy, ...cooling];
  };

  async function runWithFallback<T>(
    meta: AiCallMeta | undefined,
    runner: (slot: RoutedSlot, effectiveMeta: AiCallMeta) => Promise<T>,
    shouldEscalate?: (value: T) => boolean,
    callCapabilities?: { requiresTools?: boolean; requiresJson?: boolean },
  ): Promise<{ value: T; slot: RoutedSlot; escalated: boolean; downgraded: boolean }> {
    const budget = await readBudgetState();
    const candidates = orderedSlots(meta, budget, {
      ...callCapabilities,
      advanceRotation: true,
    });
    const maxAttempts = meta?.thinkingMode === 'fast' ? 2 : 3;
    if (candidates.length === 0)
      throw new AppError(
        503,
        'AI_NO_COMPATIBLE_SLOT',
        'No configured AI slot meets this request’s access and capability requirements. Nothing was sent to an incompatible slot.',
      );
    const startingLane = candidates[0].complexity;
    const thinkingMode = meta?.thinkingMode ?? 'auto';
    let lastError: unknown;
    let attempts = 0;
    let blockedRetrySeconds = Infinity;
    let capacityBlocked = false;
    const failedDomains = new Set<object>();

    for (let idx = 0; idx < candidates.length; idx += 1) {
      if (attempts >= maxAttempts) break;
      const candidate = candidates[idx];
      const domain = domains.get(candidate)!;
      if (failedDomains.has(domain)) continue;
      const admission = circuit.acquire(domain);
      if (!admission.permit) {
        if (admission.reason === 'capacity') capacityBlocked = true;
        blockedRetrySeconds = Math.min(blockedRetrySeconds, admission.retryAfterSeconds);
        continue;
      }
      const permit = admission.permit;
      attempts++;
      const escalated = LANE_RANK[candidate.complexity] > LANE_RANK[startingLane];
      const effectiveMeta: AiCallMeta = {
        ...meta,
        thinkingMode,
        reasoningEffort:
          meta?.reasoningEffort ?? reasoningEffortFor(candidate.complexity, thinkingMode),
      };

      try {
        const value = await runner(candidate, effectiveMeta);
        permit.success();
        cooldownUntil.delete(candidate.slot);

        // Smooth upward escalation if a cheap model gave an empty/weak answer
        // and a stronger candidate remains in the lane order.
        if (shouldEscalate?.(value) && attempts < maxAttempts && idx < candidates.length - 1) {
          const next = candidates[idx + 1];
          if (LANE_RANK[next.complexity] >= LANE_RANK[candidate.complexity]) {
            console.warn(
              `[ai-router] slot #${candidate.slot} (${candidate.name}) returned low-confidence output; smoothly escalating to #${next.slot} (${next.name}/${next.model})`,
            );
            continue;
          }
        }

        return {
          value,
          slot: candidate,
          escalated,
          downgraded: budget.downgraded || Boolean(budget.softThrottled),
        };
      } catch (error) {
        permit.failure(error);
        lastError = error;
        // Shared transport/credential failures must not be retried through an
        // alias on the same origin/key within this logical operation.
        if (isSharedUpstreamFailure(error)) failedDomains.add(domain);
        if (!isRetryableFailure(error)) throw error;
        cooldownUntil.set(candidate.slot, now() + COOLDOWN_MS);
        const code = error instanceof AppError ? error.code : 'ERROR';
        console.warn(
          `[ai-router] slot #${candidate.slot} failed with ${code}; considering eligible fallback`,
        );
      }
    }

    if (lastError) throw lastError;
    throw new AppError(
      503,
      capacityBlocked ? 'AI_UPSTREAM_BUSY' : 'AI_CIRCUIT_OPEN',
      capacityBlocked
        ? 'The AI service is at its work limit. Try again shortly.'
        : 'The AI service is temporarily paused after upstream failures. Try again shortly.',
      undefined,
      {
        'Retry-After': String(Number.isFinite(blockedRetrySeconds) ? blockedRetrySeconds : 1),
      },
    );
  }

  const modelSummary =
    slots.length === 1
      ? slots[0].model
      : `${slots[slots.length - 1].model} (+${slots.length - 1} routed)`;

  return {
    model: modelSummary,
    slots: slots.map(({ slot, name, complexity, model, minTier, activities }) => ({
      slot,
      name,
      complexity,
      model,
      minTier,
      activities,
    })),
    getUpstreamHealth() {
      return circuit.snapshot();
    },
    getCandidateOrder(meta?: AiCallMeta) {
      return orderedSlots(meta).map((s) => s.name);
    },
    async chat(callOptions: ChatOptions): Promise<ChatResult> {
      const expectsJson = Boolean(callOptions.responseFormat);
      const requiresTools = Boolean(callOptions.tools && callOptions.tools.length > 0);
      const allowEscalate =
        callOptions.meta?.escalateOnLowConfidence ?? callOptions.meta?.thinkingMode !== 'fast';

      const { value, slot, escalated, downgraded } = await runWithFallback(
        callOptions.meta,
        (candidate, effectiveMeta) =>
          candidate.client.chat({ ...callOptions, meta: effectiveMeta }),
        allowEscalate ? (res) => isLowConfidenceChatResult(res, expectsJson) : undefined,
        { requiresTools, requiresJson: expectsJson },
      );

      return {
        ...value,
        routing: value.routing ?? {
          thinkingMode: callOptions.meta?.thinkingMode ?? 'auto',
          complexity: callOptions.meta?.complexity ?? 'medium',
          model: slot.model,
          slotName: slot.name,
          lane: slot.complexity,
          escalated,
          downgraded,
        },
      };
    },
    async generateObject<T>(callOptions: GenerateObjectOptions<T>): Promise<T> {
      const { value } = await runWithFallback(
        callOptions.meta,
        (candidate, effectiveMeta) =>
          candidate.client.generateObject({ ...callOptions, meta: effectiveMeta }),
        undefined,
        { requiresJson: true },
      );
      return value;
    },
  };
}
