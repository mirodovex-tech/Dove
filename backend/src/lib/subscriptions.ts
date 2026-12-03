import { and, count, eq, isNull } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { habits } from '../db/schema.js';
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
    description: 'Build daily consistency with core habit tracking and starter Dove check-ins.',
    limits: {
      maxActiveHabits: 5,
      aiDailyLimit: 10,
      customerTestDailyLimit: 0,
    },
    features: [
      'Up to 5 active habits',
      'Daily check-ins and streak calendar',
      '10 Dove AI messages per day',
      'New Year starter roadmaps',
    ],
  },
  plus: {
    id: 'plus',
    name: 'Plus',
    tagline: 'Personal',
    priceMonthly: 9,
    priceLabel: '$9/month',
    description: 'Unlimited habits, deeper Dove coaching, and guided video skill recommendations.',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 100,
      customerTestDailyLimit: 0,
    },
    features: [
      'Unlimited active habits',
      '100 Dove AI messages per day',
      'Full Dove progress check-ins & coaching',
      'Skill-building video guides & checklists',
    ],
  },
  business: {
    id: 'business',
    name: 'Business',
    tagline: 'Growth',
    priceMonthly: 29,
    priceLabel: '$29/month',
    description: 'Everything in Plus, plus 100-customer market simulations and outreach drafts.',
    limits: {
      maxActiveHabits: null,
      aiDailyLimit: 250,
      customerTestDailyLimit: 10,
    },
    features: [
      'Everything in Plus (unlimited habits)',
      '250 Dove AI messages per day',
      '100-Customer Market Test (10 runs/day)',
      'CSV catalog analysis & opt-in outreach drafts',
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
