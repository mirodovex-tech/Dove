import { APPROVED_PRICES } from './pricing-policy.js';
import { and, count, eq, gte, gt, isNull, like, or } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { calendarBusyBlocks, checkins, habitOverrides, habits, tokenRewards } from '../db/schema.js';
import type { AuthUser } from '../types.js';
import { AppError } from './errors.js';

export const SUBSCRIPTION_TIER_IDS = ['free', 'mid', 'plus', 'ultra'] as const;
export type SubscriptionTierId = (typeof SUBSCRIPTION_TIER_IDS)[number];
export type PaidSubscriptionTierId = 'mid' | 'plus' | 'ultra';

export const PRIMARY_MODES = ['chat', 'coach', 'business', 'secretary'] as const;
export type PrimaryModeId = (typeof PRIMARY_MODES)[number];

export const USE_CASE_IDS = [
  'chat_friend',
  'personal_coach',
  'business_market',
  'personal_secretary',
  'education',
  'fitness_workouts',
  'career_productivity',
  'health_mindfulness',
  'finance_hustle',
  'languages_writing',
] as const;
export type UseCaseId = (typeof USE_CASE_IDS)[number];

export type BillingCycle = 'monthly' | 'annual';
export type PaymentProviderId = 'stripe' | 'flutterwave' | 'sandbox';

export type SubscriptionPlan = {
  id: SubscriptionTierId;
  name: string;
  tagline: string;
  priceMonthly: number;
  priceAnnual: number;
  priceLabel: string;
  annualPriceLabel: string;
  description: string;
  limits: {
    maxActiveHabits: number | null;
    aiDailyLimit: number;
    dailyTokenLimit: number;
    deepTurnsPerDay: number;
    customerTestDailyLimit: number;
    customerTestMonthlyLimit: number | null;
    voiceDailyLimit: number;
    streakFreezesPerMonth: number | null;
    autoReschedulesPerWeek: number | null;
    calendarSyncDailyLimit: number | null;
    maxManualBusyBlocks: number | null;
  };
  capabilities: {
    allNeuralVoices: boolean;
    voiceboxStudio: boolean;
    handsFreeAutoSend: boolean;
    vacationMode: boolean;
    customerTest: boolean;
  };
  features: string[];
};

export const SUBSCRIPTION_PLANS: Record<SubscriptionTierId, SubscriptionPlan> = {
  free: {
    id: 'free',
    name: 'Free',
    tagline: 'Starter',
    priceMonthly: 0,
    priceAnnual: 0,
    priceLabel: '$0/month',
    annualPriceLabel: '$0/year',
    description:
      'Essential daily habit tracking, fast starter Dove chat, and built-in Ava & Andrew voices.',
    limits: {
      maxActiveHabits: 5,
      aiDailyLimit: 10,
      dailyTokenLimit: 20_000,
      deepTurnsPerDay: 0,
      customerTestDailyLimit: 0,
      customerTestMonthlyLimit: 0,
      voiceDailyLimit: 20,
      streakFreezesPerMonth: 2,
      autoReschedulesPerWeek: 2,
      calendarSyncDailyLimit: 1,
      maxManualBusyBlocks: 5,
    },
    capabilities: {
      allNeuralVoices: false,
      voiceboxStudio: false,
      handsFreeAutoSend: false,
      vacationMode: false,
      customerTest: false,
    },
    features: [
      'Up to 5 active habits & focus timer',
      '10 Dove chats/day across 14 fast starter AI models (20K tokens/day)',
      '20 Edge neural voice clips/day (Ava & Andrew)',
      'Tap-to-speak mic dictation in Chat & Onboarding',
      '2 Streak Freezes/month & 2 auto-reschedules/week',
      '1 .ics calendar sync/day & up to 5 manual busy blocks',
    ],
  },
  mid: {
    id: 'mid',
    name: 'Essential',
    tagline: 'Essential',
    priceMonthly: APPROVED_PRICES.mid.monthlyCents / 100,
    priceAnnual: APPROVED_PRICES.mid.annualCents / 100,
    priceLabel: '$19.99/month',
    annualPriceLabel: '$199.90/year (paid upfront)',
    description:
      'Unlimited habits, smart Dove reasoning, all neural accents, Vacation Mode, and full .ics calendar sync.',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 50,
      dailyTokenLimit: 65_000,
      deepTurnsPerDay: 5,
      customerTestDailyLimit: 0,
      customerTestMonthlyLimit: 0,
      voiceDailyLimit: 80,
      streakFreezesPerMonth: null,
      autoReschedulesPerWeek: null,
      calendarSyncDailyLimit: null,
      maxManualBusyBlocks: null,
    },
    capabilities: {
      allNeuralVoices: true,
      voiceboxStudio: false,
      handsFreeAutoSend: false,
      vacationMode: true,
      customerTest: false,
    },
    features: [
      'Unlimited active habits, stacking & sprint bounds',
      '50 Dove chats/day across 23 smart coaching & review AI models (65K tokens/day)',
      '80 neural voice clips/day across all 7+ accents',
      'Unlimited Streak Freezes, Vacation Mode & auto-reschedules',
      'Unlimited 2-way .ics calendar sync & busy blocks',
      '5 Business-mode Market Tests/mo (1-Day · Day 1 tested 2× over)',
    ],
  },
  plus: {
    id: 'plus',
    name: 'Plus',
    tagline: 'Value Pro',
    priceMonthly: APPROVED_PRICES.plus.monthlyCents / 100,
    priceAnnual: APPROVED_PRICES.plus.annualCents / 100,
    priceLabel: '$29.99/month',
    annualPriceLabel: '$299.90/year (paid upfront)',
    description:
      'Hands-free Dove Voice & Voicebox Studio, deeper flagship reasoning, skill guides, and daily Market Tests.',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 100,
      dailyTokenLimit: 100_000,
      deepTurnsPerDay: 15,
      customerTestDailyLimit: 2,
      customerTestMonthlyLimit: null,
      voiceDailyLimit: 150,
      streakFreezesPerMonth: null,
      autoReschedulesPerWeek: null,
      calendarSyncDailyLimit: null,
      maxManualBusyBlocks: null,
    },
    capabilities: {
      allNeuralVoices: true,
      voiceboxStudio: true,
      handsFreeAutoSend: true,
      vacationMode: true,
      customerTest: true,
    },
    features: [
      'Everything in Essential (unlimited habits, freezes, Vacation Mode & .ics sync)',
      '100 Dove chats/day across 31 specialized workout, code & simulation AI models (100K tokens/day)',
      '150 neural voice clips/day + Voicebox Studio & all accents',
      'Hands-free Auto-send voice & Talk to Dove mode',
      '2 × 3-Day Premium Market Tests/day (Day 1 tested 3× over & over)',
      'Skill video guides & AI checklist habit builder',
    ],
  },
  ultra: {
    id: 'ultra',
    name: 'Ultra',
    tagline: 'Maximum Cap',
    priceMonthly: APPROVED_PRICES.ultra.monthlyCents / 100,
    priceAnnual: APPROVED_PRICES.ultra.annualCents / 100,
    priceLabel: '$59.99/month',
    annualPriceLabel: '$599.90/year (paid upfront)',
    description:
      'Priority flagship Dove intelligence, massive daily capacity, 15 Market Tests/day, and catalog analysis.',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 500,
      dailyTokenLimit: 400_000,
      deepTurnsPerDay: 100,
      customerTestDailyLimit: 15,
      customerTestMonthlyLimit: null,
      voiceDailyLimit: 600,
      streakFreezesPerMonth: null,
      autoReschedulesPerWeek: null,
      calendarSyncDailyLimit: null,
      maxManualBusyBlocks: null,
    },
    capabilities: {
      allNeuralVoices: true,
      voiceboxStudio: true,
      handsFreeAutoSend: true,
      vacationMode: true,
      customerTest: true,
    },
    features: [
      'Everything in Plus (Voicebox Studio, Hands-free Talk & scheduling)',
      '500 Dove chats/day across all 38 flagship & deep-reasoning AI models (400K tokens/day)',
      '600 neural voice clips/day for heavy briefings & reviews',
      '15 × 3-Day Ultra Deep Market Tests/day (Day 1 tested 5× over & over)',
      'CSV product catalog analysis & opt-in outreach drafts',
    ],
  },
};

export function getTierAmountCents(
  tier: PaidSubscriptionTierId,
  billingCycle: BillingCycle,
): number {
  const plan = SUBSCRIPTION_PLANS[tier];
  const dollars = billingCycle === 'annual' ? plan.priceAnnual : plan.priceMonthly;
  return Math.round(dollars * 100);
}

export function computeNextPeriodEndIso(
  billingCycle: BillingCycle,
  fromDate: Date = new Date(),
): string {
  const next = new Date(fromDate.getTime());
  if (billingCycle === 'annual') {
    next.setUTCFullYear(next.getUTCFullYear() + 1);
  } else {
    next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next.toISOString();
}

export const ALL_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  SUBSCRIPTION_PLANS.free,
  SUBSCRIPTION_PLANS.mid,
  SUBSCRIPTION_PLANS.plus,
  SUBSCRIPTION_PLANS.ultra,
];

export function normalizeTier(tier: string | null | undefined): SubscriptionTierId {
  if (tier === 'free' || tier === 'mid' || tier === 'plus' || tier === 'ultra') return tier;
  if (tier === 'business') return 'ultra';
  return 'free';
}

export function normalizeMode(mode: string | null | undefined): PrimaryModeId {
  if (mode === 'chat' || mode === 'coach' || mode === 'business' || mode === 'secretary') {
    return mode;
  }
  return 'coach';
}

export function getThinkingPowerForTier(tier: SubscriptionTierId | string): {
  label: string;
  complexity: 'low' | 'medium' | 'high';
} {
  const normalized = normalizeTier(tier);
  if (normalized === 'ultra') {
    return { label: 'Maximum Flagship Thinking (20x)', complexity: 'high' };
  }
  if (normalized === 'plus') {
    return { label: 'Value Pro Smart Thinking (5x)', complexity: 'medium' };
  }
  if (normalized === 'mid') {
    return { label: 'Essential Smart Thinking (3.25x)', complexity: 'medium' };
  }
  return { label: 'Standard Fast Thinking (1x)', complexity: 'low' };
}

export function getPlan(
  tier: string | null | undefined,
  primaryMode?: PrimaryModeId | string | null,
): SubscriptionPlan {
  const normalized = normalizeTier(tier);
  const base = SUBSCRIPTION_PLANS[normalized];
  if (normalizeMode(primaryMode) === 'business') {
    // 100 AI customer simulation is accessible in Business mode across all tiers;
    // Free gets 1 trial/month, Mid gets 5/month, Plus gets 2/day, Ultra gets 15/day.
    if (normalized === 'free') {
      return {
        ...base,
        limits: {
          ...base.limits,
          customerTestDailyLimit: 1,
          customerTestMonthlyLimit: 1,
        },
        capabilities: {
          ...base.capabilities,
          customerTest: true,
        },
      };
    }
    if (normalized === 'mid') {
      return {
        ...base,
        limits: {
          ...base.limits,
          customerTestDailyLimit: 5,
          customerTestMonthlyLimit: 5,
        },
        capabilities: {
          ...base.capabilities,
          customerTest: true,
        },
      };
    }
  }
  return base;
}

const BUSINESS_DREAM_RE =
  /\b(business|startup|sell|selling|product|service|store|shop|company|brand|clients|customers|revenue|profit|side\s*hustle|agency|app|saas|freelance|market|entrepreneur)\b/i;

const DEEP_COACH_SECRETARY_RE =
  /\b(schedule|calendar|manage|organize|degree|exam|study|workout|fitness|muscle|career|discipline|routine|productivity|engineer|doctor|software|coding|promotion)\b/i;

/**
 * Intelligently allocates a Dove subscription tier based on the user's selected
 * primary mode, ticked purpose options (out of 10), and written/spoken dream.
 */
export function allocateIntelligentTier(input: {
  primaryMode: PrimaryModeId;
  useCases: string[];
  dreamsText?: string | null;
}): {
  tier: SubscriptionTierId;
  thinkingPower: string;
  reason: string;
} {
  const { primaryMode, useCases, dreamsText = '' } = input;
  const ticked = new Set(useCases);
  const hasBusinessIntent =
    primaryMode === 'business' ||
    ticked.has('business_market') ||
    ticked.has('finance_hustle') ||
    BUSINESS_DREAM_RE.test(dreamsText ?? '');

  // High-intent business, multi-domain, or 100-AI-persona workflows receive Ultra tier
  if (
    primaryMode === 'business' ||
    (hasBusinessIntent && (ticked.size >= 3 || BUSINESS_DREAM_RE.test(dreamsText ?? ''))) ||
    ticked.size >= 7
  ) {
    const power = getThinkingPowerForTier('ultra');
    return {
      tier: 'ultra',
      thinkingPower: power.label,
      reason:
        'Allocated Ultra tier because your selections require maximum Dove thinking depth, high-volume 100-persona market validation, and multi-domain execution.',
    };
  }

  // Coach, Secretary, Education, Fitness, or multi-choice growth goals receive Plus tier
  if (
    primaryMode === 'secretary' ||
    primaryMode === 'coach' ||
    ticked.size >= 3 ||
    ticked.has('personal_secretary') ||
    ticked.has('fitness_workouts') ||
    ticked.has('education') ||
    DEEP_COACH_SECRETARY_RE.test(dreamsText ?? '')
  ) {
    const power = getThinkingPowerForTier('plus');
    return {
      tier: 'plus',
      thinkingPower: power.label,
      reason:
        'Allocated Plus tier for smart Dove coaching, Voicebox Studio, hands-free voice, unlimited scheduling, and daily Market Tests.',
    };
  }

  // Moderate multi-goal companion use receives Mid tier
  if (ticked.size >= 2) {
    const power = getThinkingPowerForTier('mid');
    return {
      tier: 'mid',
      thinkingPower: power.label,
      reason:
        'Allocated Mid tier for unlimited habits, smart reasoning, all neural accents, Vacation Mode, and full calendar sync.',
    };
  }

  const power = getThinkingPowerForTier('free');
  return {
    tier: 'free',
    thinkingPower: power.label,
    reason:
      'Allocated Starter (Free) tier tuned for fast everyday chatting and focused companion conversations.',
  };
}

export async function countActiveHabits(db: AppDatabase, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(habits)
    .where(and(eq(habits.userId, userId), isNull(habits.archivedAt)))
    .limit(1);
  return Number(row?.total ?? 0);
}

export async function countMonthlyStreakFreezes(
  db: AppDatabase,
  userId: string,
  monthPrefix: string,
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(checkins)
    .where(
      and(
        eq(checkins.userId, userId),
        eq(checkins.status, 'frozen'),
        like(checkins.date, `${monthPrefix}%`),
      ),
    )
    .limit(1);
  return Number(row?.total ?? 0);
}

export async function countWeeklyAutoReschedules(db: AppDatabase, userId: string): Promise<number> {
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [row] = await db
    .select({ total: count() })
    .from(habitOverrides)
    .where(and(eq(habitOverrides.userId, userId), gte(habitOverrides.createdAt, sevenDaysAgo)))
    .limit(1);
  return Number(row?.total ?? 0);
}

export async function countManualBusyBlocks(db: AppDatabase, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(calendarBusyBlocks)
    .where(and(eq(calendarBusyBlocks.userId, userId), eq(calendarBusyBlocks.source, 'manual')))
    .limit(1);
  return Number(row?.total ?? 0);
}

export async function resolveEffectiveTierAndBonuses(
  db: AppDatabase,
  user: AuthUser,
): Promise<{
  effectiveTier: SubscriptionTierId;
  extraStreakFreezes: number;
  extraDeepTurns: number;
  extraMarketTests: number;
}> {
  const baseTier = normalizeTier(user.subscriptionTier);
  const nowIso = new Date().toISOString();
  const active = await db
    .select()
    .from(tokenRewards)
    .where(
      and(
        eq(tokenRewards.userId, user.id),
        isNull(tokenRewards.consumedAt),
        gt(tokenRewards.remainingUses, 0),
        or(isNull(tokenRewards.expiresAt), gt(tokenRewards.expiresAt, nowIso)),
      ),
    );

  let bestIdx = SUBSCRIPTION_TIER_IDS.indexOf(baseTier);
  let extraStreakFreezes = 0;
  let extraDeepTurns = 0;
  let extraMarketTests = 0;

  for (const row of active) {
    if (row.kind === 'tier_pass' && row.tierGrant) {
      const idx = SUBSCRIPTION_TIER_IDS.indexOf(normalizeTier(row.tierGrant));
      if (idx > bestIdx) bestIdx = idx;
    }
    if (row.itemId === 'streak_freeze_pack') extraStreakFreezes += row.bonusAmount;
    if (row.itemId === 'deep_turns_pack') extraDeepTurns += row.bonusAmount;
    if (row.itemId === 'market_test_pass') extraMarketTests += row.bonusAmount;
  }

  return {
    effectiveTier: SUBSCRIPTION_TIER_IDS[Math.max(0, bestIdx)],
    extraStreakFreezes,
    extraDeepTurns,
    extraMarketTests,
  };
}

export async function assertCanCreateHabits(
  db: AppDatabase,
  user: AuthUser,
  addingCount = 1,
): Promise<void> {
  const { effectiveTier } = await resolveEffectiveTierAndBonuses(db, user);
  const plan = getPlan(effectiveTier);
  const max = plan.limits.maxActiveHabits;
  if (max === null) return;

  const active = await countActiveHabits(db, user.id);
  if (active + addingCount > max) {
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `Your ${plan.name} plan allows up to ${max} active habits. Upgrade to Mid, Plus, or Ultra (or unlock a 24h Tier Pass in Dove Tokens) for unlimited habits.`,
    );
  }
}

export async function assertCanUseStreakFreeze(
  db: AppDatabase,
  user: AuthUser,
  date: string,
): Promise<void> {
  const { effectiveTier, extraStreakFreezes } = await resolveEffectiveTierAndBonuses(db, user);
  const plan = getPlan(effectiveTier);
  const max = plan.limits.streakFreezesPerMonth;
  if (max === null) return;

  const monthPrefix = date.slice(0, 7);
  const used = await countMonthlyStreakFreezes(db, user.id, monthPrefix);
  if (used >= max + extraStreakFreezes) {
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `Your ${plan.name} plan includes ${max + extraStreakFreezes} Streak Freezes this month. Upgrade or redeem an Extra Streak Freeze with Dove Tokens.`,
    );
  }
}

export async function assertCanReschedule(db: AppDatabase, user: AuthUser): Promise<void> {
  const { effectiveTier } = await resolveEffectiveTierAndBonuses(db, user);
  const plan = getPlan(effectiveTier);
  const max = plan.limits.autoReschedulesPerWeek;
  if (max === null) return;

  const used = await countWeeklyAutoReschedules(db, user.id);
  if (used >= max) {
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `Your ${plan.name} plan includes ${max} habit reschedules per week. Upgrade or unlock a 24h Tier Pass with Dove Tokens for unlimited auto-reschedules.`,
    );
  }
}

export async function assertCanCreateBusyBlock(db: AppDatabase, user: AuthUser): Promise<void> {
  const { effectiveTier } = await resolveEffectiveTierAndBonuses(db, user);
  const plan = getPlan(effectiveTier);
  const max = plan.limits.maxManualBusyBlocks;
  if (max === null) return;

  const existing = await countManualBusyBlocks(db, user.id);
  if (existing >= max) {
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `Your ${plan.name} plan supports up to ${max} manual busy blocks. Upgrade or unlock a 24h Tier Pass with Dove Tokens for unlimited calendar blocks.`,
    );
  }
}

export function assertCanUseVacationMode(user: AuthUser): void {
  const plan = getPlan(user.subscriptionTier);
  if (!plan.capabilities.vacationMode) {
    throw new AppError(
      403,
      'PLAN_UPGRADE_REQUIRED',
      `Vacation Mode is available on Mid, Plus, and Ultra plans. Upgrade from ${plan.name} to pause streaks while away.`,
    );
  }
}

export function assertCanUseVoiceboxStudio(user: AuthUser): void {
  const plan = getPlan(user.subscriptionTier);
  if (!plan.capabilities.voiceboxStudio) {
    throw new AppError(
      403,
      'PLAN_UPGRADE_REQUIRED',
      `Voicebox Studio & custom voice cloning require Plus or Ultra. Upgrade from ${plan.name} to unlock Voicebox.`,
    );
  }
}

export function assertCanUseAllNeuralVoices(user: AuthUser): void {
  const plan = getPlan(user.subscriptionTier);
  if (!plan.capabilities.allNeuralVoices) {
    throw new AppError(
      403,
      'PLAN_UPGRADE_REQUIRED',
      `All regional accents require Mid, Plus, or Ultra. Free includes Female (Ava) & Male (Andrew).`,
    );
  }
}

export function assertCanRunCustomerTest(user: AuthUser): void {
  const plan = getPlan(user.subscriptionTier, user.primaryMode);
  if (!plan.capabilities.customerTest || plan.limits.customerTestDailyLimit <= 0) {
    throw new AppError(
      403,
      'PLAN_UPGRADE_REQUIRED',
      `The 100-Customer Market Test requires Plus or Ultra (or Business mode for monthly trials). Upgrade from ${plan.name} to run full market simulations.`,
    );
  }
}
