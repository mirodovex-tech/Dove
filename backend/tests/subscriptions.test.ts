import { describe, expect, it } from 'vitest';
import { createTestApp, createTestHabit, registerTestUser, request } from './helpers.js';
import type { AiClient, GenerateObjectOptions } from '../src/integrations/ai/types.js';

function createMinimalAi(): AiClient {
  return {
    model: 'stub-model',
    chat: async () => ({
      message: {
        role: 'assistant',
        content: JSON.stringify({
          bubble_mood: 'encouraging',
          cards: [
            {
              type: 'dove_message',
              title: 'Hello',
              body: 'Keep going with one small step today.',
              items: null,
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: ['Log a habit', 'Show my progress'],
        }),
        toolCalls: [],
      },
      usage: null,
    }),
    generateObject: async <T>(options: GenerateObjectOptions<T>): Promise<T> => {
      if (options.name.startsWith('customer_batch_')) {
        const payload = JSON.parse(String(options.messages[1].content)) as {
          personas: Array<{ id: number }>;
        };
        return {
          currency: 'USD',
          results: payload.personas.map((p) => ({
            id: p.id,
            interest: 4,
            wouldBuy: 'yes',
            maxPrice: 20,
            liked: 'Clear value.',
            objection: 'None.',
          })),
        } as unknown as T;
      }
      if (options.name === 'checklist_habits') {
        return {
          notes: null,
          habits: [
            {
              name: 'Checklist habit',
              description: null,
              icon: null,
              color: null,
              schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null },
              reason: null,
            },
          ],
        } as unknown as T;
      }
      return {
        bubble_mood: 'focused',
        cards: [
          {
            type: 'dove_message',
            title: 'Summary',
            body: 'Promising interest across personas.',
            items: null,
            video_query: null,
            action_label: null,
          },
        ],
        quick_replies: ['Refine offer', 'Draft outreach'],
      } as unknown as T;
    },
  };
}

describe('subscriptions and tier enforcement', () => {
  it('lists all 3 Dove subscription plans publicly', async () => {
    const { app } = createTestApp();
    const res = await request(app, '/api/v1/subscriptions/plans');

    expect(res.status).toBe(200);
    expect(res.body.plans.map((p: { id: string; priceMonthly: number }) => [p.id, p.priceMonthly])).toEqual([
      ['free', 0],
      ['plus', 9],
      ['business', 29],
    ]);
  });

  it('starts new users on Free and allows switching tiers', async () => {
    const { app } = createTestApp();
    const { token, user } = await registerTestUser(app);
    expect((user as { subscriptionTier?: string }).subscriptionTier).toBe('free');

    const current = await request(app, '/api/v1/subscriptions', { token });
    expect(current.status).toBe(200);
    expect(current.body.currentTier).toBe('free');
    expect(current.body.usage).toEqual({
      activeHabits: 0,
      maxActiveHabits: 5,
      aiDailyLimit: 10,
      customerTestDailyLimit: 0,
    });

    const upgraded = await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'plus' },
    });
    expect(upgraded.status).toBe(200);
    expect(upgraded.body.currentTier).toBe('plus');
    expect(upgraded.body.user.subscriptionTier).toBe('plus');
    expect(upgraded.body.usage.maxActiveHabits).toBeNull();
    expect(upgraded.body.usage.aiDailyLimit).toBe(100);
  });

  it('caps Free accounts at 5 active habits and unlocks unlimited on Plus', async () => {
    const { app } = createTestApp();
    const { token } = await registerTestUser(app);

    for (let i = 1; i <= 5; i += 1) {
      await createTestHabit(app, token, { name: `Habit ${i}` });
    }

    const sixth = await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: { name: 'Habit 6', schedule: { type: 'daily' } },
    });
    expect(sixth.status).toBe(403);
    expect(sixth.body.error.code).toBe('PLAN_LIMIT_REACHED');

    // Archiving one frees up a slot on Free.
    const list = await request(app, '/api/v1/habits', { token });
    const firstId = list.body.habits[0].id as string;
    await request(app, `/api/v1/habits/${firstId}`, {
      method: 'PATCH',
      token,
      body: { archived: true },
    });

    const replacement = await request(app, '/api/v1/habits', {
      method: 'POST',
      token,
      body: { name: 'Habit 6', schedule: { type: 'daily' } },
    });
    expect(replacement.status).toBe(201);

    // Trying to restore the archived habit while at 5 active habits is blocked on Free.
    const restoreBlocked = await request(app, `/api/v1/habits/${firstId}`, {
      method: 'PATCH',
      token,
      body: { archived: false },
    });
    expect(restoreBlocked.status).toBe(403);
    expect(restoreBlocked.body.error.code).toBe('PLAN_LIMIT_REACHED');

    // Upgrading to Plus unlocks restoring and creating more habits.
    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'plus' },
    });
    const restored = await request(app, `/api/v1/habits/${firstId}`, {
      method: 'PATCH',
      token,
      body: { archived: false },
    });
    expect(restored.status).toBe(200);
  });

  it('restricts 100-Customer Market Test to Business and enforces Free AI daily cap', async () => {
    const { app } = createTestApp({ ai: createMinimalAi(), aiLimits: { perMinute: 50 } });
    const { token } = await registerTestUser(app);

    const deniedFree = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Fresh organic honey delivered weekly.' },
    });
    expect(deniedFree.status).toBe(403);
    expect(deniedFree.body.error.code).toBe('PLAN_UPGRADE_REQUIRED');

    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'plus' },
    });
    const deniedPlus = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Fresh organic honey delivered weekly.' },
    });
    expect(deniedPlus.status).toBe(403);
    expect(deniedPlus.body.error.code).toBe('PLAN_UPGRADE_REQUIRED');

    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token,
      body: { tier: 'business' },
    });
    const allowedBusiness = await request(app, '/api/v1/ai/customer-test', {
      method: 'POST',
      token,
      body: { pitch: 'Fresh organic honey delivered weekly.' },
    });
    expect(allowedBusiness.status).toBe(200);
    expect(allowedBusiness.body.personas).toHaveLength(100);
  });

  it('enforces the Free tier 10/day Dove AI chat limit', async () => {
    const { app } = createTestApp({ ai: createMinimalAi(), aiLimits: { perMinute: 100 } });
    const { token } = await registerTestUser(app);

    for (let i = 0; i < 10; i += 1) {
      const res = await request(app, '/api/v1/ai/chat', {
        method: 'POST',
        token,
        body: { message: `Hi ${i}` },
      });
      expect(res.status).toBe(200);
    }

    const eleventh = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'One more' },
    });
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error.code).toBe('AI_DAILY_LIMIT');
  });
});
