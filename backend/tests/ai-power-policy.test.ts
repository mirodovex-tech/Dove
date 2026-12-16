import { describe, expect, it } from 'vitest';
import { aiPowerFor } from '../src/integrations/ai/power-policy.js';
import { selectConversationContext } from '../src/integrations/ai/conversation-context.js';
import { createRoutedAiClient, type RoutedSlot } from '../src/integrations/ai/router.js';
import type { AiClient, ChatOptions } from '../src/integrations/ai/types.js';
const tiers = ['free', 'mid', 'plus', 'ultra'] as const;

describe('tier power budgets, not weaker safety', () => {
  it.each(tiers)('keeps fast/simple turns lean on %s', (tier) => {
    expect(aiPowerFor(tier, 'low', 'fast')).toEqual({
      historyCharacters: 8000,
      historyMessages: 8,
      outputTokens: 1000,
      reasoningEffort: 'low',
    });
    expect(aiPowerFor(tier, 'low', 'auto').outputTokens).toBe(1000);
  });
  it('has increasing complex auto context and output headroom', () => {
    expect(tiers.map((t) => aiPowerFor(t, 'high', 'auto').historyCharacters)).toEqual([
      8000, 11000, 16000, 22000,
    ]);
    expect(tiers.map((t) => aiPowerFor(t, 'high', 'auto').outputTokens)).toEqual([
      1300, 1800, 2200, 2800,
    ]);
  });
  it('gives paid deep work distinct bounded resources and high effort', () => {
    expect(tiers.slice(1).map((t) => aiPowerFor(t, 'high', 'deep').historyCharacters)).toEqual([
      16000, 24000, 32000,
    ]);
    expect(tiers.slice(1).map((t) => aiPowerFor(t, 'high', 'deep').outputTokens)).toEqual([
      2000, 2800, 3600,
    ]);
    for (const tier of tiers.slice(1))
      expect(aiPowerFor(tier, 'high', 'deep').reasoningEffort).toBe('high');
  });
  it('does not grant Free deep power and does not interpret unknown tiers as paid', () => {
    expect(aiPowerFor('free', 'high', 'deep')).toEqual(aiPowerFor('free', 'low', 'fast'));
    expect(aiPowerFor('invented' as any, 'high', 'deep')).toEqual(
      aiPowerFor('free', 'low', 'fast'),
    );
  });
  it.each(tiers)(
    'enforces actual selected context ceilings and unchanged source roles for %s',
    (tier) => {
      const history = Array.from({ length: 20 }, (_, i) => ({
        role: i % 2 ? ('assistant' as const) : ('user' as const),
        content: `Budget $20. Reference item ${i}. ` + 'background '.repeat(720),
      }));
      const original = structuredClone(history);
      for (const mode of ['auto', 'deep'] as const) {
        const selected = selectConversationContext(
          history,
          'Use earlier budget reference',
          'high',
          mode,
          tier,
        );
        const power = aiPowerFor(tier, 'high', mode);
        expect(selected.stats.budgetCharacters).toBe(power.historyCharacters);
        expect(selected.stats.selectedCharacters).toBeLessThanOrEqual(power.historyCharacters);
        expect(selected.turns.length).toBeLessThanOrEqual(power.historyMessages);
        expect(selected.turns.every((t) => t.role === 'user' || t.role === 'assistant')).toBe(true);
      }
      expect(history).toEqual(original);
    },
  );
  it('paid power never authorizes an out-of-tier model', async () => {
    let calls = 0;
    const client = {
      model: 'scripted',
      chat: async (_: ChatOptions) => {
        calls++;
        return { message: { role: 'assistant', content: '{}', toolCalls: [] }, usage: null };
      },
    } as unknown as AiClient;
    const slot: RoutedSlot = {
      slot: 1,
      name: 'ultra-only',
      model: 'scripted',
      complexity: 'high',
      minTier: 'ultra',
      supportsTools: true,
      supportsJson: true,
      client,
    };
    const routed = createRoutedAiClient([slot]);
    await expect(
      routed.chat({
        messages: [],
        maxTokens: aiPowerFor('plus', 'high', 'deep').outputTokens,
        meta: { tier: 'plus', thinkingMode: 'deep', complexity: 'high' },
      }),
    ).rejects.toMatchObject({ code: 'AI_NO_COMPATIBLE_SLOT' });
    expect(calls).toBe(0);
  });
});
