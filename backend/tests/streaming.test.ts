import { afterEach, describe, expect, it } from 'vitest';

import { createAiClient } from '../src/integrations/ai/client.js';

import {
  parseStreamPayload,
  readSsePayloads,
  ToolCallAccumulator,
  type StreamDelta,
} from '../src/integrations/ai/sse-parse.js';
import { createSpokenDeltaExtractor } from '../src/integrations/ai/speech.js';

/** Builds a ReadableStream from string chunks, delivered as given. */
function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<string[]> {
  const out: string[] = [];
  for await (const payload of readSsePayloads(stream)) out.push(payload);
  return out;
}

describe('readSsePayloads', () => {
  it('splits frames on blank lines', async () => {
    const payloads = await collect(
      streamOf(['data: {"a":1}\n\n', 'data: {"b":2}\n\n', 'data: [DONE]\n\n']),
    );
    expect(payloads).toEqual(['{"a":1}', '{"b":2}', '[DONE]']);
  });

  it('reassembles a frame split across network chunks', async () => {
    const payloads = await collect(streamOf(['data: {"a"', ':1}\n\n']));
    expect(payloads).toEqual(['{"a":1}']);
  });

  it('handles CRLF separators', async () => {
    const payloads = await collect(streamOf(['data: {"a":1}\r\n\r\n']));
    expect(payloads).toEqual(['{"a":1}']);
  });

  it('ignores comment keep-alives', async () => {
    const payloads = await collect(streamOf([': ping\n\n', 'data: {"a":1}\n\n']));
    expect(payloads).toEqual(['{"a":1}']);
  });

  it('emits a trailing frame with no blank line', async () => {
    const payloads = await collect(streamOf(['data: {"a":1}']));
    expect(payloads).toEqual(['{"a":1}']);
  });
});

describe('parseStreamPayload', () => {
  it('reads a content delta', () => {
    const delta = parseStreamPayload(
      JSON.stringify({ choices: [{ delta: { content: 'Hello' } }] }),
    );
    expect(delta?.content).toBe('Hello');
  });

  it('ignores the done marker', () => {
    expect(parseStreamPayload('[DONE]')).toBeNull();
  });

  it('ignores a keep-alive frame', () => {
    expect(parseStreamPayload('')).toBeNull();
  });

  it('survives malformed json instead of throwing', () => {
    expect(() => parseStreamPayload('{not json')).not.toThrow();
    expect(parseStreamPayload('{not json')).toBeNull();
  });

  it('reads a tool call delta', () => {
    const delta = parseStreamPayload(
      JSON.stringify({
        choices: [
          {
            delta: {
              tool_calls: [
                { index: 0, id: 'call_1', function: { name: 'log_checkin', arguments: '{"ha' } },
              ],
            },
          },
        ],
      }),
    );
    expect(delta?.toolCall).toEqual({
      index: 0,
      id: 'call_1',
      name: 'log_checkin',
      argumentsDelta: '{"ha',
    });
  });
});

describe('ToolCallAccumulator', () => {
  it('joins split argument fragments into one call', () => {
    const acc = new ToolCallAccumulator();
    const deltas: StreamDelta[] = [
      {
        content: '',
        toolCall: { index: 0, id: 'c1', name: 'log_checkin', argumentsDelta: '{"habit' },
      },
      { content: '', toolCall: { index: 0, argumentsDelta: 'Id":7' } },
      { content: '', toolCall: { index: 0, argumentsDelta: '}' } },
    ];
    for (const d of deltas) if (d.toolCall) acc.add(d.toolCall);

    expect(acc.hasCalls).toBe(true);
    const calls = acc.list();
    expect(calls).toHaveLength(1);
    expect(calls[0].function.name).toBe('log_checkin');
    expect(calls[0].function.arguments).toBe('{"habitId":7}');
  });

  it('keeps parallel calls apart and in order', () => {
    const acc = new ToolCallAccumulator();
    acc.add({ index: 1, id: 'c2', name: 'second', argumentsDelta: '{}' });
    acc.add({ index: 0, id: 'c1', name: 'first', argumentsDelta: '{}' });
    expect(acc.list().map((c) => c.function.name)).toEqual(['first', 'second']);
  });

  it('reports no calls when none streamed', () => {
    expect(new ToolCallAccumulator().hasCalls).toBe(false);
  });

  it('gives an unnamed call a usable id rather than undefined', () => {
    const acc = new ToolCallAccumulator();
    acc.add({ index: 0, name: 'x', argumentsDelta: '{}' });
    expect(typeof acc.list()[0].id).toBe('string');
    expect(acc.list()[0].id.length).toBeGreaterThan(0);
  });
});

describe('createSpokenDeltaExtractor', () => {
  const body = 'You are at 2 of 3 habits. One left to go.';
  const full = JSON.stringify({
    bubble_mood: 'encouraging',
    cards: [{ type: 'dove_message', title: 'Morning', body, items: null }],
    quick_replies: ['Show my habits'],
  });

  it('speaks sentences out of streamed json', () => {
    const ex = createSpokenDeltaExtractor();
    const out: string[] = [];
    for (const chunk of full.match(/.{1,7}/g) ?? []) out.push(...ex.push(chunk));
    out.push(...ex.flush());
    expect(out).toEqual(['You are at 2 of 3 habits.', 'One left to go.']);
  });

  it('speaks the first sentence before the body string has closed', () => {
    const ex = createSpokenDeltaExtractor();
    const partial = `{"cards":[{"type":"dove_message","title":"Morning","body":"${body.slice(0, 26)}`;
    expect(ex.push(partial)).toEqual(['You are at 2 of 3 habits.']);
  });

  it('never speaks a partial sentence', () => {
    const ex = createSpokenDeltaExtractor();
    expect(ex.push('{"cards":[{"body":"Half a senten')).toEqual([]);
  });

  it('does not repeat a sentence across deltas', () => {
    const ex = createSpokenDeltaExtractor();
    const first = ex.push('{"cards":[{"body":"First sentence here. Second wor');
    const second = ex.push('d continues on. Third one now.');
    const all = [...first, ...second];
    expect(new Set(all).size).toBe(all.length);
  });

  it('does not speak titles', () => {
    const ex = createSpokenDeltaExtractor();
    expect(ex.push('{"cards":[{"title":"Morning","body":"')).toEqual([]);
  });

  it('handles escaped quotes inside a body', () => {
    const ex = createSpokenDeltaExtractor();
    const out = ex.push('{"cards":[{"body":"He said \\"go\\" and left. Next one."');
    expect(out.join(' ')).toContain('He said');
    expect(out.join(' ')).not.toContain('\\');
  });

  it('returns nothing when fed text that is not a Dove reply', () => {
    const ex = createSpokenDeltaExtractor();
    expect([...ex.push('just some prose'), ...ex.flush()]).toEqual([]);
  });
});

/**
 * End-to-end behaviour of the streaming client against a fake provider.
 * These cover the fallbacks specifically: a provider that rejects streaming,
 * one that dies mid-reply, and one that does not support it at all.
 */
describe('streaming chat client', () => {
  const realFetch = globalThis.fetch;
  const delta = (t: string) =>
    `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`;

  const client = () =>
    createAiClient({
      apiKey: 'k',
      baseUrl: 'https://provider.test/v1',
      model: 'test-model',
      timeoutMs: 5000,
      maxRetries: 0,
    });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('delivers deltas and reassembles the full reply', async () => {
    const body = new ReadableStream({
      start(c) {
        const enc = new TextEncoder();
        for (const ch of [delta('Hel'), delta('lo')]) c.enqueue(enc.encode(ch));
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      },
    });
    globalThis.fetch = (async () => new Response(body, { status: 200 })) as typeof fetch;

    const spoken: string[] = [];
    const result = await client().chat({
      messages: [{ role: 'user', content: 'hi' }],
      onDelta: (t) => spoken.push(t),
    });

    expect(spoken).toEqual(['Hel', 'lo']);
    expect(result.message.content).toBe('Hello');
  });

  it('falls back to buffered when the provider rejects streaming', async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return calls === 1
        ? new Response('streaming unsupported', { status: 400 })
        : new Response(JSON.stringify({ choices: [{ message: { content: 'buffered answer' } }] }), {
            status: 200,
          });
    }) as typeof fetch;

    const spoken: string[] = [];
    const result = await client().chat({
      messages: [{ role: 'user', content: 'hi' }],
      onDelta: (t) => spoken.push(t),
    });

    expect(result.message.content).toBe('buffered answer');
    // A fallback must not leave half a thought spoken.
    expect(spoken).toEqual([]);
  });

  it('recovers from a stream that dies mid-reply', async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls === 1) {
        const body = new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode(delta('partial')));
            c.error(new Error('connection reset'));
          },
        });
        return new Response(body, { status: 200 });
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: 'recovered' } }] }), {
        status: 200,
      });
    }) as typeof fetch;

    const result = await client().chat({
      messages: [{ role: 'user', content: 'hi' }],
      onDelta: () => {},
    });
    expect(result.message.content).toBe('recovered');
  });

  it('does not stream when onDelta is not supplied', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'plain' } }],
          usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
        }),
        { status: 200 },
      )) as typeof fetch;

    const result = await client().chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(result.message.content).toBe('plain');
    expect(result.usage?.totalTokens).toBe(3);
  });

  it('reassembles tool calls streamed in fragments', async () => {
    const body = new ReadableStream({
      start(c) {
        const enc = new TextEncoder();
        c.enqueue(
          enc.encode(
            `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'log_checkin', arguments: '{"habit' } }] } }] })}\n\n`,
          ),
        );
        c.enqueue(
          enc.encode(
            `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'Id":7}' } }] } }] })}\n\n`,
          ),
        );
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      },
    });
    globalThis.fetch = (async () => new Response(body, { status: 200 })) as typeof fetch;

    const result = await client().chat({
      messages: [{ role: 'user', content: 'done running' }],
      onDelta: () => {},
    });
    expect(result.message.toolCalls[0]?.function.name).toBe('log_checkin');
    expect(result.message.toolCalls[0]?.function.arguments).toBe('{"habitId":7}');
  });
});
