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
  })
  .openapi('SelectSubscriptionResponse');
