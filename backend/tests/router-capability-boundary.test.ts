import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createRoutedAiClient, type RoutedSlot } from '../src/integrations/ai/router.js';
import { createConfiguredAiClient } from '../src/integrations/ai/index.js';
import type { AiClient, ChatResult } from '../src/integrations/ai/types.js';
import { AppError } from '../src/lib/errors.js';
const ok = (): ChatResult => ({
  message: { role: 'assistant', content: '{"ok":true}', toolCalls: [] },
  usage: null,
});
const tool = {
  type: 'function' as const,
  function: {
    name: 'read_example',
    description: 'Read only',
    parameters: { type: 'object', properties: {} },
  },
};
function fixture() {
  const chat = vi.fn(async () => ok());
  const generateObject = vi.fn(async () => ({ ok: true }));
  const client = { model: 'scripted-slot', chat, generateObject } as unknown as AiClient;
  const slot: RoutedSlot = {
    slot: 1,
    name: 'test-slot',
    model: 'scripted-slot',
    complexity: 'low',
    supportsTools: true,
    supportsJson: true,
    minTier: 'free',
    client,
  };
  return { chat, generateObject, slot };
}
afterEach(() => vi.unstubAllGlobals());

describe('fail closed on declared router capability/access boundaries', () => {
  it('never falls back to a slot marked as not supporting tools when every slot is incompatible', async () => {
    const { slot, chat } = fixture();
    slot.supportsTools = false;
    const router = createRoutedAiClient([slot]);
    await expect(
      router.chat({ messages: [], tools: [tool], meta: { tier: 'free' } }),
    ).rejects.toMatchObject({ code: 'AI_NO_COMPATIBLE_SLOT' });
    expect(chat).not.toHaveBeenCalled();
  });
  it('never sends JSON requests to slots explicitly marked as lacking structured-output support', async () => {
    const { slot, chat, generateObject } = fixture();
    slot.supportsJson = false;
    const router = createRoutedAiClient([slot]);
    await expect(
      router.chat({ messages: [], responseFormat: { type: 'json_object' } }),
    ).rejects.toMatchObject({ code: 'AI_NO_COMPATIBLE_SLOT' });
    await expect(
      router.generateObject({ messages: [], schema: z.object({ ok: z.boolean() }), name: 'check' }),
    ).rejects.toMatchObject({ code: 'AI_NO_COMPATIBLE_SLOT' });
    expect(chat).not.toHaveBeenCalled();
    expect(generateObject).not.toHaveBeenCalled();
  });
  it('respects an explicit JSON capability need even without imposing a new provider response_format', async () => {
    const { slot, chat } = fixture();
    slot.supportsJson = false;
    const router = createRoutedAiClient([slot]);
    expect(router.getCandidateOrder({ requiresJson: true })).toEqual([]);
    await expect(router.chat({ messages: [], meta: { requiresJson: true } })).rejects.toMatchObject(
      { code: 'AI_NO_COMPATIBLE_SLOT' },
    );
    expect(chat).not.toHaveBeenCalled();
  });
  it('does not re-admit out-of-tier slots when no eligible slot exists', async () => {
    const { slot, chat } = fixture();
    slot.minTier = 'ultra';
    const router = createRoutedAiClient([slot]);
    expect(router.getCandidateOrder({ tier: 'free' })).toEqual([]);
    await expect(router.chat({ messages: [], meta: { tier: 'free' } })).rejects.toMatchObject({
      code: 'AI_NO_COMPATIBLE_SLOT',
    });
    expect(chat).not.toHaveBeenCalled();
  });
  it('does not fall back to an incompatible slot after the only compatible one fails', async () => {
    const first = fixture(),
      second = fixture();
    second.slot = { ...second.slot, slot: 2, name: 'incompatible', supportsTools: false };
    first.chat.mockRejectedValue(new AppError(503, 'AI_RATE_LIMITED', 'Rate limited'));
    const router = createRoutedAiClient([first.slot, second.slot]);
    await expect(router.chat({ messages: [], tools: [tool] })).rejects.toMatchObject({
      code: 'AI_RATE_LIMITED',
    });
    expect(first.chat).toHaveBeenCalledTimes(1);
    expect(second.chat).not.toHaveBeenCalled();
  });
  it('still falls back once to an eligible compatible peer without invoking an out-of-tier slot', async () => {
    const first = fixture(),
      second = fixture(),
      third = fixture();
    second.slot = { ...second.slot, slot: 2, name: 'compatible-peer' };
    third.slot = { ...third.slot, slot: 3, name: 'out-of-tier', minTier: 'ultra' };
    first.chat.mockRejectedValue(new AppError(503, 'AI_RATE_LIMITED', 'Rate limited'));
    const result = await createRoutedAiClient([first.slot, second.slot, third.slot]).chat({
      messages: [],
      tools: [tool],
      meta: { tier: 'free' },
    });
    expect(result.routing?.slotName).toBe('compatible-peer');
    expect(first.chat).toHaveBeenCalledTimes(1);
    expect(second.chat).toHaveBeenCalledTimes(1);
    expect(third.chat).not.toHaveBeenCalled();
  });
  it.each(['tools', 'json', 'tier'] as const)(
    'enforces %s metadata even for one configured slot, before any network request',
    async (kind) => {
      const fetchMock = vi.fn(() => {
        throw Error('No network expected');
      });
      vi.stubGlobal('fetch', fetchMock);
      const client = createConfiguredAiClient([
        {
          slot: 1,
          name: 'single',
          model: 'test-only',
          apiKey: 'synthetic-key',
          baseUrl: 'https://invalid.example/v1',
          timeoutMs: 1000,
          provider: 'openai',
          complexity: 'low',
          minTier: kind === 'tier' ? 'ultra' : 'free',
          supportsTools: kind !== 'tools',
          supportsJson: kind !== 'json',
        },
      ])!;
      await expect(
        client.chat({
          messages: [],
          ...(kind === 'tools' ? { tools: [tool] } : {}),
          ...(kind === 'json' ? { responseFormat: { type: 'json_object' } } : {}),
          meta: { tier: 'free' },
        }),
      ).rejects.toMatchObject({ code: 'AI_NO_COMPATIBLE_SLOT' });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it('retains legacy unknown-capability compatibility, without claiming the capabilities were verified', async () => {
    const { slot, chat } = fixture();
    delete slot.supportsTools;
    delete slot.supportsJson;
    await createRoutedAiClient([slot]).chat({
      messages: [],
      tools: [tool],
      responseFormat: { type: 'json_object' },
    });
    expect(chat).toHaveBeenCalledTimes(1);
  });
});
