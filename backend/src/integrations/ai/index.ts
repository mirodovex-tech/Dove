import { config } from '../../config.js';
import { createAiClient } from './client.js';
import type { AiClient } from './types.js';

/**
 * The AI client described by the server's settings, or null when no API key is
 * configured. The AI endpoints report "not configured" in that case.
 */
export function createConfiguredAiClient(): AiClient | null {
  const { apiKey, baseUrl, model, timeoutMs } = config.ai;
  return apiKey ? createAiClient({ apiKey, baseUrl, model, timeoutMs }) : null;
}
