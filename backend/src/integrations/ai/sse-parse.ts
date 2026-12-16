import { AppError } from '../../lib/errors.js';
/**
 * Minimal parser for OpenAI-compatible streaming chat completions.
 *
 * Streaming is what removes Dove's dead air: with a non-streaming call the
 * server has nothing until the model has finished the whole reply. With
 * streaming it can forward each delta the moment it arrives, and the first
 * sentence remains provisional until the final reply passes application checks.
 *
 * The parser is deliberately separate from the client so it can be tested
 * against recorded byte streams instead of a live provider.
 */

export interface StreamDelta {
  /** Text produced since the last delta. Empty when this chunk is tool-only. */
  content: string;
  /** Present on the first chunk that carries a function call. */
  toolCall?: {
    index: number;
    id?: string;
    name?: string;
    /** Partial JSON arguments — must be concatenated across deltas. */
    argumentsDelta: string;
  };
  finishReason?: string | null;
}

export interface StreamUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

/**
 * Accumulates `tool_calls` across deltas. The provider splits them: the first
 * chunk names the function and id, later chunks append argument fragments.
 */
export class ToolCallAccumulator {
  private calls = new Map<number, { id: string; name: string; arguments: string }>();

  add(call: { index: number; id?: string; name?: string; argumentsDelta: string }): void {
    const existing = this.calls.get(call.index) ?? {
      id: '',
      name: '',
      arguments: '',
    };
    if (call.id) existing.id = call.id;
    if (call.name) existing.name = call.name;
    existing.arguments += call.argumentsDelta;
    this.calls.set(call.index, existing);
  }

  /** True when at least one function call was streamed. */
  get hasCalls(): boolean {
    return this.calls.size > 0;
  }

  /** Calls in index order, shaped like a non-streaming response. */
  list(): Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }> {
    return [...this.calls.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, call]) => ({
        id: call.id || `call_${Math.random().toString(36).slice(2, 10)}`,
        type: 'function' as const,
        function: { name: call.name, arguments: call.arguments },
      }));
  }
}

/**
 * Parses one SSE `data:` payload into a delta. Returns null for keep-alive
 * frames, the `[DONE]` marker, and anything that is not a chat completion
 * chunk.
 */
export function parseStreamPayload(raw: string): StreamDelta | null {
  const line = raw.trim();
  if (!line || line === '[DONE]') return null;

  let parsed: {
    choices?: Array<{
      delta?: {
        content?: unknown;
        tool_calls?: Array<{
          index?: number;
          id?: string;
          function?: { name?: string; arguments?: string };
        }>;
      };
      finish_reason?: string | null;
    }>;
  };
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }

  const choice = parsed.choices?.[0];
  if (!choice) return null;

  const delta = choice.delta ?? {};
  const content = typeof delta.content === 'string' ? delta.content : '';

  const rawCall = delta.tool_calls?.[0];
  const toolCall = rawCall
    ? {
        index: rawCall.index ?? 0,
        id: rawCall.id,
        name: rawCall.function?.name,
        argumentsDelta: rawCall.function?.arguments ?? '',
      }
    : undefined;

  if (!content && !toolCall && choice.finish_reason === undefined) return null;

  return { content, toolCall, finishReason: choice.finish_reason ?? null };
}

/**
 * Splits a byte stream into SSE payloads. Handles `\n\n` and `\r\n\r\n`
 * separators, multi-line `data:` fields, and comment lines starting with `:`.
 */
export async function* readSsePayloads(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let buffer = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > 2 * 1024 * 1024) {
        void reader.cancel().catch(() => {});
        throw new AppError(
          502,
          'AI_INVALID_RESPONSE',
          'The AI stream exceeded its resource limit.',
        );
      }
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        const dataLines: string[] = [];
        for (const line of frame.split(/\r?\n/)) {
          if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (dataLines.length > 0) yield dataLines.join('\n');
      }
    }

    // A final frame may arrive without a trailing blank line.
    const tail = buffer.trim();
    if (tail) {
      const dataLines: string[] = [];
      for (const line of tail.split(/\r?\n/)) {
        if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      if (dataLines.length > 0) yield dataLines.join('\n');
    }
  } finally {
    reader.releaseLock();
  }
}
