import type { z } from 'zod';
import type { SubscriptionTierId } from '../../lib/subscriptions.js';

export type AiComplexity = 'low' | 'medium' | 'high';
export type ThinkingMode = 'auto' | 'fast' | 'deep';
export type ReasoningEffort = 'minimal' | 'low' | 'medium' | 'high';

export type AiCallMeta = {
  /** Logical operation name, e.g. "parse_habits", "chat", "dream_schedule". */
  task?: string;
  /** Require a JSON-capable slot even when JSON is requested by prompt rather than a wire response_format. */
  requiresJson?: boolean;
  /** Optional activity specialty hint for model fleet routing. */
  activity?: string;
  /** Desired reasoning complexity for model selection. */
  complexity?: AiComplexity;
  /** User-selectable or automatic thinking/cost mode. */
  thinkingMode?: ThinkingMode;
  /** Optional reasoning-effort hint for thinking-capable models. */
  reasoningEffort?: ReasoningEffort;
  /** Pin a specific healthy slot name across rounds of the same conversation turn. */
  preferredSlotName?: string;
  /** When true, empty/weak cheap responses smoothly escalate up to stronger lanes. */
  escalateOnLowConfidence?: boolean;
  /** User's subscription tier ("free" | "mid" | "plus" | "ultra"). */
  tier?: SubscriptionTierId;
  /** Requesting user's ID for token & spend telemetry. */
  userId?: string;
};

export type AiRoutingInfo = {
  thinkingMode: ThinkingMode;
  complexity: AiComplexity;
  model: string;
  slotName?: string;
  lane?: AiComplexity;
  escalated?: boolean;
  downgraded?: boolean;
  cached?: boolean;
  localZeroCost?: boolean;
};

export type AiUsageReport = {
  model: string;
  promptTokens: number;
  completionTokens: number;
  meta?: AiCallMeta;
};

/** A tool call requested by the model. Matches the provider's wire format. */
export type ToolCall = {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
};

/**
 * One message in a conversation. The shape matches the OpenAI chat-completions
 * wire format, so messages can be sent to the provider unchanged.
 *
 * An assistant message may have no text (the model can answer with tool calls
 * only, or with nothing at all), and `tool_calls` is left out when there are
 * none, because some providers reject an empty list.
 */
export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export type ToolDefinition = {
  type: 'function';
  function: {
    name: string;
    description: string;
    /** JSON Schema describing the arguments. */
    parameters: Record<string, unknown>;
  };
};

export type TokenUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

export type ChatResult = {
  message: { role: 'assistant'; content: string | null; toolCalls: ToolCall[] };
  usage: TokenUsage | null;
  routing?: AiRoutingInfo;
};

export type ChatOptions = {
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  /** Hard cap on how many tokens the model may generate. */
  maxTokens?: number;
  /** Passed through as `response_format`; used for structured output. */
  responseFormat?: Record<string, unknown>;
  /** Routing hints (complexity & subscription tier) used by the multi-API router. */
  meta?: AiCallMeta;
  /**
   * Called with each piece of text as the model produces it. Supplying this
   * asks the client to stream; the returned ChatResult is identical either way,
   * so a provider without streaming support simply answers later.
   */
  onDelta?: (text: string) => void;
};

export type GenerateObjectOptions<T> = {
  messages: ChatMessage[];
  /** The shape the answer must have. The result is validated against it. */
  schema: z.ZodType<T>;
  /** A name for the schema, used in the provider's logs. */
  name: string;
  maxTokens?: number;
  /** Routing hints (complexity & subscription tier) used by the multi-API router. */
  meta?: AiCallMeta;
};

/**
 * The only part of the app that talks to an AI provider.
 *
 * Everything above it (routes, prompts, tools) depends on this interface, so a
 * different provider can be swapped in without touching the rest.
 */
export interface AiClient {
  readonly model: string;
  /** Free-form chat, optionally with tools the model may call. */
  chat(options: ChatOptions): Promise<ChatResult>;
  /** Asks for a JSON answer and returns it validated against `schema`. */
  generateObject<T>(options: GenerateObjectOptions<T>): Promise<T>;
}
