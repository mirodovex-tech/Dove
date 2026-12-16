import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AppError } from '../src/lib/errors.js';
import {
  createUpstreamCircuit,
  retryAfterHeaders,
  type CircuitPermit,
} from '../src/integrations/ai/upstream-circuit.js';
import { createRoutedAiClient, type RoutedSlot } from '../src/integrations/ai/router.js';
import { createConfiguredAiClient } from '../src/integrations/ai/index.js';
import { createAiClient } from '../src/integrations/ai/client.js';
import { createAnthropicClient } from '../src/integrations/ai/anthropic.js';
import type { AiClient, ChatResult } from '../src/integrations/ai/types.js';

const unavailable = () => new AppError(503, 'AI_UNAVAILABLE', 'Synthetic outage');
const limited = () => new AppError(503, 'AI_RATE_LIMITED', 'Synthetic limit');
const result = (): ChatResult => ({
  message: { role: 'assistant', content: '{"ok":true}', toolCalls: [] },
  usage: null,
});
function fixture() {
  let clock = 100_000;
  const domain = {};
  const circuit = createUpstreamCircuit([domain], () => clock);
  const acquire = (): CircuitPermit => {
    const admission = circuit.acquire(domain);
    if (!admission.permit) throw Error('Expected permit');
    return admission.permit;
  };
  return {
    circuit,
    domain,
    acquire,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}
function slot(
  id: number,
  domain: object,
  handler: () => Promise<ChatResult>,
  overrides: Partial<RoutedSlot> = {},
): RoutedSlot {
  return {
    slot: id,
    name: `synthetic-${id}`,
    model: `test-${id}`,
    complexity: 'low',
    failureDomain: domain,
    client: {
      model: 'test',
      chat: handler,
      generateObject: async () => ({ ok: true }),
    } as unknown as AiClient,
    ...overrides,
  };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('process-local upstream circuit state machine', () => {
  it.each(['AI_RATE_LIMITED', 'AI_AUTH_ERROR', 'AI_QUOTA_EXCEEDED'])(
    'opens immediately on %s',
    (code) => {
      const f = fixture();
      f.acquire().failure(new AppError(503, code, 'Synthetic failure'));
      expect(f.circuit.acquire(f.domain).permit).toBeNull();
      expect(f.circuit.snapshot()).toMatchObject({ open: 1, groups: 1, opened: 1 });
    },
  );
  it('opens after three transient failures, not after one model-specific error', () => {
    const f = fixture();
    f.acquire().failure(new AppError(502, 'AI_INVALID_RESPONSE', 'Bad synthetic JSON'));
    expect(f.circuit.snapshot().open).toBe(0);
    f.acquire().failure(unavailable());
    f.acquire().failure(unavailable());
    expect(f.circuit.snapshot().open).toBe(0);
    f.acquire().failure(unavailable());
    expect(f.circuit.snapshot().open).toBe(1);
  });
  it('expires the transient failure window and resets the count on success', () => {
    const f = fixture();
    f.acquire().failure(unavailable());
    f.advance(10001);
    f.acquire().failure(unavailable());
    f.acquire().success();
    f.acquire().failure(unavailable());
    f.acquire().failure(unavailable());
    expect(f.circuit.snapshot().open).toBe(0);
    f.acquire().failure(unavailable());
    expect(f.circuit.snapshot().open).toBe(1);
  });
  it('admits only one half-open probe under 100 simultaneous contenders', () => {
    const f = fixture();
    f.acquire().failure(limited());
    f.advance(60000);
    const contenders = Array.from({ length: 100 }, () => f.circuit.acquire(f.domain));
    expect(contenders.filter((x) => x.permit)).toHaveLength(1);
    expect(f.circuit.snapshot().halfOpen).toBe(1);
    contenders.find((x) => x.permit)!.permit!.success();
    expect(f.circuit.snapshot()).toMatchObject({ closed: 1, open: 0, halfOpen: 0, probes: 1 });
  });
  it('reopens on a failed probe and recovers after a later successful probe', () => {
    const f = fixture();
    f.acquire().failure(limited());
    f.advance(60000);
    f.acquire().failure(unavailable());
    f.advance(14999);
    expect(f.circuit.acquire(f.domain).permit).toBeNull();
    f.advance(1);
    f.acquire().success();
    expect(f.circuit.snapshot().closed).toBe(1);
  });
  it('late successes and failures cannot close or extend a newer open generation', () => {
    const f = fixture();
    const lateSuccess = f.acquire(),
      lateFailure = f.acquire(),
      trigger = f.acquire();
    trigger.failure(limited());
    lateSuccess.success();
    lateFailure.failure(new AppError(503, 'AI_AUTH_ERROR', 'Late synthetic failure'));
    expect(f.circuit.snapshot().open).toBe(1);
    f.advance(60000);
    f.acquire().success();
    expect(f.circuit.snapshot().closed).toBe(1);
  });
  it('settles permits idempotently and releases a probe on model-specific rejection', () => {
    const f = fixture();
    const p = f.acquire();
    p.failure(limited());
    p.success();
    p.failure(limited());
    expect(f.circuit.snapshot().opened).toBe(1);
    f.advance(60000);
    f.acquire().failure(new AppError(502, 'AI_PROVIDER_ERROR', 'Synthetic unsupported model'));
    expect(f.circuit.snapshot()).toMatchObject({ closed: 1, halfOpen: 0 });
  });
  it('honours bounded Retry-After and does not expose upstream identifiers', () => {
    const f = fixture();
    f.acquire().failure(
      new AppError(503, 'AI_RATE_LIMITED', 'Synthetic', undefined, { 'Retry-After': '2' }),
    );
    f.advance(1999);
    expect(f.circuit.acquire(f.domain)).toMatchObject({ permit: null, retryAfterSeconds: 1 });
    f.advance(1);
    f.acquire().success();
    expect(Object.keys(f.circuit.snapshot())).toEqual([
      'scope',
      'groups',
      'active',
      'peakPerGroup',
      'capacityRejected',
      'maxActivePerGroup',
      'closed',
      'open',
      'halfOpen',
      'blockedAttempts',
      'opened',
      'probes',
    ]);
  });
  it('rejects an unconfigured domain instead of growing a user-controlled map', () => {
    const f = fixture();
    expect(() => f.circuit.acquire({})).toThrow('Unknown configured');
  });
});

describe('same-domain fallback and hard tier/capability boundaries', () => {
  it('skips six sibling aliases and still reaches an eligible independent provider within the Fast two-attempt budget', async () => {
    const shared = {};
    const fail = vi.fn(async () => {
      throw unavailable();
    });
    const good = vi.fn(async () => result());
    const client = createRoutedAiClient([
      ...Array.from({ length: 6 }, (_, i) => slot(i + 1, shared, fail)),
      slot(7, {}, good),
    ]);
    const reply = await client.chat({ messages: [], meta: { thinkingMode: 'fast' } });
    expect(reply.routing?.slotName).toBe('synthetic-7');
    expect(fail).toHaveBeenCalledTimes(1);
    expect(good).toHaveBeenCalledTimes(1);
  });
  it('fast-fails after a group rate limit without new calls, with a Retry-After header', async () => {
    const domain = {};
    const fail = vi.fn(async () => {
      throw limited();
    });
    const client = createRoutedAiClient([slot(1, domain, fail), slot(2, domain, fail)]);
    await expect(client.chat({ messages: [] })).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });
    await expect(client.chat({ messages: [] })).rejects.toMatchObject({
      status: 503,
      code: 'AI_CIRCUIT_OPEN',
      headers: { 'Retry-After': '60' },
    });
    expect(fail).toHaveBeenCalledTimes(1);
  });
  it('shares the single half-open probe across router aliases and permits no hidden duplicate', async () => {
    let clock = 100000,
      ready = false,
      release!: () => void;
    const group = {};
    let calls = 0;
    const handler = async () => {
      calls++;
      if (!ready) throw limited();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return result();
    };
    const client = createRoutedAiClient([slot(1, group, handler), slot(2, group, handler)], {
      now: () => clock,
    });
    await expect(client.chat({ messages: [] })).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });
    clock += 60000;
    ready = true;
    const probe = client.chat({ messages: [] });
    await vi.waitFor(() => expect(calls).toBe(2));
    const overlap = await Promise.allSettled(
      Array.from({ length: 20 }, () => client.chat({ messages: [] })),
    );
    expect(
      overlap.every((x) => x.status === 'rejected' && x.reason.code === 'AI_CIRCUIT_OPEN'),
    ).toBe(true);
    expect(calls).toBe(2);
    release();
    await probe;
    expect(client.getUpstreamHealth().closed).toBe(1);
  });
  it('never uses an out-of-tier or tool-incompatible peer when a permitted group is open', async () => {
    const domain = {};
    const fail = vi.fn(async () => {
      throw limited();
    });
    const good = vi.fn(async () => result());
    const client = createRoutedAiClient([
      slot(1, domain, fail),
      slot(2, {}, good, { minTier: 'ultra' }),
      slot(3, {}, good, { supportsTools: false }),
    ]);
    const call = {
      messages: [],
      tools: [
        {
          type: 'function' as const,
          function: {
            name: 'synthetic_read',
            description: 'Read only',
            parameters: { type: 'object' },
          },
        },
      ],
      meta: { tier: 'free' as const },
    };
    await expect(client.chat(call)).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });
    await expect(client.chat(call)).rejects.toMatchObject({ code: 'AI_CIRCUIT_OPEN' });
    expect(good).not.toHaveBeenCalled();
  });
  it('allows a peer model for a model-specific error without opening its credential group', async () => {
    const domain = {};
    const bad = vi.fn(async () => {
      throw new AppError(502, 'AI_PROVIDER_ERROR', 'Synthetic unsupported model');
    });
    const good = vi.fn(async () => result());
    const client = createRoutedAiClient([slot(1, domain, bad), slot(2, domain, good)]);
    await client.chat({ messages: [] });
    expect(good).toHaveBeenCalledOnce();
    expect(client.getUpstreamHealth().open).toBe(0);
  });
  it('protects generateObject as well as chat', async () => {
    const fail = vi.fn(async () => {
      throw limited();
    });
    const peer = slot(1, {}, async () => result());
    peer.client.generateObject = fail;
    const client = createRoutedAiClient([peer]);
    const call = { messages: [], schema: z.object({ ok: z.boolean() }), name: 'synthetic' };
    await expect(client.generateObject(call)).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });
    await expect(client.generateObject(call)).rejects.toMatchObject({ code: 'AI_CIRCUIT_OPEN' });
    expect(fail).toHaveBeenCalledTimes(1);
  });
});

describe('configured transport integration, no live network', () => {
  const configuredSlot = (
    id: number,
    apiKey = 'synthetic-secret-a',
    baseUrl = 'https://same.example.invalid/v1',
  ) => ({
    slot: id,
    name: `synthetic-${id}`,
    model: `synthetic-${id}`,
    apiKey,
    baseUrl,
    provider: 'openai' as const,
    complexity: 'low' as const,
    timeoutMs: 1000,
  });
  const success = () =>
    new Response(
      JSON.stringify({ choices: [{ message: { role: 'assistant', content: '{"ok":true}' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  it('groups same-origin credentials across models and paths, without leaking keys in metadata', async () => {
    const mock = vi.fn(
      async () => new Response('{"error":{"message":"synthetic"}}', { status: 429 }),
    );
    vi.stubGlobal('fetch', mock);
    const client = createConfiguredAiClient([
      configuredSlot(1),
      configuredSlot(2, 'synthetic-secret-a', 'https://same.example.invalid/other/v1'),
    ])!;
    await expect(client.chat({ messages: [] })).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });
    expect(mock).toHaveBeenCalledTimes(1);
    expect(client.getUpstreamHealth().groups).toBe(1);
    expect(JSON.stringify({ slots: client.slots, health: client.getUpstreamHealth() })).not.toMatch(
      /synthetic-secret|same\.example|failureDomain/,
    );
  });
  it('configured fallback bypasses sibling aliases and reaches an independent origin', async () => {
    const mock = vi.fn(async (input: string | URL | Request) =>
      new URL(String(input)).hostname === 'independent.example.invalid'
        ? success()
        : new Response('{"error":{}}', { status: 429 }),
    );
    vi.stubGlobal('fetch', mock);
    const client = createConfiguredAiClient([
      configuredSlot(1),
      configuredSlot(2),
      configuredSlot(3, 'synthetic-secret-a', 'https://independent.example.invalid/v1'),
    ])!;
    expect(
      (await client.chat({ messages: [], meta: { thinkingMode: 'fast' } })).routing?.slotName,
    ).toBe('synthetic-3');
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it('does not merge different origins or credentials into one inferred group', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => success()),
    );
    const client = createConfiguredAiClient([
      configuredSlot(1),
      configuredSlot(2, 'synthetic-secret-b'),
      configuredSlot(3, 'synthetic-secret-a', 'https://other.example.invalid/v1'),
    ])!;
    expect(client.getUpstreamHealth().groups).toBe(3);
  });
  it('does not hide a second retry inside a single configured client', async () => {
    const mock = vi.fn(async () => new Response('{"error":{}}', { status: 503 }));
    vi.stubGlobal('fetch', mock);
    const client = createConfiguredAiClient([configuredSlot(1)])!;
    await expect(client.chat({ messages: [] })).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(mock).toHaveBeenCalledTimes(1);
  });
  it.each([401, 402, 429, 500, 503])(
    'does not retry streaming status %i through buffered chat',
    async (status) => {
      const mock = vi.fn(
        async () =>
          new Response('{"error":{"message":"synthetic"}}', {
            status,
            headers: { 'Retry-After': '2' },
          }),
      );
      vi.stubGlobal('fetch', mock);
      const client = createAiClient({ ...configuredSlot(1), maxRetries: 0 });
      await expect(client.chat({ messages: [], onDelta: () => {} })).rejects.toBeInstanceOf(
        AppError,
      );
      expect(mock).toHaveBeenCalledTimes(1);
    },
  );
  it('does not retry a streaming transport failure through buffered chat', async () => {
    const mock = vi.fn(async () => {
      throw Error('Synthetic disconnected socket');
    });
    vi.stubGlobal('fetch', mock);
    const client = createAiClient({ ...configuredSlot(1), maxRetries: 0 });
    await expect(client.chat({ messages: [], onDelta: () => {} })).rejects.toMatchObject({
      code: 'AI_UNAVAILABLE',
    });
    expect(mock).toHaveBeenCalledTimes(1);
  });
  it('retains explicit unsupported-stream compatibility fallback', async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 400 }))
      .mockImplementationOnce(async () => success());
    vi.stubGlobal('fetch', mock);
    const client = createAiClient({ ...configuredSlot(1), maxRetries: 0 });
    expect((await client.chat({ messages: [], onDelta: () => {} })).message.content).toBe(
      '{"ok":true}',
    );
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it.each(['openai', 'anthropic'] as const)(
    'normalizes Retry-After for %s errors',
    async (provider) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response('{"error":{}}', { status: 429, headers: { 'Retry-After': '999999' } }),
        ),
      );
      const client =
        provider === 'openai'
          ? createAiClient({ ...configuredSlot(1), maxRetries: 0 })
          : createAnthropicClient(configuredSlot(1));
      await expect(client.chat({ messages: [] })).rejects.toMatchObject({
        code: 'AI_RATE_LIMITED',
        headers: { 'Retry-After': '300' },
      });
    },
  );
  it('normalizes seconds and dates while discarding unparseable Retry-After values', () => {
    expect(retryAfterHeaders(null)).toBeUndefined();
    expect(retryAfterHeaders('do-not-reflect-this')).toBeUndefined();
    expect(retryAfterHeaders('2.1')).toEqual({ 'Retry-After': '3' });
    expect(retryAfterHeaders('0')).toEqual({ 'Retry-After': '1' });
    expect(retryAfterHeaders(new Date(120000).toUTCString(), 100000)).toEqual({
      'Retry-After': '20',
    });
    expect(retryAfterHeaders('999999')).toEqual({ 'Retry-After': '300' });
  });
});
