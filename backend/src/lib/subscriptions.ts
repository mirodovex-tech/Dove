import { and, count, eq, gte, isNull, like } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { calendarBusyBlocks, checkins, habitOverrides, habits } from '../db/schema.js';
import type { AuthUser } from '../types.js';
import { AppError } from './errors.js';

export const SUBSCRIPTION_TIER_IDS = ['free', 'plus', 'business'] as const;
export type SubscriptionTierId = (typeof SUBSCRIPTION_TIER_IDS)[number];

export type SubscriptionPlan = {
  id: SubscriptionTierId;
  name: string;
  tagline: string;
  priceMonthly: number;
  priceLabel: string;
  description: string;
  limits: {
    maxActiveHabits: number | null;
    aiDailyLimit: number;
    customerTestDailyLimit: number;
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
    priceLabel: '$0/month',
    description:
      'Essential daily habit tracking, starter Dove AI coaching, and built-in Ava & Andrew voices.',
    limits: {
      maxActiveHabits: 5,
      aiDailyLimit: 10,
      customerTestDailyLimit: 0,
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
      '10 Dove AI messages/day (starter models)',
      '20 Neural Voice clips/day (Female Ava & Male Andrew) + Instant voice',
      'Tap-to-speak mic dictation in Chat & Onboarding',
      '2 Streak Freezes/month & 2 missed-habit reschedules/week',
      'Daily availability, .ics export feed & 1 external sync/day',
    ],
  },
  plus: {
    id: 'plus',
    name: 'Plus',
    tagline: 'Personal',
    priceMonthly: 9,
    priceLabel: '$9/month',
    description:
      'Unlimited habits, hands-free Dove Voice, all accents & Voicebox, Vacation Mode, and full calendar sync.',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 100,
      customerTestDailyLimit: 0,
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
      customerTest: false,
    },
    features: [
      'Unlimited active habits, stacking & sprint bounds',
      '100 Dove AI messages/day (smart + flagship models, 4× tokens)',
      '150 Neural Voice clips/day + all 7+ accents & Voicebox Studio',
      'Hands-free Auto-send voice & Talk to Dove mode',
      'Unlimited Streak Freezes, Vacation Mode & auto-reschedules',
      'Unlimited 2-way .ics calendar sync & skill video guides',
    ],
  },
  business: {
    id: 'business',
    name: 'Business',
    tagline: 'Growth',
    priceMonthly: 29,
    priceLabel: '$29/month',
    description:
      'Everything in Plus, plus high-volume priority AI & voice and the 100-Customer Market Test.',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 250,
      customerTestDailyLimit: 10,
      voiceDailyLimit: 500,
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
      'Everything in Plus (unlimited habits, voice & scheduling)',
      '250 Dove AI messages/day (priority flagship models, 10× tokens)',
      '500 Neural Voice clips/day for heavy briefings & reviews',
      '100-Customer Market Test (10 runs/day)',
      'CSV product catalog analysis & opt-in outreach drafts',
    ],
  },
};

export const ALL_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  SUBSCRIPTION_PLANS.free,
  SUBSCRIPTION_PLANS.plus,
  SUBSCRIPTION_PLANS.business,
];

export function normalizeTier(tier: string | null | undefined): SubscriptionTierId {
  if (tier === 'plus' || tier === 'business' || tier === 'free') return tier;
  return 'free';
}

export function getPlan(tier: string | null | undefined): SubscriptionPlan {
  return SUBSCRIPTION_PLANS[normalizeTier(tier)];
}

export function countActiveHabits(db: AppDatabase, userId: string): number {
  const row = db
    .select({ total: count() })
    .from(habits)
    .where(and(eq(habits.userId, userId), isNull(habits.archivedAt)))
    .get();
  return row?.total ?? 0;
}

export function countMonthlyStreakFreezes(
  db: AppDatabase,
  userId: string,
  monthPrefix: string,
): number {
  const row = db
    .select({ total: count() })
    .from(checkins)
    .where(
      and(
        eq(checkins.userId, userId),
        eq(checkins.status, 'frozen'),
        like(checkins.date, `${monthPrefix}%`),
      ),
    )
    .get();
  return row?.total ?? 0;
}

export function countWeeklyAutoReschedules(db: AppDatabase, userId: string): number {
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const row = db
    .select({ total: count() })
    .from(habitOverrides)
    .where(and(eq(habitOverrides.userId, userId), gte(habitOverrides.createdAt, sevenDaysAgo)))
    .get();
  return row?.total ?? 0;
}

export function countManualBusyBlocks(db: AppDatabase, userId: string): number {
  const row = db
    .select({ total: count() })
    .from(calendarBusyBlocks)
    .where(and(eq(calendarBusyBlocks.userId, userId), eq(calendarBusyBlocks.source, 'manual')))
    .get();
  return row?.total ?? 0;
}

export function assertCanCreateHabits(db: AppDatabase, user: AuthUser, addingCount = 1): void {
  const plan = getPlan(user.subscriptionTier);
  const max = plan.limits.maxActiveHabits;
  if (max === null) return;

  const active = countActiveHabits(db, user.id);
  if (active + addingCount > max) {
    const remaining = Math.max(0, max - active);
    const detail =
      addingCount > 1 && remaining > 0
        ? `You can only add ${remaining} more active ${remaining === 1 ? 'habit' : 'habits'} on the Free plan.`
        : `The Free plan includes up to ${max} active habits.`;
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `${detail} Upgrade to Plus ($9/month) or Business ($29/month) for unlimited habits.`,
    );
  }
}

export function assertCanUseStreakFreeze(db: AppDatabase, user: AuthUser, date: string): void {
  const plan = getPlan(user.subscriptionTier);
  const max = plan.limits.streakFreezesPerMonth;
  if (max === null) return;

  const monthPrefix = date.slice(0, 7);
  const used = countMonthlyStreakFreezes(db, user.id, monthPrefix);
  if (used >= max) {
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `The Free plan includes up to ${max} Streak Freezes per month. Upgrade to Plus ($9/month) for unlimited Streak Freezes.`,
    );
  }
}

export function assertCanReschedule(db: AppDatabase, user: AuthUser): void {
  const plan = getPlan(user.subscriptionTier);
  const max = plan.limits.autoReschedulesPerWeek;
  if (max === null) return;

  const used = countWeeklyAutoReschedules(db, user.id);
  if (used >= max) {
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `The Free plan includes up to ${max} habit reschedules per week. Upgrade to Plus ($9/month) for unlimited smart rescheduling.`,
    );
  }
}

export function assertCanCreateBusyBlock(db: AppDatabase, user: AuthUser): void {
  const plan = getPlan(user.subscriptionTier);
  const max = plan.limits.maxManualBusyBlocks;
  if (max === null) return;

  const used = countManualBusyBlocks(db, user.id);
  if (used >= max) {
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `The Free plan includes up to ${max} manual calendar busy blocks. Upgrade to Plus ($9/month) for unlimited calendar blocking.`,
    );
  }
}

export function assertCanUseVacationMode(user: AuthUser): void {
  const plan = getPlan(user.subscriptionTier);
  if (!plan.capabilities.vacationMode) {
    throw new AppError(
      403,
      'PLAN_UPGRADE_REQUIRED',
      'Vacation & Away Mode streak protection is included on Plus ($9/month) and Business ($29/month). Upgrade to unlock it.',
    );
  }
}

export function assertCanRunCustomerTest(user: AuthUser): void {
  const plan = getPlan(user.subscriptionTier);
  if (plan.limits.customerTestDailyLimit <= 0) {
    throw new AppError(
      403,
      'PLAN_UPGRADE_REQUIRED',
      'The 100-Customer Market Test is included on the Business plan ($29/month). Upgrade to unlock it.',
    );
  }
}
