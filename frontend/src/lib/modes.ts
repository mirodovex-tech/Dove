import type { PrimaryModeId, SubscriptionTierId } from './types';

// Dove no longer ships selectable modes. Everything below is what a person
// chooses to FOCUS on; the whole secretary is always present.
// Kept `getThinkingPowerInfo` — that is the tier-depth ladder, not a persona.

export type PurposeOption = {
  id: string;
  label: string;
  category: string;
  description: string;
  skillHint: string;
};

export const PURPOSE_OPTIONS: PurposeOption[] = [
  {
    id: 'chat_friend',
    label: 'Everyday Chat & Companion',
    category: 'Social & Support',
    description: 'Have a warm, witty friend to brainstorm, vent, or talk through your day.',
    skillHint: 'Communication',
  },
  {
    id: 'personal_coach',
    label: 'Personal Coach & Daily Advice',
    category: 'Coaching',
    description: 'Receive daily guidance, mindset shifts, and accountability check-ins.',
    skillHint: 'Productivity & Habits',
  },
  {
    id: 'business_market',
    label: 'Business & 100-Customer Market Test',
    category: 'Business',
    description: 'Validate product ideas, pricing, and offers with 100 simulated customers.',
    skillHint: 'Business & Sales',
  },
  {
    id: 'personal_secretary',
    label: 'Personal Secretary & Calendar',
    category: 'Organization',
    description: 'Manage schedules, busy blocks, time-blocking, and daily priorities.',
    skillHint: 'Time Management',
  },
  {
    id: 'education',
    label: 'Education & Study Mastery',
    category: 'Learning',
    description: 'Learn new academic subjects, tech skills, and structured study routines.',
    skillHint: 'Software & Tech',
  },
  {
    id: 'fitness_workouts',
    label: 'Fitness, Anatomy & Workouts',
    category: 'Fitness',
    description: 'Get guided sets/reps workouts, muscle guides, and voice-coached sessions.',
    skillHint: 'Health & Fitness',
  },
  {
    id: 'career_productivity',
    label: 'Career Growth & Deep Work',
    category: 'Career',
    description: 'Build high-output focus habits, projects, and executive consistency.',
    skillHint: 'Public Speaking',
  },
  {
    id: 'health_mindfulness',
    label: 'Health, Sleep & Mindfulness',
    category: 'Wellness',
    description: 'Improve sleep windows, hydration, stress recovery, and daily energy.',
    skillHint: 'Mindfulness',
  },
  {
    id: 'finance_hustle',
    label: 'Finance & Side Hustle',
    category: 'Wealth',
    description: 'Plan savings goals, income streams, and financial literacy habits.',
    skillHint: 'Financial Literacy',
  },
  {
    id: 'languages_writing',
    label: 'Languages & Creative Writing',
    category: 'Expression',
    description: 'Practice new languages, storytelling, content creation, and speaking.',
    skillHint: 'Writing & Content',
  },
];

export function getThinkingPowerInfo(tier: SubscriptionTierId | string | null | undefined): {
  label: string;
  shortLabel: string;
  multiplier: string;
  description: string;
} {
  if (tier === 'ultra' || tier === 'business') {
    return {
      label: 'Maximum Flagship Thinking (20x)',
      shortLabel: '20x Thinking',
      multiplier: '20x',
      description: 'Priority flagship reasoning across 500 chats/day and 15 Market Tests/day.',
    };
  }
  if (tier === 'plus') {
    return {
      label: 'Value Pro Smart Thinking (5x)',
      shortLabel: '5x Thinking',
      multiplier: '5x',
      description: 'Smart reasoning + 15 deep flagship turns/day, Voicebox Studio, and 2 Market Tests/day.',
    };
  }
  if (tier === 'mid') {
    return {
      label: 'Essential Smart Thinking (3.25x)',
      shortLabel: '3.25x Thinking',
      multiplier: '3.25x',
      description: 'Smart daily coaching + 5 deep flagship turns/day, Vacation Mode, and full .ics sync.',
    };
  }
  return {
    label: 'Standard Fast Thinking (1x)',
    shortLabel: '1x Thinking',
    multiplier: '1x',
    description: 'Snappy everyday responses tuned for quick chats and light check-ins.',
  };
}

export function allocateTierClient(input: {
  primaryMode: PrimaryModeId;
  useCases: string[];
  dreamsText?: string;
}): {
  tier: SubscriptionTierId;
  thinkingPower: string;
  reason: string;
} {
  const { primaryMode, useCases, dreamsText = '' } = input;
  const ticked = new Set(useCases);
  const businessDream =
    /\b(business|startup|sell|selling|product|service|store|shop|company|brand|clients|customers|revenue|profit|side\s*hustle|agency|app|saas|freelance|market|entrepreneur)\b/i.test(
      dreamsText,
    );
  const growthDream =
    /\b(schedule|calendar|manage|organize|degree|exam|study|workout|fitness|muscle|career|discipline|routine|productivity|engineer|doctor|software|coding|promotion)\b/i.test(
      dreamsText,
    );

  if (
    primaryMode === 'business' ||
    ((ticked.has('business_market') || ticked.has('finance_hustle') || businessDream) &&
      (ticked.size >= 3 || businessDream)) ||
    ticked.size >= 7
  ) {
    return {
      tier: 'ultra',
      thinkingPower: getThinkingPowerInfo('ultra').label,
      reason:
        'Allocated Ultra tier because your selections require maximum Dove thinking depth, high-volume 100-persona market validation, and multi-domain execution.',
    };
  }

  if (
    primaryMode === 'secretary' ||
    primaryMode === 'coach' ||
    ticked.size >= 3 ||
    ticked.has('personal_secretary') ||
    ticked.has('fitness_workouts') ||
    ticked.has('education') ||
    growthDream
  ) {
    return {
      tier: 'plus',
      thinkingPower: getThinkingPowerInfo('plus').label,
      reason:
        'Allocated Plus tier for smart Dove coaching, Voicebox Studio, hands-free voice, unlimited scheduling, and daily Market Tests.',
    };
  }

  if (ticked.size >= 2) {
    return {
      tier: 'mid',
      thinkingPower: getThinkingPowerInfo('mid').label,
      reason:
        'Allocated Mid tier for unlimited habits, smart reasoning, all neural accents, Vacation Mode, and full calendar sync.',
    };
  }

  return {
    tier: 'free',
    thinkingPower: getThinkingPowerInfo('free').label,
    reason:
      'Allocated Starter (Free) tier tuned for fast everyday chatting and focused companion conversations.',
  };
}
