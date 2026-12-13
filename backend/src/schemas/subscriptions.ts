import { z } from '@hono/zod-openapi';
import { SUBSCRIPTION_TIER_IDS } from '../lib/subscriptions.js';
import { userSchema } from './auth.js';

export const subscriptionTierSchema = z.enum(SUBSCRIPTION_TIER_IDS).openapi('SubscriptionTier');
export const billingCycleSchema = z.enum(['monthly', 'annual']).openapi('BillingCycle');
export const paymentGatewayProviderSchema = z
  .enum(['stripe', 'flutterwave'])
  .openapi('PaymentGatewayProvider');

export const subscriptionPlanSchema = z
  .object({
    id: subscriptionTierSchema,
    name: z.string(),
    tagline: z.string(),
    priceMonthly: z.number().nonnegative(),
    priceAnnual: z.number().nonnegative(),
    priceLabel: z.string(),
    annualPriceLabel: z.string(),
    description: z.string(),
    limits: z.object({
      maxActiveHabits: z.number().int().nullable(),
      aiDailyLimit: z.number().int(),
      dailyTokenLimit: z.number().int(),
      deepTurnsPerDay: z.number().int(),
      customerTestDailyLimit: z.number().int(),
      customerTestMonthlyLimit: z.number().int().nullable(),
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
    dailyTokenLimit: z.number().int(),
    deepTurnsPerDay: z.number().int(),
    customerTestMonthlyLimit: z.number().int().nullable(),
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
    plans: z.array(subscriptionPlanSchema.extend({
      launchPriceMonthly: z.number().nonnegative(), launchPriceAnnual: z.number().nonnegative(),
    })),
    pricingPolicy: z.object({
      version: z.string(), currency: z.literal('USD'), checkoutEnabled: z.literal(false),
      launch: z.object({ status: z.literal('not_started'), startsAt: z.null(), enrollmentDays: z.literal(30), monthlyDiscountMonths: z.literal(12), annualDiscountYears: z.literal(1), renewalNoticeDays: z.literal(30), couponStacking: z.literal(false) }),
      terms: z.string(),
    }),
  })
  .openapi('PlansListResponse');

export const gatewayStatusResponseSchema = z
  .object({
    stripe: z.boolean(),
    flutterwave: z.boolean(),
    sandboxAllowed: z.boolean(),
    strictProduction: z.boolean(),
  })
  .openapi('PaymentGatewayStatus');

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
    tier: z
      .enum(['free', 'mid', 'plus', 'ultra', 'business'])
      .transform((v) => (v === 'business' ? 'ultra' : v)),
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

export const checkoutRequestSchema = z
  .object({
    tier: z
      .enum(['mid', 'plus', 'ultra', 'business'])
      .transform((v) => (v === 'business' ? 'ultra' : v)),
    billingCycle: billingCycleSchema.default('monthly'),
    provider: paymentGatewayProviderSchema.default('stripe'),
  })
  .openapi('CheckoutRequest');

export const checkoutResponseSchema = z
  .object({
    mode: z.enum(['stripe', 'flutterwave', 'sandbox']),
    provider: z.enum(['stripe', 'flutterwave', 'sandbox']),
    txRef: z.string(),
    checkoutUrl: z.string().nullable(),
    user: userSchema.optional(),
    currentTier: subscriptionTierSchema.optional(),
    plan: subscriptionPlanSchema.optional(),
    usage: subscriptionUsageSchema.optional(),
    allowances: subscriptionAllowancesSchema.optional(),
    message: z.string(),
  })
  .openapi('CheckoutResponse');

export const verifyCheckoutRequestSchema = z
  .object({
    provider: paymentGatewayProviderSchema,
    sessionId: z.string().trim().min(1).optional(),
    transactionId: z.string().trim().min(1).optional(),
    txRef: z.string().trim().min(1).optional(),
  })
  .openapi('VerifyCheckoutRequest');

export const paymentInvoiceSchema = z
  .object({
    id: z.string(),
    provider: z.string(),
    txRef: z.string(),
    tier: z.string(),
    billingCycle: z.string(),
    amountCents: z.number().int(),
    currency: z.string(),
    status: z.string(),
    receiptUrl: z.string().nullable(),
    paidAt: z.string().nullable(),
    createdAt: z.string(),
  })
  .openapi('PaymentInvoice');

export const cancelSubscriptionResponseSchema = z
  .object({
    user: userSchema,
    currentTier: subscriptionTierSchema,
    plan: subscriptionPlanSchema,
    usage: subscriptionUsageSchema,
    allowances: subscriptionAllowancesSchema,
    message: z.string(),
  })
  .openapi('CancelSubscriptionResponse');
