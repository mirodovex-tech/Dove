import { createHash } from 'node:crypto';
import { config, type AiSlotConfig } from '../../config.js';
import { createAnthropicClient } from './anthropic.js';
import { createAiClient } from './client.js';
import { createRoutedAiClient, type BudgetThrottleState, type RoutedSlot } from './router.js';
import type { AiClient, AiUsageReport } from './types.js';

function buildSlotClient(
  slot: AiSlotConfig,
  onUsage?: (report: AiUsageReport & { slotName: string }) => void,
  maxRetries?: number,
): AiClient {
  const reportUsage = onUsage
    ? (report: AiUsageReport) => onUsage({ ...report, slotName: slot.name })
    : undefined;

  if (slot.provider === 'anthropic') {
    return createAnthropicClient({
      apiKey: slot.apiKey,
      baseUrl: slot.baseUrl,
      model: slot.model,
      timeoutMs: slot.timeoutMs,
      onUsage: reportUsage,
    });
  }
  return createAiClient({
    apiKey: slot.apiKey,
    baseUrl: slot.baseUrl,
    model: slot.model,
    timeoutMs: slot.timeoutMs,
    maxRetries,
    onUsage: reportUsage,
  });
}

/**
 * Builds the routed AI client from all configured `AI_SLOT_1_*`..`AI_SLOT_10_*`
 * entries (and/or legacy `AI_API_KEY`), or null when no keys are configured.
 */
export function createConfiguredAiClient(
  slots: AiSlotConfig[] = config.ai.slots,
  options: {
    onUsage?: (report: AiUsageReport & { slotName: string }) => void;
    isBudgetDowngraded?: () => Promise<boolean> | boolean;
    getBudgetState?: () => Promise<BudgetThrottleState> | BudgetThrottleState;
    /** Test clock only; not a provider timeout override. */
    now?: () => number;
  } = {},
): ReturnType<typeof createRoutedAiClient> | null {
  if (slots.length === 0) return null;

  // Router owns cross-slot retries. Hidden per-client retries would amplify
  // the same failing credentials before the shared circuit can see the error.
  const maxRetriesPerSlot = 0;
  const domains = new Map<string, object>();
  const domainFor = (slot: AiSlotConfig) => {
    const digest = createHash('sha256')
      .update(JSON.stringify([new URL(slot.baseUrl).origin, slot.apiKey]))
      .digest('hex');
    let domain = domains.get(digest);
    if (!domain) {
      domain = {};
      domains.set(digest, domain);
    }
    return domain;
  };
  const routed: RoutedSlot[] = slots.map((slot) => ({
    slot: slot.slot,
    name: slot.name,
    complexity: slot.complexity,
    model: slot.model,
    minTier: slot.minTier,
    activities: slot.activities,
    supportsTools: slot.supportsTools,
    supportsJson: slot.supportsJson,
    reasoningHeavy: slot.reasoningHeavy,
    priority: slot.priority,
    failureDomain: domainFor(slot),
    client: buildSlotClient(slot, options.onUsage, maxRetriesPerSlot),
  }));

  // Even a single configured slot must respect declared tier/capability metadata.
  return createRoutedAiClient(routed, {
    now: options.now,
    isBudgetDowngraded: options.isBudgetDowngraded,
    getBudgetState: options.getBudgetState,
  });
}
