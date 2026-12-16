import { describe, expect, it } from 'vitest';
import { estimateCallMicroUsd } from '../src/integrations/ai/cost-control.js';
import {
  XKRIRO_FREE_MODELS,
  expandXkiroFleetSlots,
  getFleetTierCounts,
  resolveDoveActivity,
} from '../src/integrations/ai/fleet.js';
import { createRoutedAiClient, type RoutedSlot } from '../src/integrations/ai/router.js';
import type { AiClient, ChatResult } from '../src/integrations/ai/types.js';
import { createTestApp, registerTestUser, request } from './helpers.js';

function makeSlotClient(model: string, calls: string[]): AiClient {
  return {
    model,
    chat: async (): Promise<ChatResult> => {
      calls.push(model);
      return {
        message: { role: 'assistant', content: 'ok', toolCalls: [] },
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      };
    },
    generateObject: async <T>(): Promise<T> => {
      calls.push(model);
      return {} as T;
    },
  };
}

describe('xKiro 38-model free fleet allocation', () => {
  it('defines all 38 unique free models allocated across Free (14), Mid (23), Plus (31), and Ultra (38)', () => {
    const ids = new Set(XKRIRO_FREE_MODELS.map((m) => m.model));
    expect(XKRIRO_FREE_MODELS).toHaveLength(38);
    expect(ids.size).toBe(38);
    expect(getFleetTierCounts()).toEqual({
      free: 14,
      mid: 23,
      plus: 31,
      ultra: 38,
    });

    // All 38 models must be priced at $0 so cost tracking never falsely throttles them.
    for (const spec of XKRIRO_FREE_MODELS) {
      expect(estimateCallMicroUsd(spec.model, 10_000, 10_000)).toBe(0);
    }
  });

  it('auto-expands a single xKiro key into all 38 routed slots with activity & tier metadata', () => {
    const expanded = expandXkiroFleetSlots({
      apiKey: 'sk-xt-test-key',
      baseUrl: 'https://api.xkiro.com/v1',
      timeoutMs: 30_000,
      existingSlots: [
        {
          slot: 1,
          name: 'default',
          provider: 'openai',
          apiKey: 'sk-xt-test-key',
          baseUrl: 'https://api.xkiro.com/v1',
          model: 'qwen/qwen3.7-flash:free',
          complexity: 'low',
          timeoutMs: 30_000,
        },
      ],
    });

    expect(expanded).toHaveLength(38);
    const defaultSlot = expanded.find((s) => s.slot === 1);
    expect(defaultSlot?.minTier).toBe('free');
    expect(defaultSlot?.activities).toContain('chat_fast');
    expect(expanded.some((s) => s.model === 'qwen/qwen3.8-max:free' && s.minTier === 'ultra')).toBe(
      true,
    );
  });

  it('routes each tier & activity to specialized models, respects tool support, and rotates efficiently', async () => {
    const calls: string[] = [];
    const expanded = expandXkiroFleetSlots({
      apiKey: 'sk-xt-test-key',
      baseUrl: 'https://api.xkiro.com/v1',
      timeoutMs: 30_000,
      existingSlots: [],
    });

    const slots: RoutedSlot[] = expanded.map((s) => ({
      slot: s.slot,
      name: s.name,
      complexity: s.complexity,
      model: s.model,
      minTier: s.minTier,
      activities: s.activities,
      supportsTools: s.supportsTools,
      supportsJson: s.supportsJson,
      reasoningHeavy: s.reasoningHeavy,
      priority: s.priority,
      client: makeSlotClient(s.model, calls),
    }));

    const router = createRoutedAiClient(slots);

    // 1. Free tier chat_fast rotates across Free fast models and never touches Mid/Plus/Ultra
    for (let i = 0; i < 4; i += 1) {
      await router.chat({
        messages: [{ role: 'user', content: 'hi' }],
        meta: { tier: 'free', complexity: 'low', task: 'dove_chat', activity: 'chat_fast' },
      });
    }
    const freeCalls = calls.splice(0);
    expect(new Set(freeCalls).size).toBeGreaterThan(1);
    for (const m of freeCalls) {
      const spec = XKRIRO_FREE_MODELS.find((x) => x.model === m);
      expect(spec?.minTier).toBe('free');
    }

    // 2. Plus tier workout schedule routes to workout-specialized models
    await router.generateObject({
      name: 'workout_schedule_draft',
      schema: { parse: (v: unknown) => v } as never,
      messages: [{ role: 'user', content: 'build chest workout' }],
      meta: {
        tier: 'plus',
        complexity: 'medium',
        task: 'draft_workout_schedule',
        activity: 'draft_workout_schedule',
      },
    });
    expect([
      'qwen/qwen3.8-omni-flash:free',
      'qwen/qwen3.5-omni-plus:free',
      'qwen/qwen3.5-397b-a17b:free',
      'qwen/qwen3-vl-plus:free',
    ]).toContain(calls.pop());

    // 3. Ultra tier dream_schedule selects flagship Ultra models
    await router.generateObject({
      name: 'dream_schedule',
      schema: { parse: (v: unknown) => v } as never,
      messages: [{ role: 'user', content: '90-day SaaS plan' }],
      meta: {
        tier: 'ultra',
        complexity: 'high',
        task: 'dream_schedule',
        activity: 'dream_schedule',
      },
    });
    expect([
      'qwen/qwen3.8-max:free',
      'qwen/qwen3.7-max:free',
      'qwen/qwen3.8-max-preview:free',
    ]).toContain(calls.pop());

    // 4. Translation activity with tools skips non-tool Cohere models (aya-expanse-32b / north-small-translate)
    await router.chat({
      messages: [{ role: 'user', content: 'Translate this habit to French' }],
      tools: [
        {
          type: 'function',
          function: {
            name: 'list_habits',
            description: 'List habits',
            parameters: {
              type: 'object',
              properties: {},
              required: [],
              additionalProperties: false,
            },
          },
        },
      ],
      meta: {
        tier: 'free',
        complexity: 'low',
        activity: resolveDoveActivity('dove_chat', 'Translate this habit to French'),
      },
    });
    const translatedBy = calls.pop()!;
    const translatedSpec = XKRIRO_FREE_MODELS.find((x) => x.model === translatedBy);
    expect(translatedSpec?.activities).toContain('translate');
    expect(translatedSpec?.supportsTools).toBe(true);
  });

  it('exposes tier pool counts and unlocked models via GET /api/v1/ai/fleet', async () => {
    const { app } = await createTestApp();
    const { token } = await registerTestUser(app);

    const freeRes = await request(app, '/api/v1/ai/fleet', { token });
    expect(freeRes.status).toBe(200);
    expect(freeRes.body.currentTier).toBe('free');
    expect(freeRes.body.totalCatalogModels).toBe(38);
    expect(freeRes.body.tierPoolCounts).toEqual({ free: 14, mid: 23, plus: 31, ultra: 38 });
    expect(freeRes.body.unlockedModels).toHaveLength(14);

    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'ultra' },
    });

    const ultraRes = await request(app, '/api/v1/ai/fleet', { token });
    expect(ultraRes.status).toBe(200);
    expect(ultraRes.body.currentTier).toBe('ultra');
    expect(ultraRes.body.unlockedModels).toHaveLength(38);
  });

  it('streams real-time stage events and final result on POST /api/v1/ai/chat/stream', async () => {
    const stubAi: AiClient = {
      model: 'stub-stream-model',
      chat: async () => ({
        message: {
          role: 'assistant',
          content: JSON.stringify({
            bubble_mood: 'encouraging',
            cards: [
              {
                type: 'dove_message',
                title: 'Schedule Ready',
                body: 'Your plan is ready.',
                items: null,
                video_query: null,
                action_label: null,
              },
            ],
            quick_replies: ['Start today', 'Adjust times'],
          }),
          toolCalls: [],
        },
        usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
      }),
      generateObject: async <T>(): Promise<T> => ({}) as T,
    };

    const { app } = await createTestApp({ ai: stubAi });
    const { token } = await registerTestUser(app);

    const res = await app.request('/api/v1/ai/chat/stream', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: 'Create a realistic morning schedule for me',
        history: [],
        intent: 'chat',
        thinkingMode: 'auto',
      }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const body = await res.text();
    expect(body).toContain('event: stage');
    expect(body).toContain('event: result');
    expect(body).toContain('event: performance_plan');
    expect(body).toContain('awaiting_audio_alignment');
    expect(body).toContain('Schedule Ready');
  });
});
