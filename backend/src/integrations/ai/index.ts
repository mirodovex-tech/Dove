import { config, type AiSlotConfig } from '../../config.js';
import { createAnthropicClient } from './anthropic.js';
import { createAiClient } from './client.js';
import { createRoutedAiClient, type RoutedSlot } from './router.js';
import type { AiClient } from './types.js';

function buildSlotClient(slot: AiSlotConfig): AiClient {
  if (slot.provider === 'anthropic') {
    return createAnthropicClient({
      apiKey: slot.apiKey,
      baseUrl: slot.baseUrl,
      model: slot.model,
      timeoutMs: slot.timeoutMs,
    });
  }
  return createAiClient({
    apiKey: slot.apiKey,
    baseUrl: slot.baseUrl,
    model: slot.model,
    timeoutMs: slot.timeoutMs,
  });
}

/**
 * Builds the routed AI client from all configured `AI_SLOT_1_*`..`AI_SLOT_10_*`
 * entries (and/or legacy `AI_API_KEY`), or null when no keys are configured.
 */
export function createConfiguredAiClient(slots: AiSlotConfig[] = config.ai.slots): AiClient | null {
  if (slots.length === 0) return null;

  const routed: RoutedSlot[] = slots.map((slot) => ({
    slot: slot.slot,
    name: slot.name,
    complexity: slot.complexity,
    model: slot.model,
    client: buildSlotClient(slot),
  }));

  if (routed.length === 1) {
    return routed[0].client;
  }
  return createRoutedAiClient(routed);
}
