import { z } from '@hono/zod-openapi';
import { SUBSCRIPTION_TIER_IDS } from '../lib/subscriptions.js';
import { userSchema } from './auth.js';

export const subscriptionTierSchema = z.enum(SUBSCRIPTION_TIER_IDS).openapi('SubscriptionTier');

export const subscriptionPlanSchema = z
  .object({
    id: subscriptionTierSchema,
    name: z.string(),
    tagline: z.string(),
    priceMonthly: z.number().int(),
    priceLabel: z.string(),
    description: z.string(),
    limits: z.object({
      maxActiveHabits: z.number().int().nullable(),
      aiDailyLimit: z.number().int(),
      customerTestDailyLimit: z.number().int(),
      voiceDailyLimit: z.number().int(),
      streakFreezesPerMonth: z.number().int().nullable(),
      autoReschedulesPerWeek: z.number().int().nullable(),
      calendarSyncDailyLimit: z.number().int().nullable(),
      maxManualBusyBlocks: z.number().int().nullable(),
    }),
    capabilities: z.object({
      allNeuralVoices: z.boolean(),
      voiceboxStudio: z.boolean(),
      handsFreeAutoSend: z.boolean(),
      vacationMode: z.boolean(),
      customerTest: z.boolean(),
    }),
    features: z.array(z.string()),
  })
  .openapi('SubscriptionPlan');

export const subscriptionUsageSchema = z
  .object({
    activeHabits: z.number().int(),
    maxActiveHabits: z.number().int().nullable(),
    aiDailyLimit: z.number().int(),
    customerTestDailyLimit: z.number().int(),
  })
  .openapi('SubscriptionUsage');

export const subscriptionAllowancesSchema = z
  .object({
    voiceDailyLimit: z.number().int(),
    streakFreezesUsedThisMonth: z.number().int(),
    streakFreezesPerMonth: z.number().int().nullable(),
    autoReschedulesUsedThisWeek: z.number().int(),
    autoReschedulesPerWeek: z.number().int().nullable(),
    manualBusyBlocks: z.number().int(),
    maxManualBusyBlocks: z.number().int().nullable(),
    calendarSyncDailyLimit: z.number().int().nullable(),
    capabilities: subscriptionPlanSchema.shape.capabilities,
  })
  .openapi('SubscriptionAllowances');

export const plansListResponseSchema = z
  .object({
    plans: z.array(subscriptionPlanSchema),
  })
  .openapi('PlansListResponse');

export const currentSubscriptionResponseSchema = z
  .object({
    currentTier: subscriptionTierSchema,
    plan: subscriptionPlanSchema,
    usage: subscriptionUsageSchema,
    allowances: subscriptionAllowancesSchema,
    plans: z.array(subscriptionPlanSchema),
  })
  .openapi('CurrentSubscriptionResponse');

export const selectSubscriptionRequestSchema = z
  .object({
    tier: subscriptionTierSchema,
  })
  .openapi('SelectSubscriptionRequest');

export const selectSubscriptionResponseSchema = z
  .object({
    user: userSchema,
    currentTier: subscriptionTierSchema,
    plan: subscriptionPlanSchema,
    usage: subscriptionUsageSchema,
    allowances: subscriptionAllowancesSchema,
  })
  .openapi('SelectSubscriptionResponse');
