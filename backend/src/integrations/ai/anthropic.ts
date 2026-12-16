import { readLimitedResponse } from '../../lib/limited-response.js';
import { AppError } from '../../lib/errors.js';
import { retryAfterHeaders } from './upstream-circuit.js';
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

export type AnthropicClientConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  onUsage?: (report: AiUsageReport) => void;
};

type AnthropicContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> };

type AnthropicResponse = {
  content?: AnthropicContentBlock[];
  usage?: { input_tokens?: number; output_tokens?: number };
};

function redact(text: string): string {
  return text.replace(/[A-Za-z0-9_-]{24,}/g, '***').slice(0, 300);
}

function toProviderError(
  status: number,
  bodyText: string,
  retryAfter: string | null = null,
): AppError {
  const headers = retryAfterHeaders(retryAfter);
  console.error(`[ai:anthropic] provider returned ${status}: ${redact(bodyText)}`);
  if (status === 401 || status === 403) {
    return new AppError(502, 'AI_AUTH_ERROR', 'The Anthropic API rejected the server key.');
  }
  if (status === 402)
    return new AppError(
      503,
      'AI_QUOTA_EXCEEDED',
      'The AI provider credits are exhausted.',
      undefined,
      headers,
    );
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

function toAnthropicMessages(messages: ChatMessage[]) {
  const systemParts: string[] = [];
  const converted: Array<{ role: 'user' | 'assistant'; content: unknown }> = [];

  for (const msg of messages) {
    if (msg.role === 'system') {
      systemParts.push(msg.content);
      continue;
    }
    if (msg.role === 'user') {
      converted.push({ role: 'user', content: msg.content });
      continue;
    }
    if (msg.role === 'assistant') {
      const blocks: Array<Record<string, unknown>> = [];
      if (msg.content) blocks.push({ type: 'text', text: msg.content });
      if (msg.tool_calls) {
        for (const call of msg.tool_calls) {
          let input: Record<string, unknown> = {};
          try {
            input = JSON.parse(call.function.arguments) as Record<string, unknown>;
          } catch {
            input = {};
          }
          blocks.push({
            type: 'tool_use',
            id: call.id,
            name: call.function.name,
            input,
          });
        }
      }
      converted.push({
        role: 'assistant',
        content: blocks.length > 0 ? blocks : (msg.content ?? ''),
      });
      continue;
    }
    if (msg.role === 'tool') {
      const block = {
        type: 'tool_result',
        tool_use_id: msg.tool_call_id,
        content: msg.content,
      };
      const prev = converted[converted.length - 1];
      if (prev && prev.role === 'user' && Array.isArray(prev.content)) {
        (prev.content as unknown[]).push(block);
      } else {
        converted.push({ role: 'user', content: [block] });
      }
    }
  }

  return {
    system: systemParts.join('\n\n').trim() || undefined,
    messages: converted,
  };
}

/**
 * Native Anthropic `/v1/messages` client implementing the shared `AiClient` interface.
 */
export function createAnthropicClient(config: AnthropicClientConfig): AiClient {
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/messages`;

  async function send(body: Record<string, unknown>): Promise<AnthropicResponse> {
    let response: Response;
    let text: string;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
      text = (await readLimitedResponse(response, 2 * 1024 * 1024)).toString('utf8');
    } catch (error) {
      if (error instanceof AppError) throw error;
      console.error(
        '[ai:anthropic] request failed:',
        error instanceof Error ? error.message : String(error),
      );
      throw new AppError(
        503,
        'AI_UNAVAILABLE',
        'The AI service could not be reached. Try again shortly.',
      );
    }

    if (!response.ok)
      throw toProviderError(response.status, text, response.headers.get('retry-after'));

    try {
      return JSON.parse(text) as AnthropicResponse;
    } catch {
      throw new AppError(
        502,
        'AI_INVALID_RESPONSE',
        'The AI service returned a response the server could not read.',
      );
    }
  }

  async function chat(options: ChatOptions): Promise<ChatResult> {
    const { system, messages } = toAnthropicMessages(options.messages);
    const body: Record<string, unknown> = {
      model: config.model,
      max_tokens: options.maxTokens ?? 900,
      messages,
      ...(system
        ? {
            system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          }
        : {}),
    };
    if (options.tools && options.tools.length > 0) {
      body.tools = options.tools.map((tool) => ({
        name: tool.function.name,
        description: tool.function.description,
        input_schema: tool.function.parameters,
      }));
    }

    const data = await send(body);
    const blocks = data.content ?? [];
    const textParts: string[] = [];
    const toolCalls: ToolCall[] = [];

    for (const block of blocks) {
      if (block.type === 'text') {
        textParts.push(block.text);
      } else if (block.type === 'tool_use') {
        toolCalls.push({
          id: block.id,
          type: 'function',
          function: {
            name: block.name,
            arguments: JSON.stringify(block.input ?? {}),
          },
        });
      }
    }

    const usage = data.usage;
    if (usage) {
      console.log(
        `[ai:anthropic] ${config.model}: ${usage.input_tokens ?? 0} prompt + ${usage.output_tokens ?? 0} completion tokens`,
      );
      config.onUsage?.({
        model: config.model,
        promptTokens: usage.input_tokens ?? 0,
        completionTokens: usage.output_tokens ?? 0,
        meta: options.meta,
      });
    }

    return {
      message: {
        role: 'assistant',
        content: textParts.length > 0 ? textParts.join('\n') : null,
        toolCalls,
      },
      usage: usage
        ? {
            promptTokens: usage.input_tokens ?? 0,
            completionTokens: usage.output_tokens ?? 0,
            totalTokens: (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0),
          }
        : null,
    };
  }

  async function generateObject<T>(options: GenerateObjectOptions<T>): Promise<T> {
    const jsonSchema = toStrictJsonSchema(options.schema);
    const maxTokens = options.maxTokens ?? 900;

    const ask = async (messages: ChatMessage[]) => {
      const result = await chat({
        messages: [
          ...messages,
          {
            role: 'system',
            content: `Reply with a single valid JSON object and nothing else. Do not wrap in markdown. Match this JSON Schema:\n${JSON.stringify(jsonSchema)}`,
          },
        ],
        maxTokens,
        meta: options.meta,
      });
      return result.message.content;
    };

    const parse = (content: string | null) => {
      if (!content) return { ok: false as const, issues: ['The response was empty.'] };
      let text = content.trim();
      const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
      if (fenced) text = fenced[1].trim();
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch {
        return { ok: false as const, issues: ['The response was not valid JSON.'] };
      }
      const parsed = options.schema.safeParse(value);
      if (parsed.success) return { ok: true as const, value: parsed.data };
      return {
        ok: false as const,
        issues: parsed.error.issues.map(
          (issue) => `${issue.path.map(String).join('.') || 'root'}: ${issue.message}`,
        ),
      };
    };

    const firstRaw = await ask(options.messages);
    const first = parse(firstRaw);
    if (first.ok) return first.value;

    const retryRaw = await ask([
      ...options.messages,
      { role: 'assistant', content: firstRaw ?? '' },
      {
        role: 'user',
        content: `Fix the JSON to satisfy: ${first.issues.join('; ')}. Reply with JSON only.`,
      },
    ]);
    const retry = parse(retryRaw);
    if (retry.ok) return retry.value;

    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      'The AI service returned an unexpected response. Try again.',
    );
  }

  return { model: config.model, chat, generateObject };
}
