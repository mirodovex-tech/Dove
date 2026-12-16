import { z } from 'zod';
import type { SubscriptionTierId } from '../../lib/subscriptions.js';
import { matchOnboardingTemplate } from './cost-control.js';
import { modelHabitSchema, toHabitProposal, type HabitProposal } from './proposals.js';
import type { AiClient } from './types.js';

export type DreamClarificationAnswer = {
  questionId: string;
  question: string;
  answer: string;
};

export type OnboardingProfileInput = {
  firstName: string | null;
  gender: string;
  age: number;
  educationLevel: string;
  interestedSkills: string[];
  dreamsText: string;
  clarifications?: DreamClarificationAnswer[];
  country?: string;
  language?: string;
};

export type DreamAnalysisQuestion = {
  id: string;
  question: string;
  whyItMatters: string;
  quickOptions: string[];
  placeholder: string;
};

export type DreamAnalysisResult = {
  specificityScore: number;
  isSpecific: boolean;
  clarityVerdict: 'needs_clarity' | 'mostly_clear' | 'crystal_clear';
  strengths: string[];
  missingDimensions: string[];
  critiqueSummary: string;
  warmPraise: string;
  scheduleTransitionLine: string;
  spokenScript: string;
  followUpQuestions: DreamAnalysisQuestion[];
  refinedDreamPreview: string;
  analyzedBy: 'ai' | 'heuristic';
};

const SCHEDULE_TRANSITION_LINE = "Okay, I'll get you right on schedule for your dreams.";

const dreamAnalysisAiSchema = z.object({
  specificityScore: z.number().int().min(0).max(100),
  clarityVerdict: z.enum(['needs_clarity', 'mostly_clear', 'crystal_clear']),
  strengths: z.array(z.string().min(1)).min(1).max(3),
  missingDimensions: z.array(z.string().min(1)).max(4),
  critiqueSummary: z.string().min(10).max(500),
  warmPraise: z.string().min(10).max(350),
  followUpQuestions: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        question: z.string().min(5).max(180),
        whyItMatters: z.string().min(5).max(180),
        quickOptions: z.array(z.string().min(1).max(60)).min(2).max(4),
        placeholder: z.string().min(3).max(100),
      }),
    )
    .max(4),
  refinedDreamPreview: z.string().min(5).max(600),
});

export const dreamScheduleSchema = z.object({
  strategyNote: z
    .string()
    .min(1)
    .max(500)
    .describe(
      '2-3 warm, grounded sentences explaining why this daily schedule fits their background, skills, and dream.',
    ),
  activities: z
    .array(modelHabitSchema)
    .min(1)
    .max(6)
    .describe(
      'Concrete daily or weekly activities the user can tick off each day toward their dream.',
    ),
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
    '- CLARIFYING ANSWERS: Pay close attention to "clarifications" in the profile (exact target, timeline, daily time budget, preferred time of day, current baseline). Match your startTime, durationMinutes, and habit difficulty directly to those answers.',
    '- Keep habit names concise (<=80 chars) and imperative. Use fitting emoji icons and clean hex colors (#4F46E5, #16A34A, #F59E0B, #EC4899, #06B6D4, or #0EA5E9).',
    '- Use plain text only; no markdown or formatting symbols.',
    '',
    `Profile: ${JSON.stringify(profile)}`,
  ].join('\n');
}

function analyzeDreamHeuristic(input: {
  firstName: string | null;
  dreamsText: string;
  interestedSkills: string[];
  educationLevel?: string;
  clarifications?: DreamClarificationAnswer[];
}): DreamAnalysisResult {
  const raw = input.dreamsText.trim();
  const lower = raw.toLowerCase();
  const words = raw.split(/\s+/).filter(Boolean);
  const clarifications = input.clarifications ?? [];
  const namePrefix = input.firstName ? `${input.firstName}, ` : '';

  const vaguePhrases =
    /\b(be great|be successful|get rich|make money|be better|be happy|change my life|be the best|achieve greatness|succeed|do big things|win in life)\b/i;
  const hasDomain =
    /\b(app|saas|software|ai|code|coding|developer|business|company|startup|brand|store|shop|client|fitness|muscle|weight|kg|lb|run|marathon|design|write|book|music|degree|exam|speak|language|invest|save|career|job|promote)\b/i.test(
      lower,
    );
  const hasMetric =
    /(\d+|\$|%|usd|eur|gbp|kg|lbs|users|customers|clients|sales|projects|chapters|hours|mins)/i.test(
      lower,
    );
  const hasTimeHorizon =
    /\b(today|week|weeks|month|months|year|years|by \d{4}|days|daily|every morning|every evening|90 days|6 months|1 year)\b/i.test(
      lower,
    );
  const hasTimeBudget =
    /\b(\d+\s*(min|mins|minute|minutes|hr|hrs|hour|hours)|morning|afternoon|evening|night)\b/i.test(
      `${lower} ${clarifications.map((c) => c.answer).join(' ')}`,
    );

  let score = 25;
  if (words.length >= 6) score += 12;
  if (words.length >= 14) score += 10;
  if (hasDomain) score += 20;
  if (hasMetric) score += 18;
  if (hasTimeHorizon) score += 12;
  if (hasTimeBudget) score += 8;
  if (vaguePhrases.test(lower) && !hasMetric) score -= 18;
  if (clarifications.length > 0) {
    score += Math.min(38, clarifications.length * 14);
  }
  score = Math.max(15, Math.min(98, score));

  const missing: string[] = [];
  if (!hasDomain && !clarifications.some((c) => c.questionId === 'exact_target')) {
    missing.push(
      'Exact domain or tangible outcome (what specifically you want to build, master, or achieve)',
    );
  }
  if (!hasMetric && !clarifications.some((c) => c.questionId === 'milestone_90d')) {
    missing.push('Measurable milestone or proof of progress');
  }
  if (!hasTimeHorizon && !clarifications.some((c) => c.questionId === 'timeline_horizon')) {
    missing.push('Target timeframe (e.g. 90 days, 6 months, or 1 year)');
  }
  if (!hasTimeBudget && !clarifications.some((c) => c.questionId === 'daily_budget')) {
    missing.push('Daily time budget & peak energy window');
  }

  const strengths: string[] = [];
  if (words.length >= 3) {
    strengths.push('Clear personal ambition and willingness to commit to growth.');
  }
  if (hasDomain) {
    strengths.push('You named a concrete arena instead of staying purely abstract.');
  }
  if (hasMetric || hasTimeHorizon) {
    strengths.push(
      'Includes measurable targets or a real timeframe we can schedule backward from.',
    );
  }
  if (clarifications.length > 0) {
    strengths.push(`Refined with ${clarifications.length} personalized scheduling details.`);
  }
  if (strengths.length === 0) {
    strengths.push('Strong emotional drive to level up your life.');
  }

  const questions: DreamAnalysisQuestion[] = [];
  if (!hasDomain && !clarifications.some((c) => c.questionId === 'exact_target')) {
    const skillHints = input.interestedSkills.slice(0, 3);
    questions.push({
      id: 'exact_target',
      question: 'What exact outcome does "being great" look like for you first?',
      whyItMatters:
        'A schedule needs a concrete skill, project, or result—not a broad wish—so every daily block moves the needle.',
      quickOptions:
        skillHints.length >= 2
          ? [
              `Build a project or income stream in ${skillHints[0]}`,
              `Master ${skillHints[1]} to a professional level`,
              'Transform my physical fitness & daily energy',
              'Launch my own profitable business',
            ]
          : [
              'Launch a profitable business or side project',
              'Master an in-demand technical or creative skill',
              'Transform my physique, strength & energy',
              'Advance my career or academic standing',
            ],
      placeholder: 'e.g. Launch a small design studio landing my first 3 paying clients',
    });
  }

  if (!hasMetric && !clarifications.some((c) => c.questionId === 'milestone_90d')) {
    questions.push({
      id: 'milestone_90d',
      question: 'What measurable win in the next 90 days would prove you are on track?',
      whyItMatters: 'Measurable targets let Dove calibrate your weekly workload and difficulty.',
      quickOptions: [
        'Ship 1 real finished project or portfolio piece',
        'Reach my first 5 clients, sales, or interviews',
        'Complete 36 structured workouts / hit a fitness benchmark',
        'Practice 60+ focused hours with tracked outputs',
      ],
      placeholder: 'e.g. Ship MVP and talk to 20 real customers by day 90',
    });
  }

  if (!clarifications.some((c) => c.questionId === 'starting_point')) {
    questions.push({
      id: 'starting_point',
      question: 'Where are you starting from right now?',
      whyItMatters: 'Prevents burning out on Day 1 or starting too easy.',
      quickOptions: [
        'Complete beginner starting from scratch',
        'Have basic knowledge, need daily consistency',
        'Already active, want structure to break a plateau',
      ],
      placeholder: 'e.g. Practiced for 2 months, struggling to stay consistent',
    });
  }

  if (!hasTimeBudget && !clarifications.some((c) => c.questionId === 'daily_budget')) {
    questions.push({
      id: 'daily_budget',
      question: 'How much focused time per day—and at what time—can you realistically protect?',
      whyItMatters: 'Lets Dove assign exact clock times and realistic durations.',
      quickOptions: [
        '30 mins every morning before work or school',
        '45–60 mins in the afternoon or evening',
        '90+ mins split between morning & evening',
        '20 mins weekdays + longer weekend sprints',
      ],
      placeholder: 'e.g. 45 mins at 6:30 AM and 20 mins review at 8:30 PM',
    });
  }

  const isSpecific = score >= 70 && missing.length <= 1;
  const clarityVerdict: DreamAnalysisResult['clarityVerdict'] =
    score >= 80 ? 'crystal_clear' : score >= 62 ? 'mostly_clear' : 'needs_clarity';

  const critiqueSummary = isSpecific
    ? `Your dream is specific and actionable (${score}/100). You gave Dove a clear direction${hasMetric ? ' with real numbers' : ''} so we can draft concrete daily execution blocks rather than generic advice.`
    : vaguePhrases.test(lower) && !hasDomain
      ? `Wanting "${raw}" shows genuine hunger, which I admire—but right now it is too broad (${score}/100) to schedule accurately. "Great" means very different routines for building software, scaling a business, or transforming fitness. Answer the quick questions below so Dove can craft a sharp, personalized schedule.`
      : `Good direction (${score}/100), and adding ${missing.slice(0, 2).join(' and ').toLowerCase()} will make your daily schedule much sharper and tailored to your real life.`;

  const warmPraise =
    clarifications.length > 0
      ? `${namePrefix}that is a truly inspiring and crystal-clear vision—taking the time to define the details shows real commitment.`
      : isSpecific
        ? `${namePrefix}that is a bold, meaningful dream, and the clarity in how you put it shows you are ready to build it day by day.`
        : `${namePrefix}I love the ambition and heart behind your dream—aiming high takes real courage, and every great outcome starts with a clear spark like this.`;

  const clarifiedSnippet =
    clarifications.length > 0
      ? `${raw} — Focus: ${clarifications.map((c) => c.answer).join(' · ')}`
      : raw;

  return {
    specificityScore: score,
    isSpecific,
    clarityVerdict,
    strengths,
    missingDimensions: missing,
    critiqueSummary,
    warmPraise,
    scheduleTransitionLine: SCHEDULE_TRANSITION_LINE,
    spokenScript: `${warmPraise} ${SCHEDULE_TRANSITION_LINE}`,
    followUpQuestions: isSpecific ? questions.slice(0, 2) : questions.slice(0, 4),
    refinedDreamPreview: clarifiedSnippet,
    analyzedBy: 'heuristic',
  };
}

export async function analyzeDreamSpecificity(options: {
  ai: AiClient | null;
  firstName: string | null;
  dreamsText: string;
  gender?: string;
  age?: number;
  educationLevel?: string;
  interestedSkills?: string[];
  country?: string;
  language?: string;
  clarifications?: DreamClarificationAnswer[];
  tier?: SubscriptionTierId;
  userId?: string;
}): Promise<DreamAnalysisResult> {
  const {
    ai,
    firstName,
    dreamsText,
    gender,
    age,
    educationLevel,
    interestedSkills = [],
    country,
    language,
    clarifications = [],
    tier = 'free',
    userId,
  } = options;

  const heuristic = analyzeDreamHeuristic({
    firstName,
    dreamsText,
    interestedSkills,
    educationLevel,
    clarifications,
  });

  if (!ai) {
    return heuristic;
  }

  try {
    const result = await ai.generateObject({
      name: 'dream_critique',
      schema: dreamAnalysisAiSchema,
      maxTokens: 750,
      meta: {
        task: 'dream_critique',
        activity: 'dream_critique',
        complexity: 'medium',
        tier,
        userId,
      },
      messages: [
        {
          role: 'system',
          content: [
            'You are Dove, a warm yet razor-sharp goal strategist.',
            "Critically evaluate the user's stated dream for SPECIFICITY, MEASURABILITY, REALISM, AND SCHEDULABILITY.",
            'Rules:',
            '- Never accept vague aspirations like "I want to be great", "be successful", or "get rich" as specific. Score vague dreams low (<55) and respectfully explain WHY a schedule cannot be tailored without concrete domain, measurable 90-day target, baseline, and daily time budget.',
            '- If the user already provided clarifying answers ("clarifications"), incorporate them fully, score higher if specific, and ask at most 0-1 remaining scheduling questions.',
            '- Write "warmPraise" as 1-2 genuinely kind, uplifting spoken sentences praising the user\'s dream/ambition (natural spoken tone, no markdown, no emojis).',
            '- Create 2 to 4 crisp, tailored "followUpQuestions" with 2-4 practical "quickOptions" each so the AI can draft a deeply personalized daily schedule.',
            '- Plain text only; no markdown.',
          ].join('\n'),
        },
        {
          role: 'user',
          content: JSON.stringify({
            firstName,
            dreamsText,
            gender,
            age,
            educationLevel,
            interestedSkills,
            country,
            language,
            clarifications,
          }),
        },
      ],
    });

    const isSpecific = result.specificityScore >= 70 && result.clarityVerdict !== 'needs_clarity';
    const warmPraise = result.warmPraise.trim();
    return {
      specificityScore: result.specificityScore,
      isSpecific,
      clarityVerdict: result.clarityVerdict,
      strengths: result.strengths,
      missingDimensions: result.missingDimensions,
      critiqueSummary: result.critiqueSummary.trim(),
      warmPraise,
      scheduleTransitionLine: SCHEDULE_TRANSITION_LINE,
      spokenScript: `${warmPraise} ${SCHEDULE_TRANSITION_LINE}`,
      followUpQuestions: result.followUpQuestions,
      refinedDreamPreview: result.refinedDreamPreview.trim(),
      analyzedBy: 'ai',
    };
  } catch {
    return heuristic;
  }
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
  const { ai, profile, maxActivities, tier = 'free', userId, isBudgetDowngraded = false } = options;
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
      meta: {
        task: 'dream_schedule',
        activity: 'dream_schedule',
        complexity: 'high',
        tier,
        userId,
      },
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
