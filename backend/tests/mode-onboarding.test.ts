import { describe, expect, it } from 'vitest';
import {
  allocateIntelligentTier,
  getPlan,
  getThinkingPowerForTier,
  USE_CASE_IDS,
} from '../src/lib/subscriptions.js';
import type { AiClient, GenerateObjectOptions } from '../src/integrations/ai/types.js';
import { createTestApp, registerTestUser, request } from './helpers.js';

function createStubOnboardingAi(): AiClient {
  return {
    model: 'stub-model',
    chat: async () => {
      throw new Error('chat not expected');
    },
    generateObject: async <T>(options: GenerateObjectOptions<T>): Promise<T> => {
      if (options.name === 'dream_schedule') {
        return {
          strategyNote: 'Custom Dove plan tailored to your selected mode and dream.',
          activities: [
            {
              name: 'Daily Focus Block',
              description: 'Execute one priority step toward your dream.',
              icon: '🎯',
              color: '#4F46E5',
              schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null },
              reason: 'Moves the needle every day.',
            },
          ],
        } as unknown as T;
      }
      if (options.name.startsWith('customer_batch_')) {
        return {
          results: Array.from({ length: 10 }, (_, idx) => ({
            id: idx + 1,
            interest: 8,
            wouldBuy: 'yes',
            maxPriceUsd: 25,
            liked: 'Practical value',
            objection: 'None',
          })),
        } as unknown as T;
      }
      if (options.name === 'customer_test_summary') {
        return {
          bubble_mood: 'celebratory',
          cards: [
            {
              type: 'dove_message',
              title: 'Strong Market Fit',
              body: 'Customers responded positively across segments.',
              items: null,
              video_query: null,
              action_label: null,
            },
          ],
          quick_replies: ['Refine pricing'],
        } as unknown as T;
      }
      throw new Error(`Unexpected object generation: ${options.name}`);
    },
  };
}

describe('Mode-based onboarding, mandatory Business 100-AI personas & intelligent tier allocation', () => {
  it('defines 10 purpose options and allocates tiers intelligently from mode, options, and dream', () => {
    expect(USE_CASE_IDS).toHaveLength(10);

    const chatFree = allocateIntelligentTier({
      primaryMode: 'chat',
      useCases: ['chat_friend'],
      dreamsText: 'I want a friendly AI companion to chat with every evening.',
    });
    expect(chatFree.tier).toBe('free');

    const secretaryPlus = allocateIntelligentTier({
      primaryMode: 'secretary',
      useCases: ['personal_secretary', 'education'],
      dreamsText: 'Manage my weekly classes, calendar, and reading tasks cleanly.',
    });
    expect(secretaryPlus.tier).toBe('plus');

    const businessTier = allocateIntelligentTier({
      primaryMode: 'business',
      useCases: ['business_market', 'finance_hustle', 'personal_secretary'],
      dreamsText: 'Launch my SaaS product and validate pricing with customers.',
    });
    expect(businessTier.tier).toBe('ultra');
  });

  it('always enables 100-AI-persona Market Test in Business mode across all tiers while scaling thinking power', () => {
    const freeBusinessPlan = getPlan('free', 'business');
    expect(freeBusinessPlan.capabilities.customerTest).toBe(true);
    expect(freeBusinessPlan.limits.customerTestDailyLimit).toBeGreaterThan(0);

    const plusBusinessPlan = getPlan('plus', 'business');
    expect(plusBusinessPlan.limits.customerTestDailyLimit).toBeGreaterThan(
      freeBusinessPlan.limits.customerTestDailyLimit,
    );

    expect(getThinkingPowerForTier('free').complexity).toBe('low');
    expect(getThinkingPowerForTier('mid').complexity).toBe('medium');
    expect(getThinkingPowerForTier('plus').complexity).toBe('medium');
    expect(getThinkingPowerForTier('ultra').complexity).toBe('high');
  });

  it('persists primaryMode and 10-option useCases on register and allocates tier on onboarding', async () => {
    const { app } = await createTestApp({ ai: createStubOnboardingAi() });
    const reg = await request(app, '/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'mode-user@example.com',
        password: 'Password123!',
        name: 'Chanda',
        primaryMode: 'business',
        useCases: ['business_market', 'personal_secretary', 'fitness_workouts'],
        isAtLeast13: true,
      },
    });

    expect(reg.status).toBe(201);
    expect(reg.body.user.primaryMode).toBe('business');
    expect(reg.body.user.useCases).toEqual([
      'business_market',
      'personal_secretary',
      'fitness_workouts',
    ]);

    const token = reg.body.accessToken as string;

    // Even before onboarding upgrades tier, Business mode unlocks 100-AI-persona market test
    const sub = await request(app, '/api/v1/subscriptions', { token });
    expect(sub.status).toBe(200);
    expect(sub.body.plan.capabilities.customerTest).toBe(true);

    // Completing onboarding with dream allocates Business tier automatically
    const onboard = await request(app, '/api/v1/onboarding', {
      method: 'POST',
      token,
      body: {
        primaryMode: 'business',
        useCases: ['business_market', 'personal_secretary', 'fitness_workouts'],
        dreamsText: 'I dream of launching a retail distribution business and growing revenue.',
      },
    });
    expect(onboard.status).toBe(200);
    expect(onboard.body.allocatedTier).toBe('ultra');
    expect(onboard.body.user.subscriptionTier).toBe('ultra');
    expect(onboard.body.tierAllocationReason).toBeTruthy();
  });

  it('supports Chat-only mode allocating Free tier when user only wants a chatting friend', async () => {
    const { app } = await createTestApp({ ai: createStubOnboardingAi() });
    const { token } = await registerTestUser(app, {
      email: 'chat-only@example.com',
      name: 'Mutale',
    });

    const onboard = await request(app, '/api/v1/onboarding', {
      method: 'POST',
      token,
      body: {
        primaryMode: 'chat',
        useCases: ['chat_friend'],
        dreamsText: 'Just looking for a thoughtful friend to talk through my day with.',
      },
    });
    expect(onboard.status).toBe(200);
    expect(onboard.body.allocatedTier).toBe('free');
    expect(onboard.body.user.primaryMode).toBe('chat');
  });
});
