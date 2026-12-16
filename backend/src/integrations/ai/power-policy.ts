import { normalizeTier, type SubscriptionTierId } from '../../lib/subscriptions.js';
import type { AiComplexity, ReasoningEffort, ThinkingMode } from './types.js';

/** Session-history characters, NOT provider context-window tokens. Current user
 * message, system, tools and tool results are separate. No entitlement to a model
 * marked for a higher subscription; router capability/tier gates still apply.
 */
export const AI_POWER_POLICY = {
  free: {
    autoHistory: 8000,
    deepHistory: 8000,
    autoMessages: 8,
    deepMessages: 8,
    autoOutput: 1300,
    complexOutput: 1300,
    deepOutput: 1300,
  },
  mid: {
    autoHistory: 11000,
    deepHistory: 16000,
    autoMessages: 8,
    deepMessages: 10,
    autoOutput: 1300,
    complexOutput: 1800,
    deepOutput: 2000,
  },
  plus: {
    autoHistory: 16000,
    deepHistory: 24000,
    autoMessages: 10,
    deepMessages: 14,
    autoOutput: 1600,
    complexOutput: 2200,
    deepOutput: 2800,
  },
  ultra: {
    autoHistory: 22000,
    deepHistory: 32000,
    autoMessages: 14,
    deepMessages: 18,
    autoOutput: 1800,
    complexOutput: 2800,
    deepOutput: 3600,
  },
} as const satisfies Record<SubscriptionTierId, object>;

export function aiPowerFor(tier: SubscriptionTierId, complexity: AiComplexity, mode: ThinkingMode) {
  const normalizedTier = normalizeTier(tier);
  const policy = AI_POWER_POLICY[normalizedTier];
  // Defence in depth: a caller cannot get Free deep budgets just by passing deep.
  const effectiveMode = normalizedTier === 'free' && mode === 'deep' ? 'fast' : mode;
  const lean = effectiveMode === 'fast' || complexity === 'low';
  const deep = effectiveMode === 'deep';
  return {
    historyCharacters: lean ? 8000 : deep ? policy.deepHistory : policy.autoHistory,
    historyMessages: lean ? 8 : deep ? policy.deepMessages : policy.autoMessages,
    outputTokens: lean
      ? 1000
      : deep
        ? policy.deepOutput
        : complexity === 'high'
          ? policy.complexOutput
          : policy.autoOutput,
    reasoningEffort: (lean
      ? 'low'
      : deep
        ? 'high'
        : complexity === 'high'
          ? 'medium'
          : 'low') as ReasoningEffort,
  };
}
