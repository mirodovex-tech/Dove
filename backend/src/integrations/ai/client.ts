import { readLimitedResponse } from '../../lib/limited-response.js';
import { AppError } from '../../lib/errors.js';
import { retryAfterHeaders } from './upstream-circuit.js';
import {
  parseStreamPayload,
  readSsePayloads,
  ToolCallAccumulator,
  type StreamUsage,
} from './sse-parse.js';
import { toStrictJsonSchema } from './json-schema.js';
import type {
  AiClient,
  AiUsageReport,
  ChatMessage,
  ChatOptions,
  ChatResult,
  GenerateObjectOptions,
  ToolCall,
} from './types.js';

export type AiClientConfig = {
  apiKey: string;
  /** Base URL of the API, e.g. `https://api.openai.com/v1`. */
  baseUrl: string;
  model: string;
  /** How long to wait for the provider before giving up. */
  timeoutMs: number;
  /** Transient retry budget (defaults to 1 in production/dev, 0 in test). */
  maxRetries?: number;
  onUsage?: (report: AiUsageReport) => void;
  /** Stream completions when the caller supplies an onDelta handler. */
  streaming?: boolean;
};

const DEFAULT_MAX_TOKENS = 1200;
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

type ProviderResponse = {
  choices?: Array<{ message?: { content?: unknown; tool_calls?: unknown } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};

/** Hides anything that looks like a secret before it reaches the logs. */
function redact(text: string): string {
  return text.replace(/[A-Za-z0-9_-]{24,}/g, '***').slice(0, 300);
}

function providerMessage(bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: unknown }; message?: unknown };
    const message = parsed.error?.message ?? parsed.message;
    if (typeof message === 'string') return message;
  } catch {
    // Not JSON; fall through to the raw text.
  }
  return bodyText;
}

/**
 * Turns a failed provider response into an error for the client. The provider's
 * own message is logged (with secrets masked) but never sent to the client.
 */
function toProviderError(
  status: number,
  bodyText: string,
  retryAfter: string | null = null,
): AppError {
  const headers = retryAfterHeaders(retryAfter);
  console.error(`[ai] provider returned ${status}: ${redact(providerMessage(bodyText))}`);

  if (status === 401 || status === 403) {
    return new AppError(
      502,
      'AI_AUTH_ERROR',
      'The AI service rejected the API key. Check AI_API_KEY in the server settings.',
    );
  }
  if (status === 402) {
    return new AppError(
      503,
      'AI_QUOTA_EXCEEDED',
      'The AI provider credits are exhausted. Add credits or switch to another slot.',
    );
  }
  if (status === 429) {
    return new AppError(
      503,
      'AI_RATE_LIMITED',
      'The AI service is rate limited. Try again shortly.',
      undefined,
      headers,
    );
  }
  if (status >= 400 && status < 500) {
    return new AppError(502, 'AI_PROVIDER_ERROR', 'The AI service rejected the request.');
  }
  return new AppError(
    503,
    'AI_UNAVAILABLE',
    'The AI service is temporarily unavailable. Try again shortly.',
    undefined,
    headers,
  );
}

function extractMessageText(raw: unknown): string | null {
  let text = '';
  if (typeof raw === 'string') {
    text = raw;
  } else if (Array.isArray(raw)) {
    text = raw
      .map((part) => {
        if (typeof part === 'string') return part;
        if (
          part &&
          typeof part === 'object' &&
          'text' in part &&
          typeof (part as { text?: unknown }).text === 'string'
        ) {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('');
  } else {
    return null;
  }
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  return cleaned.length > 0 ? cleaned : null;
}

function parseToolCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) return [];

  const calls: ToolCall[] = [];
  for (const item of raw) {
    const candidate = item as { id?: unknown; function?: { name?: unknown; arguments?: unknown } };
    if (typeof candidate?.id !== 'string' || typeof candidate.function?.name !== 'string') {
      continue;
    }
    calls.push({
      id: candidate.id,
      type: 'function',
      function: {
        name: candidate.function.name,
        arguments:
          typeof candidate.function.arguments === 'string' ? candidate.function.arguments : '{}',
      },
    });
  }
  return calls;
}

/**
 * A client for any service that speaks OpenAI's chat-completions API
 * (OpenAI itself, and most other providers).
 */
export function createAiClient(config: AiClientConfig): AiClient {
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  // Some compatible services only offer plain JSON mode. This flips to false
  // the first time a strict JSON schema is rejected, and stays false.
  let supportsJsonSchema = true;
  // Older compatible services only know `max_tokens`. This flips to false the
  // first time `max_completion_tokens` is rejected, and stays false.
  let supportsMaxCompletionTokens = true;
  // Reasoning-capable models support `reasoning_effort` to cap thinking tokens.
  let supportsReasoningEffort = /^(o[134]|gpt-5|gemini-2\.5|deepseek-reasoner|qwq)/i.test(
    config.model,
  );

  const maxRetries = config.maxRetries ?? (process.env.NODE_ENV === 'test' ? 0 : 1);
  const streamingEnabled = config.streaming ?? true;

  async function sendOnce(
    body: Record<string, unknown>,
  ): Promise<{ response: Response; text: string }> {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
      return {
        response,
        text: (await readLimitedResponse(response, 2 * 1024 * 1024)).toString('utf8'),
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      // Timed out, DNS failed, connection dropped, ...
      console.error('[ai] request failed:', error instanceof Error ? error.message : String(error));
      throw new AppError(
        503,
        'AI_UNAVAILABLE',
        'The AI service could not be reached. Try again shortly.',
      );
    }
  }

  async function send(
    body: Record<string, unknown>,
  ): Promise<{ response: Response; text: string }> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const res = await sendOnce(body);
        if (
          !res.response.ok &&
          RETRYABLE_STATUSES.has(res.response.status) &&
          attempt < maxRetries
        ) {
          const retryAfter = Number(res.response.headers.get('retry-after'));
          const expDelay = Math.min(4_000, 300 * 2 ** attempt) + Math.round(Math.random() * 250);
          const waitMs =
            Number.isFinite(retryAfter) && retryAfter > 0
              ? Math.min(4_000, retryAfter * 1000)
              : expDelay;
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        return res;
      } catch (err) {
        lastError = err;
        if (attempt >= maxRetries) throw err;
        const expDelay = Math.min(4_000, 300 * 2 ** attempt) + Math.round(Math.random() * 250);
        await new Promise((r) => setTimeout(r, expDelay));
      }
    }
    throw lastError;
  }

  async function post(body: Record<string, unknown>): Promise<ProviderResponse> {
    let { response, text } = await send(body);

    if (
      !response.ok &&
      response.status === 400 &&
      supportsMaxCompletionTokens &&
      body.max_completion_tokens !== undefined &&
      /max_completion_tokens/i.test(providerMessage(text))
    ) {
      const { max_completion_tokens: limit, ...rest } = body;
      supportsMaxCompletionTokens = false;
      console.warn('[ai] provider does not accept max_completion_tokens; using max_tokens instead');
      ({ response, text } = await send({ ...rest, max_tokens: limit }));
    }

    if (
      !response.ok &&
      response.status === 400 &&
      supportsReasoningEffort &&
      body.reasoning_effort !== undefined &&
      /reasoning_effort/i.test(providerMessage(text))
    ) {
      const { reasoning_effort: _ignored, ...rest } = body;
      supportsReasoningEffort = false;
      console.warn('[ai] provider does not accept reasoning_effort; omitting it');
      ({ response, text } = await send(rest));
    }

    if (!response.ok)
      throw toProviderError(response.status, text, response.headers.get('retry-after'));

    try {
      return JSON.parse(text) as ProviderResponse;
    } catch {
      throw new AppError(
        502,
        'AI_INVALID_RESPONSE',
        'The AI service returned a response the server could not read.',
      );
    }
  }

  function buildBody(options: ChatOptions): Record<string, unknown> {
    const limit = options.maxTokens ?? DEFAULT_MAX_TOKENS;
    const body: Record<string, unknown> = {
      model: config.model,
      messages: options.messages,
      ...(supportsMaxCompletionTokens ? { max_completion_tokens: limit } : { max_tokens: limit }),
    };
    if (options.tools && options.tools.length > 0) {
      body.tools = options.tools;
      body.tool_choice = 'auto';
    }
    if (options.responseFormat) {
      body.response_format = options.responseFormat;
    }
    if (options.meta?.task && config.baseUrl.includes('api.openai.com')) {
      body.prompt_cache_key = options.meta.task;
    }
    if (supportsReasoningEffort && options.meta?.reasoningEffort) {
      body.reasoning_effort =
        options.meta.reasoningEffort === 'minimal' ? 'low' : options.meta.reasoningEffort;
    }
    return body;
  }

  function reportUsage(usage: StreamUsage | undefined, meta: ChatOptions['meta']): void {
    if (!usage) return;
    console.log(
      `[ai] ${config.model}: ${usage.prompt_tokens ?? 0} prompt + ${usage.completion_tokens ?? 0} completion tokens`,
    );
    config.onUsage?.({
      model: config.model,
      promptTokens: usage.prompt_tokens ?? 0,
      completionTokens: usage.completion_tokens ?? 0,
      meta,
    });
  }

  /**
   * Streams the completion and forwards each text delta to `onDelta`.
   *
   * Falls back to the normal non-streaming path when streaming is turned off
   * for this client, when the provider rejects `stream: true`, or when the
   * response has no body. A fallback is not a failure: the caller receives the
   * identical ChatResult either way, only later.
   */
  async function chatStreaming(
    options: ChatOptions,
    onDelta: (text: string) => void,
  ): Promise<ChatResult | null> {
    const body = { ...buildBody(options), stream: true, stream_options: { include_usage: true } };

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
    } catch (error) {
      console.error(
        '[ai] stream request failed:',
        error instanceof Error ? error.message : String(error),
      );
      throw new AppError(
        503,
        'AI_UNAVAILABLE',
        'The AI service could not be reached. Try again shortly.',
      );
    }

    // Providers that do not implement streaming answer with a normal JSON body
    // or a 400. Neither is worth failing over — use the buffered path.
    if (!response.ok || !response.body) {
      const text = (await readLimitedResponse(response, 2 * 1024 * 1024)).toString('utf8');
      if (!response.ok) {
        // Only explicit protocol/capability incompatibility permits a buffered
        // retry here. Never double-send an auth, quota, 429 or 5xx failure.
        if (![400, 404, 405, 415, 422, 501].includes(response.status)) {
          throw toProviderError(response.status, text, response.headers.get('retry-after'));
        }
        console.warn(`[ai] stream unsupported (${response.status}); falling back to buffered chat`);
      }
      return null;
    }

    let content = '';
    const toolCalls = new ToolCallAccumulator();
    let usage: StreamUsage | undefined;

    try {
      for await (const payload of readSsePayloads(response.body)) {
        // Usage arrives in its own trailing chunk on OpenAI-compatible APIs.
        if (payload.includes('"usage"') && !payload.includes('"choices"')) {
          try {
            const parsed = JSON.parse(payload) as { usage?: StreamUsage };
            if (parsed.usage) usage = parsed.usage;
          } catch {
            // ignore malformed usage chunk
          }
          continue;
        }
        const delta = parseStreamPayload(payload);
        if (!delta) continue;
        if (delta.content) {
          content += delta.content;
          onDelta(delta.content);
        }
        if (delta.toolCall) toolCalls.add(delta.toolCall);
      }
    } catch (error) {
      // Preserve the existing mid-stream recovery contract: a partial reply is
      // not final, so recover once through the buffered path. This can incur
      // additional upstream work; unlike an explicit 429/5xx, a broken stream
      // alone does not establish a shared credential outage.
      console.error(
        '[ai] stream interrupted:',
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }

    reportUsage(usage, options.meta);

    return {
      message: {
        role: 'assistant',
        content: content || null,
        toolCalls: toolCalls.list(),
      },
      usage: usage
        ? {
            promptTokens: usage.prompt_tokens ?? 0,
            completionTokens: usage.completion_tokens ?? 0,
            totalTokens: usage.total_tokens ?? 0,
          }
        : null,
    };
  }

  async function chat(options: ChatOptions): Promise<ChatResult> {
    if (options.onDelta && streamingEnabled) {
      // Strip onDelta for the fallback so it cannot re-enter streaming.
      const streamed = await chatStreaming(options, options.onDelta);
      if (streamed) return streamed;
      const { onDelta: _ignored, ...buffered } = options;
      return chat(buffered);
    }

    const body = buildBody(options);

    const data = await post(body);
    const message = data.choices?.[0]?.message;
    if (!message) {
      throw new AppError(502, 'AI_INVALID_RESPONSE', 'The AI service returned an empty response.');
    }

    const usage = data.usage;
    // Token counts only: what was sent and received is never logged.
    reportUsage(usage, options.meta);

    return {
      message: {
        role: 'assistant',
        content: extractMessageText(message.content),
        toolCalls: parseToolCalls(message.tool_calls),
      },
      usage: usage
        ? {
            promptTokens: usage.prompt_tokens ?? 0,
            completionTokens: usage.completion_tokens ?? 0,
            totalTokens: usage.total_tokens ?? 0,
          }
        : null,
    };
  }

  async function generateObject<T>(options: GenerateObjectOptions<T>): Promise<T> {
    const jsonSchema = toStrictJsonSchema(options.schema);
    const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;

    const askForJson = async (messages: ChatMessage[]): Promise<string | null> => {
      if (supportsJsonSchema) {
        try {
          const result = await chat({
            messages,
            maxTokens,
            meta: options.meta,
            responseFormat: {
              type: 'json_schema',
              json_schema: { name: options.name, strict: true, schema: jsonSchema },
            },
          });
          return result.message.content;
        } catch (error) {
          if (!(error instanceof AppError && error.code === 'AI_PROVIDER_ERROR')) throw error;
          supportsJsonSchema = false;
          console.warn('[ai] provider rejected a strict JSON schema; using JSON mode instead');
        }
      }

      // JSON mode: the schema goes in the prompt and Zod checks the answer.
      const result = await chat({
        messages: [
          ...messages,
          {
            role: 'system',
            content: `Reply with a single JSON object and nothing else. It must match this JSON Schema:\n${JSON.stringify(jsonSchema)}`,
          },
        ],
        maxTokens,
        meta: options.meta,
        responseFormat: { type: 'json_object' },
      });
      return result.message.content;
    };

    const parse = (content: string | null) => {
      if (!content) return { ok: false as const, issues: ['The response was empty.'] };

      let text = content.trim();
      const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
      if (fenced) text = fenced[1].trim();

      const parseCandidate = (candidate: string) => {
        let value: unknown;
        try {
          value = JSON.parse(candidate);
        } catch {
          return { ok: false as const, issues: ['The response was not valid JSON.'] };
        }
        const result = options.schema.safeParse(value);
        if (result.success) return { ok: true as const, value: result.data };
        return {
          ok: false as const,
          issues: result.error.issues.map(
            (issue) => `${issue.path.map(String).join('.') || 'root'}: ${issue.message}`,
          ),
        };
      };

      const direct = parseCandidate(text);
      if (direct.ok) return direct;

      const firstBrace = text.indexOf('{');
      const lastBrace = text.lastIndexOf('}');
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        const sliced = parseCandidate(text.slice(firstBrace, lastBrace + 1));
        if (sliced.ok) return sliced;
        return sliced;
      }

      return direct;
    };

    const firstContent = await askForJson(options.messages);
    const first = parse(firstContent);
    if (first.ok) return first.value;

    // One repair attempt: tell the model exactly what was wrong.
    const retryContent = await askForJson([
      ...options.messages,
      { role: 'assistant', content: firstContent ?? '' },
      {
        role: 'user',
        content: `That answer was not usable: ${first.issues.join('; ')}. Reply again with corrected JSON that matches the required schema exactly.`,
      },
    ]);
    const retry = parse(retryContent);
    if (retry.ok) return retry.value;

    console.error(
      `[ai] structured output "${options.name}" failed validation: ${retry.issues.join('; ')}`,
    );
    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      'The AI service returned an unexpected response. Try again.',
    );
  }

  return { model: config.model, chat, generateObject };
}
