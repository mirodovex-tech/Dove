import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createAiClient } from '../src/integrations/ai/client.js';
import { toStrictJsonSchema } from '../src/integrations/ai/json-schema.js';

const API_KEY = 'sk-test-secret-key-value-1234567890';

const client = createAiClient({
  apiKey: API_KEY,
  baseUrl: 'https://api.example.com/v1/',
  model: 'test-model',
  timeoutMs: 5000,
});

type Sent = { url: string; body: Record<string, unknown>; headers: Record<string, string> };

/** Replaces `fetch` with a stand-in and records what was sent. */
function mockFetch(reply: (body: Record<string, unknown>) => { status?: number; body: unknown }) {
  const sent: Sent[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      sent.push({
        url: String(url),
        body,
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      const { status = 200, body: responseBody } = reply(body);
      return new Response(
        typeof responseBody === 'string' ? responseBody : JSON.stringify(responseBody),
        { status, headers: { 'Content-Type': 'application/json' } },
      );
    }),
  );
  return sent;
}

function completion(content: string | null, toolCalls: unknown[] = []) {
  return {
    choices: [{ message: { content, tool_calls: toolCalls } }],
    usage: { prompt_tokens: 12, completion_tokens: 7, total_tokens: 19 },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('toStrictJsonSchema', () => {
  it('requires every property and forbids extra ones', () => {
    const schema = z.object({
      name: z.string(),
      note: z.string().nullable(),
    });

    expect(toStrictJsonSchema(schema)).toMatchObject({
      type: 'object',
      properties: { name: { type: 'string' }, note: { type: ['string', 'null'] } },
      required: ['name', 'note'],
      additionalProperties: false,
    });
  });

  it('turns literals into single-value enums', () => {
    const schema = z.object({ type: z.literal('daily') });

    expect(toStrictJsonSchema(schema)).toMatchObject({
      properties: { type: { type: 'string', enum: ['daily'] } },
    });
  });

  it('drops keywords that providers reject, and keeps descriptions', () => {
    const schema = z.object({
      name: z.string().min(1).max(80).describe('The name.'),
      count: z.number().int().min(1).max(7),
      days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
      color: z.string().regex(/^#[0-9a-f]{6}$/),
    });

    const result = toStrictJsonSchema(schema);
    const serialized = JSON.stringify(result);

    expect(serialized).not.toMatch(/minLength|maxLength|minimum|maximum|minItems|maxItems|pattern/);
    expect(result).toMatchObject({
      properties: {
        name: { type: 'string', description: 'The name.' },
        count: { type: 'integer' },
        days: { type: 'array', items: { type: 'integer' } },
        color: { type: 'string' },
      },
      required: ['name', 'count', 'days', 'color'],
    });
  });

  it('normalises nested objects too', () => {
    const schema = z.object({ items: z.array(z.object({ id: z.string() })) });

    expect(toStrictJsonSchema(schema)).toMatchObject({
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: { id: { type: 'string' } },
            required: ['id'],
            additionalProperties: false,
          },
        },
      },
    });
  });
});

describe('AiClient.chat', () => {
  it('posts to the chat-completions endpoint with the key and token cap', async () => {
    const sent = mockFetch(() => ({ body: completion('Hello!') }));

    const result = await client.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      maxTokens: 300,
    });

    expect(sent[0].url).toBe('https://api.example.com/v1/chat/completions');
    expect(sent[0].headers.Authorization).toBe(`Bearer ${API_KEY}`);
    expect(sent[0].body).toMatchObject({
      model: 'test-model',
      messages: [{ role: 'user', content: 'Hi' }],
      max_completion_tokens: 300,
    });
    expect(result.message.content).toBe('Hello!');
    expect(result.usage).toEqual({ promptTokens: 12, completionTokens: 7, totalTokens: 19 });
  });

  it('passes tools through and reads tool calls back', async () => {
    const sent = mockFetch(() => ({
      body: completion(null, [
        {
          id: 'call_1',
          type: 'function',
          function: { name: 'list_habits', arguments: '{"includeArchived":false}' },
        },
      ]),
    }));

    const result = await client.chat({
      messages: [{ role: 'user', content: 'What are my habits?' }],
      tools: [
        {
          type: 'function',
          function: {
            name: 'list_habits',
            description: 'List habits',
            parameters: { type: 'object' },
          },
        },
      ],
    });

    expect(sent[0].body.tool_choice).toBe('auto');
    expect(sent[0].body.tools).toHaveLength(1);
    expect(result.message.toolCalls).toEqual([
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'list_habits', arguments: '{"includeArchived":false}' },
      },
    ]);
  });

  it('maps a rejected key to a 502 and never echoes the key', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch(() => ({
      status: 401,
      body: { error: { message: `Incorrect API key provided: ${API_KEY}` } },
    }));

    const error = await client
      .chat({ messages: [{ role: 'user', content: 'Hi' }] })
      .catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 502, code: 'AI_AUTH_ERROR' });
    expect(JSON.stringify(error)).not.toContain(API_KEY);
    const logged = consoleError.mock.calls.flat().join(' ');
    expect(logged).not.toContain(API_KEY);
    expect(logged).toContain('***');
  });

  it.each([
    [402, 503, 'AI_QUOTA_EXCEEDED'],
    [429, 503, 'AI_RATE_LIMITED'],
    [400, 502, 'AI_PROVIDER_ERROR'],
    [500, 503, 'AI_UNAVAILABLE'],
  ])('maps provider status %i to a %i', async (providerStatus, status, code) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch(() => ({ status: providerStatus, body: { error: { message: 'nope' } } }));

    const error = await client
      .chat({ messages: [{ role: 'user', content: 'Hi' }] })
      .catch((e: unknown) => e);

    expect(error).toMatchObject({ status, code });
  });

  it('retries once on transient 503 when maxRetries is enabled', async () => {
    const retryingClient = createAiClient({
      apiKey: API_KEY,
      baseUrl: 'https://api.example.com/v1/',
      model: 'test-model',
      timeoutMs: 5000,
      maxRetries: 1,
    });
    let attempt = 0;
    mockFetch(() => {
      attempt += 1;
      if (attempt === 1) return { status: 503, body: { error: { message: 'busy' } } };
      return { body: completion('Recovered!') };
    });

    const result = await retryingClient.chat({ messages: [{ role: 'user', content: 'Hi' }] });
    expect(attempt).toBe(2);
    expect(result.message.content).toBe('Recovered!');
  });

  it('reports a network failure as unavailable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('fetch failed');
      }),
    );

    const error = await client
      .chat({ messages: [{ role: 'user', content: 'Hi' }] })
      .catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 503, code: 'AI_UNAVAILABLE' });
  });

  it('switches to max_tokens when a provider rejects max_completion_tokens', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const sent = mockFetch((body) => {
      if (body.max_completion_tokens !== undefined) {
        return {
          status: 400,
          body: { error: { message: "Unsupported parameter: 'max_completion_tokens'." } },
        };
      }
      return { body: completion('Hello!') };
    });

    const first = await client.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      maxTokens: 250,
    });
    const second = await client.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      maxTokens: 250,
    });

    expect(first.message.content).toBe('Hello!');
    expect(second.message.content).toBe('Hello!');
    expect(sent).toHaveLength(3);
    expect(sent[1].body.max_tokens).toBe(250);
    expect(sent[1].body.max_completion_tokens).toBeUndefined();
    // The switch is remembered.
    expect(sent[2].body.max_tokens).toBe(250);
    expect(sent[2].body.max_completion_tokens).toBeUndefined();
  });

  it('reports an unreadable success body', async () => {
    mockFetch(() => ({ body: 'not json at all' }));

    const error = await client
      .chat({ messages: [{ role: 'user', content: 'Hi' }] })
      .catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 502, code: 'AI_INVALID_RESPONSE' });
  });
});

describe('AiClient.generateObject', () => {
  const schema = z.object({
    name: z.string(),
    days: z.array(z.number().int().min(0).max(6)),
  });

  it('asks for a strict JSON schema and returns the validated answer', async () => {
    const sent = mockFetch(() => ({ body: completion('{"name":"Run","days":[1,3,5]}') }));

    const result = await client.generateObject({
      name: 'habit',
      schema,
      messages: [{ role: 'user', content: 'run three days a week' }],
    });

    expect(result).toEqual({ name: 'Run', days: [1, 3, 5] });
    expect(sent[0].body.response_format).toMatchObject({
      type: 'json_schema',
      json_schema: { name: 'habit', strict: true },
    });
    expect(JSON.stringify(sent[0].body.response_format)).toContain('"additionalProperties":false');
  });

  it('retries once when the first answer does not fit the schema', async () => {
    const sent = mockFetch((body) => {
      const isRetry = JSON.stringify(body.messages).includes('not usable');
      return {
        body: completion(
          isRetry ? '{"name":"Run","days":[1]}' : '{"name":"Run","days":["Monday"]}',
        ),
      };
    });

    const result = await client.generateObject({
      name: 'habit',
      schema,
      messages: [{ role: 'user', content: 'run on Monday' }],
    });

    expect(result).toEqual({ name: 'Run', days: [1] });
    expect(sent).toHaveLength(2);
  });

  it('gives up after a second bad answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch(() => ({ body: completion('{"name":"Run","days":["Monday"]}') }));

    const error = await client
      .generateObject({ name: 'habit', schema, messages: [{ role: 'user', content: 'run' }] })
      .catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 502, code: 'AI_INVALID_RESPONSE' });
  });

  it('falls back to JSON mode when the provider rejects a strict schema', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const sent = mockFetch((body) => {
      const format = body.response_format as { type: string };
      if (format.type === 'json_schema') {
        return {
          status: 400,
          body: { error: { message: "Unsupported parameter: 'response_format'" } },
        };
      }
      return { body: completion('{"name":"Run","days":[]}') };
    });

    const first = await client.generateObject({
      name: 'habit',
      schema,
      messages: [{ role: 'user', content: 'run' }],
    });
    const second = await client.generateObject({
      name: 'habit',
      schema,
      messages: [{ role: 'user', content: 'run' }],
    });

    expect(first).toEqual({ name: 'Run', days: [] });
    expect(second).toEqual({ name: 'Run', days: [] });
    expect(sent.map((call) => (call.body.response_format as { type: string }).type)).toEqual([
      'json_schema',
      'json_object',
      'json_object',
    ]);
  });
});
