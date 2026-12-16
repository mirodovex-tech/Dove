import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { loadConfig } from '../src/config.js';
import { createAnthropicClient } from '../src/integrations/ai/anthropic.js';
import { createAiClient } from '../src/integrations/ai/client.js';
import { createConfiguredAiClient } from '../src/integrations/ai/index.js';
import {
  classifyChatComplexity,
  createRoutedAiClient,
  type RoutedSlot,
} from '../src/integrations/ai/router.js';
import type { AiClient, ChatResult } from '../src/integrations/ai/types.js';
import { AppError } from '../src/lib/errors.js';

function okChat(content: string): ChatResult {
  return { message: { role: 'assistant', content, toolCalls: [] }, usage: null };
}

function fakeClient(
  model: string,
  handler: {
    chat?: AiClient['chat'];
    generateObject?: AiClient['generateObject'];
  } = {},
): AiClient {
  return {
    model,
    async chat(opts) {
      if (handler.chat) return handler.chat(opts);
      return okChat(`ok:${model}`);
    },
    async generateObject<T>(opts: Parameters<AiClient['generateObject']>[0]): Promise<T> {
      if (handler.generateObject) return handler.generateObject<T>(opts as never);
      return { ok: true, model } as unknown as T;
    },
  };
}

describe('Multi-API AI router (10 slots)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads up to 10 AI slots plus legacy fallback from environment variables', () => {
    const env: NodeJS.ProcessEnv = { NODE_ENV: 'test' };
    for (let i = 1; i <= 10; i += 1) {
      env[`AI_SLOT_${i}_API_KEY`] = `key-${i}`;
    }

    const cfg = loadConfig(env);
    expect(cfg.ai.slots).toHaveLength(10);
    expect(cfg.ai.slots[0]).toMatchObject({
      slot: 1,
      name: 'groq-fast',
      provider: 'openai',
      complexity: 'low',
    });
    expect(cfg.ai.slots[8]).toMatchObject({
      slot: 9,
      name: 'anthropic-claude',
      provider: 'anthropic',
      complexity: 'high',
    });

    const client = createConfiguredAiClient(cfg.ai.slots);
    expect(client).not.toBeNull();
    expect(client?.model).toContain('+9 routed');
  });

  it('classifies chat turns into low, medium, and high complexity', () => {
    expect(classifyChatComplexity({ message: 'Hi!', historyCount: 0, intent: 'chat' })).toBe('low');
    expect(
      classifyChatComplexity({
        message: 'How can I stay consistent with reading?',
        historyCount: 2,
      }),
    ).toBe('medium');
    expect(
      classifyChatComplexity({
        message: 'Help me build a pricing strategy and launch roadmap for my business',
        historyCount: 0,
      }),
    ).toBe('high');
    expect(
      classifyChatComplexity({ message: 'Tell me more', historyCount: 8, intent: 'check_in' }),
    ).toBe('high');
  });

  it('routes by both task complexity and user subscription tier', async () => {
    const calls: string[] = [];
    const slots: RoutedSlot[] = [
      {
        slot: 1,
        name: 'low-slot',
        complexity: 'low',
        model: 'fast-mini',
        client: fakeClient('fast-mini', {
          chat: async () => {
            calls.push('low-slot');
            return okChat('fast');
          },
        }),
      },
      {
        slot: 5,
        name: 'med-slot',
        complexity: 'medium',
        model: 'balanced-70b',
        client: fakeClient('balanced-70b', {
          chat: async () => {
            calls.push('med-slot');
            return okChat('med');
          },
        }),
      },
      {
        slot: 8,
        name: 'high-slot',
        complexity: 'high',
        model: 'flagship',
        client: fakeClient('flagship', {
          chat: async () => {
            calls.push('high-slot');
            return okChat('high');
          },
        }),
      },
    ];

    const router = createRoutedAiClient(slots);

    // Free + high complexity starts with medium lane economically before high
    await router.chat({
      messages: [{ role: 'user', content: 'Plan my business launch' }],
      meta: { task: 'dove_chat', complexity: 'high', tier: 'free' },
    });
    // Ultra + high complexity routes straight to high lane
    await router.chat({
      messages: [{ role: 'user', content: 'Plan my business launch' }],
      meta: { task: 'dove_chat', complexity: 'high', tier: 'ultra' },
    });
    // Ultra + low complexity still uses fast low lane
    await router.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      meta: { task: 'parse_habits', complexity: 'low', tier: 'ultra' },
    });

    expect(calls).toEqual(['med-slot', 'high-slot', 'low-slot']);
  });

  it('falls back across healthy slots on error and cools down failing slots for 60s', async () => {
    let clock = 1_000_000;
    const calls: string[] = [];
    let primaryHealthy = false;

    const slots: RoutedSlot[] = [
      {
        slot: 1,
        name: 'slot-1',
        complexity: 'low',
        model: 'm1',
        client: fakeClient('m1', {
          chat: async () => {
            calls.push('slot-1');
            if (!primaryHealthy) {
              throw new AppError(502, 'AI_RATE_LIMITED', 'Rate limited');
            }
            return okChat('from-1');
          },
        }),
      },
      {
        slot: 2,
        name: 'slot-2',
        complexity: 'low',
        model: 'm2',
        client: fakeClient('m2', {
          chat: async () => {
            calls.push('slot-2');
            return okChat('from-2');
          },
        }),
      },
    ];

    const router = createRoutedAiClient(slots, { now: () => clock });

    const r1 = await router.chat({
      messages: [{ role: 'user', content: 'hi' }],
      meta: { task: 'dove_chat', complexity: 'low', tier: 'free' },
    });
    expect(r1.message.content).toBe('from-2');

    // Second call skips slot-1 immediately during 60s cooldown
    clock += 10_000;
    const r2 = await router.chat({
      messages: [{ role: 'user', content: 'hi again' }],
      meta: { task: 'dove_chat', complexity: 'low', tier: 'free' },
    });
    expect(r2.message.content).toBe('from-2');

    // After cooldown expires and slot-1 recovers, slot-1 handles the request again
    clock += 60_000;
    primaryHealthy = true;
    const r3 = await router.chat({
      messages: [{ role: 'user', content: 'recovered' }],
      meta: { task: 'dove_chat', complexity: 'low', tier: 'free' },
    });
    expect(r3.message.content).toBe('from-1');

    expect(calls).toEqual(['slot-1', 'slot-2', 'slot-2', 'slot-1']);
  });

  it('strips markdown JSON fences in OpenAI generateObject', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: '```json\n{"greeting":"hello"}\n```' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    const client = createAiClient({
      apiKey: 'test-key',
      baseUrl: 'https://api.example.com/v1',
      model: 'test-model',
      timeoutMs: 5000,
    });

    const out = await client.generateObject({
      name: 'test_obj',
      schema: z.object({ greeting: z.string() }),
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(out).toEqual({ greeting: 'hello' });
  });

  it('supports native Anthropic /v1/messages chat, tools, and structured objects', async () => {
    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      requests.push({ url: String(input), body });
      return new Response(
        JSON.stringify({
          content: [
            { type: 'text', text: 'Checking your habits.' },
            {
              type: 'tool_use',
              id: 'toolu_1',
              name: 'list_habits',
              input: { includeArchived: false },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const client = createAnthropicClient({
      apiKey: 'anthropic-test-key',
      baseUrl: 'https://api.anthropic.com/v1',
      model: 'claude-sonnet-4-20250514',
      timeoutMs: 5000,
    });

    const reply = await client.chat({
      messages: [
        { role: 'system', content: 'Be helpful.' },
        { role: 'user', content: 'List my habits' },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'list_habits',
            description: 'Lists habits',
            parameters: { type: 'object', properties: {} },
          },
        },
      ],
    });

    expect(requests[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(requests[0].body.system).toEqual([
      { type: 'text', text: 'Be helpful.', cache_control: { type: 'ephemeral' } },
    ]);
    expect(reply.message.content).toBe('Checking your habits.');
    expect(reply.message.toolCalls).toEqual([
      {
        id: 'toolu_1',
        type: 'function',
        function: {
          name: 'list_habits',
          arguments: '{"includeArchived":false}',
        },
      },
    ]);
  });

  it('smoothly escalates from cheap low-thinking models to stronger models on weak output and respects fast/deep modes', async () => {
    const calls: Array<{ slot: string; effort?: string }> = [];
    const slots: RoutedSlot[] = [
      {
        slot: 1,
        name: 'low-fast',
        complexity: 'low',
        model: 'gpt-5-mini',
        client: fakeClient('gpt-5-mini', {
          chat: async (opts) => {
            calls.push({ slot: 'low-fast', effort: opts.meta?.reasoningEffort });
            // Simulate empty/weak response when asked to escalate
            return okChat('');
          },
        }),
      },
      {
        slot: 5,
        name: 'med-balanced',
        complexity: 'medium',
        model: 'llama-3.3-70b',
        client: fakeClient('llama-3.3-70b', {
          chat: async (opts) => {
            calls.push({ slot: 'med-balanced', effort: opts.meta?.reasoningEffort });
            return okChat('Strong balanced answer');
          },
        }),
      },
      {
        slot: 8,
        name: 'high-strong',
        complexity: 'high',
        model: 'gpt-4.1',
        client: fakeClient('gpt-4.1', {
          chat: async (opts) => {
            calls.push({ slot: 'high-strong', effort: opts.meta?.reasoningEffort });
            return okChat('Deep flagship answer');
          },
        }),
      },
    ];

    const router = createRoutedAiClient(slots);

    // 1. Escalates smoothly low-fast -> med-balanced when low returns empty
    const escalated = await router.chat({
      messages: [{ role: 'user', content: 'Help me' }],
      meta: {
        task: 'dove_chat',
        complexity: 'low',
        thinkingMode: 'auto',
        tier: 'plus',
        escalateOnLowConfidence: true,
      },
    });
    expect(escalated.message.content).toBe('Strong balanced answer');
    expect(escalated.routing?.escalated).toBe(true);
    expect(escalated.routing?.lane).toBe('medium');

    // 2. Fast mode forces low complexity & skips escalation
    calls.length = 0;
    expect(
      classifyChatComplexity({
        message: 'Analyze my business launch strategy and pricing',
        historyCount: 10,
        thinkingMode: 'fast',
      }),
    ).toBe('low');
    await router.chat({
      messages: [{ role: 'user', content: 'Quick check' }],
      meta: { complexity: 'low', thinkingMode: 'fast', tier: 'ultra' },
    });
    expect(calls[0]).toEqual({ slot: 'low-fast', effort: 'low' });

    // 3. Deep mode routes straight to high lane with high reasoning effort
    calls.length = 0;
    const deep = await router.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      meta: {
        complexity: classifyChatComplexity({
          message: 'Hi',
          historyCount: 0,
          thinkingMode: 'deep',
        }),
        thinkingMode: 'deep',
        tier: 'ultra',
      },
    });
    expect(deep.message.content).toBe('Deep flagship answer');
    expect(calls[0]).toEqual({ slot: 'high-strong', effort: 'high' });
  });

  it('soft-throttles at 80% budget and gracefully strips unsupported reasoning_effort', async () => {
    const order: string[] = [];
    const slots: RoutedSlot[] = [
      {
        slot: 1,
        name: 'low-slot',
        complexity: 'low',
        model: 'flash-lite',
        client: fakeClient('flash-lite', {
          chat: async () => {
            order.push('low');
            return okChat('saved budget');
          },
        }),
      },
      {
        slot: 5,
        name: 'med-slot',
        complexity: 'medium',
        model: 'deepseek-chat',
        client: fakeClient('deepseek-chat', {
          chat: async () => {
            order.push('med');
            return okChat('med budget');
          },
        }),
      },
      {
        slot: 8,
        name: 'high-slot',
        complexity: 'high',
        model: 'gpt-4.1',
        client: fakeClient('gpt-4.1', {
          chat: async () => {
            order.push('high');
            return okChat('high');
          },
        }),
      },
    ];

    const softRouter = createRoutedAiClient(slots, {
      getBudgetState: () => ({ downgraded: false, softThrottled: true }),
    });
    const res = await softRouter.chat({
      messages: [{ role: 'user', content: 'Analyze strategy' }],
      meta: { complexity: 'high', thinkingMode: 'auto', tier: 'ultra' },
    });
    expect(order).toEqual(['med']);
    expect(res.routing?.downgraded).toBe(true);

    // reasoning_effort fallback on provider 400
    const seenBodies: Array<Record<string, unknown>> = [];
    let attempt = 0;
    vi.stubGlobal('fetch', async (_url: string | URL | Request, init?: RequestInit) => {
      attempt += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      seenBodies.push(body);
      if (attempt === 1) {
        return new Response(
          JSON.stringify({ error: { message: 'Unsupported parameter: reasoning_effort' } }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'ok', tool_calls: [] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const client = createAiClient({
      apiKey: 'test-key',
      baseUrl: 'https://api.example.com/v1',
      model: 'gpt-5-mini',
      timeoutMs: 5000,
    });
    const out = await client.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      meta: { reasoningEffort: 'low' },
    });
    expect(out.message.content).toBe('ok');
    expect(seenBodies[0].reasoning_effort).toBe('low');
    expect(seenBodies[1].reasoning_effort).toBeUndefined();
  });
});
