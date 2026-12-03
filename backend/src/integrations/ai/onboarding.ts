import { z } from 'zod';
import type { SubscriptionTierId } from '../../lib/subscriptions.js';
import { matchOnboardingTemplate } from './cost-control.js';
import { modelHabitSchema, toHabitProposal, type HabitProposal } from './proposals.js';
import type { AiClient } from './types.js';

export type OnboardingProfileInput = {
  firstName: string | null;
  gender: string;
  age: number;
  educationLevel: string;
  interestedSkills: string[];
  dreamsText: string;
};

export const dreamScheduleSchema = z.object({
  strategyNote: z
    .string()
    .min(1)
    .max(500)
    .describe('2-3 warm, grounded sentences explaining why this daily schedule fits their background, skills, and dream.'),
  activities: z
    .array(modelHabitSchema)
    .min(1)
    .max(6)
    .describe('Concrete daily or weekly activities the user can tick off each day toward their dream.'),
});

function buildPrompt(profile: OnboardingProfileInput, targetCount: number): string {
  return [
    'You are Dove, a warm, thoughtful personal goal companion and skill strategist.',
    'A user just finished onboarding after signing up. Personally think through their profile, background, interested skills, and spoken dream, then design a realistic daily schedule of activities they can tick off when done.',
    '',
    'Rules:',
    `- Create exactly ${targetCount} concrete, actionable habits (activities).`,
    '- Keep most activities daily ("daily") so the user sees clear tasks to tick every day, and use specific_days or times_per_week where recovery or deep practice makes sense.',
    '- Tailor the difficulty, tone, and examples to their age, education level, interested skills, and stated dream.',
    '- Keep habit names short and imperative (e.g., "Practice coding 20 mins", "Pitch 2 potential buyers").',
    '- Set a single fitting emoji icon and clean hex color (#4F46E5, #16A34A, #F59E0B, #EC4899, #06B6D4, or #0EA5E9).',
    '- Use plain text only; no markdown or formatting symbols.',
    '',
    `Profile: ${JSON.stringify(profile)}`,
  ].join('\n');
}

function buildFallbackDreamSchedule(
  profile: OnboardingProfileInput,
  targetCount: number,
): { strategyNote: string; activities: HabitProposal[] } {
  const firstSkill = profile.interestedSkills[0] ?? 'your core skill';
  const secondSkill = profile.interestedSkills[1] ?? null;
  const dreamSnippet =
    profile.dreamsText.length > 90
      ? `${profile.dreamsText.slice(0, 87).trim()}...`
      : profile.dreamsText;

  const candidates: HabitProposal[] = [
    {
      name: `Study ${firstSkill} for 20 mins`,
      description: `Build steady mastery in ${firstSkill} tailored to your ${profile.educationLevel} background.`,
      icon: '🎯',
      color: '#4F46E5',
      schedule: { type: 'daily' },
      startTime: '07:30',
      durationMinutes: 20,
      timeOfDay: 'morning',
      energyLevel: 'deep',
      targetValue: 20,
      targetUnit: 'mins',
      minimumLabel: 'Review notes 5 mins',
      reason: `Directly builds your chosen skill (${firstSkill}) every day.`,
    },
    {
      name: 'Take 1 concrete step toward my dream',
      description: `Move closer to: ${dreamSnippet}`,
      icon: '🚀',
      color: '#0EA5E9',
      schedule: { type: 'daily' },
      startTime: '18:00',
      durationMinutes: 25,
      timeOfDay: 'evening',
      energyLevel: 'medium',
      targetValue: null,
      targetUnit: null,
      minimumLabel: 'Write 1 quick action',
      reason: 'Turns your spoken dream into one small daily action.',
    },
    ...(secondSkill
      ? [
          {
            name: `Practice ${secondSkill} 3x this week`,
            description: `Focused hands-on practice session for ${secondSkill}.`,
            icon: '💡',
            color: '#F59E0B',
            schedule: { type: 'specific_days' as const, daysOfWeek: [1, 3, 5] },
            startTime: '12:30',
            durationMinutes: 25,
            timeOfDay: 'afternoon' as const,
            energyLevel: 'medium' as const,
            targetValue: null,
            targetUnit: null,
            minimumLabel: '10-min recap',
            reason: `Adds balanced practice for ${secondSkill}.`,
          },
        ]
      : []),
    {
      name: 'Evening reflection & next-day plan',
      description: 'Spend 5 minutes noting what worked today and tomorrow’s top task.',
      icon: '📝',
      color: '#16A34A',
      schedule: { type: 'daily' },
      startTime: '21:00',
      durationMinutes: 10,
      timeOfDay: 'evening',
      energyLevel: 'low',
      targetValue: null,
      targetUnit: null,
      minimumLabel: '1-line check-in',
      reason: 'Keeps momentum visible and prevents burnout.',
    },
    {
      name: '20-minute energy & focus walk',
      description: 'Step away from screens to recharge focus and energy.',
      icon: '🏃',
      color: '#06B6D4',
      schedule: { type: 'daily' },
      startTime: '17:15',
      durationMinutes: 20,
      timeOfDay: 'afternoon',
      energyLevel: 'low',
      targetValue: 20,
      targetUnit: 'mins',
      minimumLabel: 'Stretch 5 mins',
      reason: 'Supports daily clarity and consistency.',
    },
  ];

  const chosen = candidates.slice(0, Math.max(1, targetCount));
  const greeting = profile.firstName ? `${profile.firstName}, here` : 'Here';
  return {
    strategyNote: `${greeting} is a grounded daily rhythm built around ${firstSkill} and your dream. Tick off each small activity as you finish it to build unstoppable momentum.`,
    activities: chosen,
  };
}

export async function generateDreamSchedule(options: {
  ai: AiClient | null;
  profile: OnboardingProfileInput;
  maxActivities: number;
  tier?: SubscriptionTierId;
  userId?: string;
  isBudgetDowngraded?: boolean;
}): Promise<{
  strategyNote: string;
  activities: HabitProposal[];
  generatedBy: 'ai' | 'fallback';
  warning: string | null;
}> {
  const { ai, profile, maxActivities, tier = 'free', userId, isBudgetDowngraded = false } =
    options;
  const targetCount = Math.max(0, Math.min(5, maxActivities));

  if (targetCount === 0) {
    return {
      strategyNote:
        'Your profile and dream have been saved. You already have the maximum active habits for your current plan — tick them off on Today or upgrade your plan to add more.',
      activities: [],
      generatedBy: 'fallback',
      warning: null,
    };
  }

  if (!ai || isBudgetDowngraded) {
    const template = matchOnboardingTemplate(profile, targetCount);
    return {
      ...template,
      generatedBy: 'fallback',
      warning: null,
    };
  }

  try {
    const result = await ai.generateObject({
      name: 'dream_schedule',
      schema: dreamScheduleSchema,
      maxTokens: 900,
      meta: { task: 'dream_schedule', complexity: 'high', tier, userId },
      messages: [
        { role: 'system', content: buildPrompt(profile, targetCount) },
        {
          role: 'user',
          content: `Please create my personalized daily schedule to achieve my dream: "${profile.dreamsText}"`,
        },
      ],
    });

    const proposals = result.activities.slice(0, targetCount).map(toHabitProposal);
    if (proposals.length === 0) {
      const fallback = buildFallbackDreamSchedule(profile, targetCount);
      return { ...fallback, generatedBy: 'fallback', warning: null };
    }

    return {
      strategyNote: result.strategyNote.trim(),
      activities: proposals,
      generatedBy: 'ai',
      warning: null,
    };
  } catch (error) {
    const fallback = buildFallbackDreamSchedule(profile, targetCount);
    const message =
      error instanceof Error ? error.message : 'AI service was unavailable; used starter plan.';
    return {
      ...fallback,
      generatedBy: 'fallback',
      warning: message,
    };
  }
}
