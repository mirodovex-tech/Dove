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
    'You are Dove, a practical personal goal companion, strength & conditioning coach, and skill strategist.',
    'A user just finished onboarding after signing up. Personally analyze their profile, background, interested skills, and spoken dream, then build a deeply practical, scheduled plan of activities they can tick off when done.',
    '',
    'Rules:',
    `- Create up to ${targetCount} concrete, high-depth activities (habits) with realistic weekly scheduling.`,
    '- Do NOT create vague placeholders like "Exercise 20 mins" or "Study coding". Put real-life, proven protocols inside each activity\'s "description", plus realistic startTime, durationMinutes, timeOfDay, energyLevel, and minimumLabel (busy-day fallback).',
    '- WORKOUT & FITNESS DEPTH: Whenever Health & Fitness or physical training appears in their skills or dream, design a real-life proven workout split (e.g. 3-day Full-Body Compound Strength, Push/Pull/Legs, or Upper/Lower + Zone 2 Conditioning) scheduled on actual alternating weekdays using "specific_days" (e.g. Mon/Wed/Fri [1,3,5] or Mon/Thu [1,4] and Tue/Fri [2,5]). In each workout\'s "description", list exact proven exercises, sets x reps, rest periods, and progressive overload (e.g. "Goblet/Back Squats 3x8-10, Push-Ups or Bench Press 3x8-12, Dumbbell Rows 3x10/side, Plank 3x45s. Rest 90s; add 1 rep or 2.5kg weekly.").',
    '- SKILL & BUSINESS DEPTH: For technical, creative, or business skills, schedule specific active-practice blocks (Pomodoro active recall, build-in-public project sprints, real customer outreach with clear daily targets) and describe the exact step-by-step protocol in "description".',
    '- Keep habit names concise (<=80 chars) and imperative. Use fitting emoji icons and clean hex colors (#4F46E5, #16A34A, #F59E0B, #EC4899, #06B6D4, or #0EA5E9).',
    '- Use plain text only; no markdown or formatting symbols.',
    '',
    `Profile: ${JSON.stringify(profile)}`,
  ].join('\n');
}

function buildFitnessWorkoutCandidates(): HabitProposal[] {
  return [
    {
      name: 'Push Day: Chest, Shoulders & Triceps (45m)',
      description:
        'Proven compound push progression: Push-Ups or Dumbbell Bench Press 3x8-12, Overhead Dumbbell Press 3x8-10, Incline Dumbbell Press 3x10-12, Lateral Raises 3x12-15, Tricep Dips 3x10-12. Rest 90s between sets; add 1 rep per set each week.',
      icon: '🏋️',
      color: '#16A34A',
      schedule: { type: 'specific_days', daysOfWeek: [1, 4] },
      startTime: '06:45',
      durationMinutes: 45,
      timeOfDay: 'morning',
      energyLevel: 'deep',
      targetValue: 45,
      targetUnit: 'mins',
      minimumLabel: '3x12 push-ups + shoulder mobility',
      reason: 'Builds upper-body pressing strength twice weekly with built-in recovery.',
    },
    {
      name: 'Pull & Core Day: Back, Biceps & Posture (45m)',
      description:
        'Proven posterior-chain pull split: Pull-Ups or Lat Pulldowns 3x6-10, Single-Arm Dumbbell Rows 3x10/side, Face Pulls or Band Pull-Aparts 3x15, Dumbbell Bicep Curls 3x10-12, Dead Bug or Hanging Knee Raises 3x12. Rest 90s; progress load weekly.',
      icon: '💪',
      color: '#0EA5E9',
      schedule: { type: 'specific_days', daysOfWeek: [2, 5] },
      startTime: '06:45',
      durationMinutes: 45,
      timeOfDay: 'morning',
      energyLevel: 'deep',
      targetValue: 45,
      targetUnit: 'mins',
      minimumLabel: '3x10 inverted rows + 2x45s plank',
      reason: 'Balances pushing strength, protects shoulders, and builds core stability.',
    },
    {
      name: 'Legs & Zone 2 Conditioning (45m)',
      description:
        'Evidence-based lower-body & aerobic base: Goblet or Barbell Squats 3x8-10, Romanian Deadlifts 3x10, Walking Lunges 3x10/leg, Calf Raises 3x15, followed by 15 min Zone 2 brisk incline walk or jog (conversational pace). Rest 90s between lifts.',
      icon: '🦵',
      color: '#F59E0B',
      schedule: { type: 'specific_days', daysOfWeek: [3, 6] },
      startTime: '07:00',
      durationMinutes: 45,
      timeOfDay: 'morning',
      energyLevel: 'deep',
      targetValue: 45,
      targetUnit: 'mins',
      minimumLabel: '3x15 bodyweight squats + 10m walk',
      reason: 'Targets major lower-body muscle groups and cardiovascular endurance.',
    },
    {
      name: 'Active Recovery Mobility & Steps (20m)',
      description:
        'Sunday recovery protocol: 10-min hip flexor, thoracic spine, and hamstring flow (90/90 switches, world’s greatest stretch, child’s pose) plus an easy 20-min outdoor walk to reduce soreness before Monday.',
      icon: '🧘',
      color: '#06B6D4',
      schedule: { type: 'specific_days', daysOfWeek: [0] },
      startTime: '09:00',
      durationMinutes: 20,
      timeOfDay: 'morning',
      energyLevel: 'low',
      targetValue: 20,
      targetUnit: 'mins',
      minimumLabel: '5-min full-body stretch',
      reason: 'Improves joint mobility and recovery so you hit next week fresh.',
    },
  ];
}

function buildFallbackDreamSchedule(
  profile: OnboardingProfileInput,
  targetCount: number,
): { strategyNote: string; activities: HabitProposal[] } {
  const firstSkill = profile.interestedSkills[0] ?? 'your core skill';
  const secondSkill = profile.interestedSkills[1] ?? null;
  const combined = `${profile.interestedSkills.join(' ')} ${profile.dreamsText}`.toLowerCase();
  const wantsFitness =
    /\b(fit|fitness|workout|gym|muscle|strength|weight|lose weight|fat|cardio|run|health|body|train)\b/.test(
      combined,
    );
  const dreamSnippet =
    profile.dreamsText.length > 90
      ? `${profile.dreamsText.slice(0, 87).trim()}...`
      : profile.dreamsText;

  const candidates: HabitProposal[] = [];

  if (wantsFitness) {
    candidates.push(...buildFitnessWorkoutCandidates());
  }

  candidates.push({
    name: `Focused ${firstSkill} Sprint (25m)`,
    description: `25-minute deep-work block on ${firstSkill}: 5 min reviewing yesterday's notes, 15 min hands-on execution or drill, 5 min summarizing one takeaway (${profile.educationLevel} level).`,
    icon: '🎯',
    color: '#4F46E5',
    schedule: { type: 'daily' },
    startTime: wantsFitness ? '18:30' : '07:30',
    durationMinutes: 25,
    timeOfDay: wantsFitness ? 'evening' : 'morning',
    energyLevel: 'deep',
    targetValue: 25,
    targetUnit: 'mins',
    minimumLabel: 'Review notes 5 mins',
    reason: `Directly builds practical mastery in ${firstSkill} every day.`,
  });

  if (!wantsFitness) {
    candidates.push({
      name: 'Take 1 concrete step toward my goal',
      description: `Execute one measurable milestone toward: ${dreamSnippet} (write, build, or ship before ending the day).`,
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
      reason: 'Turns your spoken dream into a repeatable daily output.',
    });

    if (secondSkill) {
      candidates.push({
        name: `Applied ${secondSkill} Session (30m)`,
        description: `Hands-on project drill in ${secondSkill}: complete one real-world exercise or case study and document what worked.`,
        icon: '💡',
        color: '#F59E0B',
        schedule: { type: 'specific_days', daysOfWeek: [1, 3, 5] },
        startTime: '12:30',
        durationMinutes: 30,
        timeOfDay: 'afternoon',
        energyLevel: 'medium',
        targetValue: 30,
        targetUnit: 'mins',
        minimumLabel: '10-min recap',
        reason: `Adds structured 3x/week practice for ${secondSkill}.`,
      });
    }

    candidates.push(
      {
        name: 'Full-Body Strength & Zone 2 (35m)',
        description:
          '3x/week proven baseline: 3 rounds of Goblet/Bodyweight Squats (12 reps), Push-Ups (8-12 reps), Inverted/Dumbbell Rows (10 reps), Plank (45s) + 15-min brisk walk. Rest 60-90s.',
        icon: '🏋️',
        color: '#16A34A',
        schedule: { type: 'specific_days', daysOfWeek: [1, 3, 5] },
        startTime: '06:45',
        durationMinutes: 35,
        timeOfDay: 'morning',
        energyLevel: 'medium',
        targetValue: 35,
        targetUnit: 'mins',
        minimumLabel: '2 rounds squats + push-ups (10m)',
        reason: 'Builds energy, strength, and mental clarity to sustain every other goal.',
      },
      {
        name: 'Evening Review & Next-Day Top 1 (10m)',
        description:
          'Check off today’s wins, note one bottleneck, and schedule tomorrow’s #1 priority block before sleep.',
        icon: '📝',
        color: '#06B6D4',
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
    );
  }

  const chosen = candidates.slice(0, Math.max(1, targetCount));
  const greeting = profile.firstName ? `${profile.firstName}, here` : 'Here';
  return {
    strategyNote: wantsFitness
      ? `${greeting} is a proven weekly Push / Pull / Legs + Conditioning training schedule paired with focused ${firstSkill} practice. Follow the sets, reps, and progression inside each day to see steady results.`
      : `${greeting} is a structured daily schedule built around ${firstSkill} and your goals, with concrete protocols you can tick off as you complete them.`,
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
