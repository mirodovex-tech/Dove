import { describe, expect, it } from 'vitest';
import { AppError } from '../src/lib/errors.js';
import type { AiClient, GenerateObjectOptions } from '../src/integrations/ai/types.js';
import { createTestApp, createTestHabit, registerTestUser, request } from './helpers.js';

function createOnboardingAi(): AiClient {
  return {
    model: 'stub-model',
    chat: async () => {
      throw new Error('chat not expected');
    },
    generateObject: async <T>(options: GenerateObjectOptions<T>): Promise<T> => {
      expect(options.name).toBe('dream_schedule');
      return {
        strategyNote:
          'Starting with short daily coding practice and customer conversations will steadily turn your dream into a real business.',
        activities: [
          {
            name: 'Code 30 minutes on app prototype',
            description: 'Build one small feature each day.',
            icon: '💻',
            color: '#4F46E5',
            schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null },
            reason: 'Direct progress on your dream.',
          },
          {
            name: 'Study marketing fundamentals 20 mins',
            description: 'Learn how to reach local buyers.',
            icon: '📣',
            color: '#0EA5E9',
            schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null },
            reason: 'Matches your marketing skill goal.',
          },
          {
            name: 'Evening progress review',
            description: 'Write down 1 win and tomorrow’s focus.',
            icon: '📝',
            color: '#16A34A',
            schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null },
            reason: 'Keeps momentum steady.',
          },
        ],
      } as unknown as T;
    },
  };
}

describe('onboarding API', () => {
  it('marks newly registered users as onboardingCompleted: false and saves profile + AI schedule', async () => {
    const { app } = await createTestApp({ ai: createOnboardingAi() });
    const { token, user } = await registerTestUser(app);
    expect((user as { onboardingCompleted?: boolean }).onboardingCompleted).toBe(false);

    const res = await request(app, '/api/v1/onboarding', {
      method: 'POST',
      token,
      body: {
        gender: 'Woman',
        age: 25,
        educationLevel: "Bachelor's Degree",
        interestedSkills: ['Software & AI', 'Digital Marketing'],
        dreamsText: 'I dream of building a software business that helps local shop owners.',
      },
    });

    expect(res.status).toBe(200);
    expect(res.body.generatedBy).toBe('ai');
    expect(res.body.user.onboardingCompleted).toBe(true);
    expect(res.body.profile).toMatchObject({
      gender: 'Woman',
      age: 25,
      educationLevel: "Bachelor's Degree",
      interestedSkills: ['Software & AI', 'Digital Marketing'],
      dreamsText: 'I dream of building a software business that helps local shop owners.',
      onboardingCompleted: true,
    });
    expect(res.body.habits).toHaveLength(3);

    // Habits appear on /today ready to tick off.
    const today = await request(app, '/api/v1/today', { token });
    expect(today.status).toBe(200);
    expect(today.body.habits).toHaveLength(3);

    // GET /api/v1/onboarding returns the persisted profile.
    const saved = await request(app, '/api/v1/onboarding', { token });
    expect(saved.status).toBe(200);
    expect(saved.body.dreamsText).toContain('local shop owners');
  });

  it('falls back cleanly when AI is unavailable or rejects auth so new users still get a schedule', async () => {
    const failingAi: AiClient = {
      model: 'broken-model',
      chat: async () => {
        throw new Error('not used');
      },
      generateObject: async () => {
        throw new AppError(502, 'AI_AUTH_ERROR', 'Rejected key');
      },
    };
    const { app } = await createTestApp({ ai: failingAi });
    const { token } = await registerTestUser(app);

    const res = await request(app, '/api/v1/onboarding', {
      method: 'POST',
      token,
      body: {
        gender: 'Man',
        age: 22,
        educationLevel: 'Vocational / Diploma',
        interestedSkills: ['Business & Sales'],
        dreamsText: 'I want to launch a coffee delivery business in Ndola.',
      },
    });

    expect(res.status).toBe(200);
    expect(res.body.generatedBy).toBe('fallback');
    expect(res.body.user.onboardingCompleted).toBe(true);
    expect(res.body.habits.length).toBeGreaterThanOrEqual(3);
  });

  it('respects remaining Free plan habit slots during onboarding', async () => {
    const { app } = await createTestApp({ ai: createOnboardingAi() });
    const { token } = await registerTestUser(app);
    for (let i = 0; i < 4; i += 1) {
      await createTestHabit(app, token, { name: `Existing ${i}` });
    }

    const res = await request(app, '/api/v1/onboarding', {
      method: 'POST',
      token,
      body: {
        gender: 'Non-binary',
        age: 30,
        educationLevel: 'Self-Taught / Lifelong Learner',
        interestedSkills: ['Writing & Content'],
        dreamsText: 'Publish my first book this year.',
      },
    });

    expect(res.status).toBe(200);
    expect(res.body.habits).toHaveLength(1);
  });

  it('builds a real-life scheduled workout split with sets and reps when fitness is selected', async () => {
    const { app } = await createTestApp({ ai: null });
    const { token } = await registerTestUser(app);

    const res = await request(app, '/api/v1/onboarding', {
      method: 'POST',
      token,
      body: {
        gender: 'Man',
        age: 27,
        educationLevel: "Bachelor's Degree",
        interestedSkills: ['Health & Fitness'],
        dreamsText: 'I want a proven workout plan to build lean muscle and stamina.',
      },
    });

    expect(res.status).toBe(200);
    expect(res.body.habits.length).toBeGreaterThanOrEqual(4);
    const workoutHabits = res.body.habits.filter(
      (h: { schedule: { type: string }; description: string | null }) =>
        h.schedule.type === 'specific_days' && h.description && /\d+x\d+/.test(h.description),
    );
    expect(workoutHabits.length).toBeGreaterThanOrEqual(2);
  });
});
