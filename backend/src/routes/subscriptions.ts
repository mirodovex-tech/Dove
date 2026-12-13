import { APPROVED_PRICES, PRICING_POLICY } from '../lib/pricing-policy.js';
import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { withRlsContext } from '../db/rls.js';
import { paymentTransactions, paymentWebhookEvents, users } from '../db/schema.js';
import { sendAccountSecurityEmail } from '../integrations/email/resend.js';
import {
  createFlutterwavePaymentLink,
  verifyFlutterwaveTransaction,
  verifyFlutterwaveWebhookHash,
} from '../integrations/payments/flutterwave.js';
import {
  createStripeCheckoutSession,
  createStripePortalSession,
  retrieveStripeCheckoutSession,
  retrieveStripeSubscription,
  updateStripeSubscriptionCancelAtPeriodEnd,
  verifyStripeWebhookSignature,
} from '../integrations/payments/stripe.js';
import { todayInTimezone } from '../lib/dates.js';
import { AppError, badRequest } from '../lib/errors.js';
import {
  ALL_SUBSCRIPTION_PLANS,
  type BillingCycle,
  type PaidSubscriptionTierId,
  computeNextPeriodEndIso,
  countActiveHabits,
  countManualBusyBlocks,
  countMonthlyStreakFreezes,
  countWeeklyAutoReschedules,
  getPlan,
  getTierAmountCents,
  normalizeTier,
} from '../lib/subscriptions.js';
import { consumeDiscountCoupon, getActiveQuotaBonuses } from '../lib/dove-tokens.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import {
  cancelSubscriptionResponseSchema,
  checkoutRequestSchema,
  checkoutResponseSchema,
  currentSubscriptionResponseSchema,
  gatewayStatusResponseSchema,
  paymentInvoiceSchema,
  plansListResponseSchema,
  selectSubscriptionRequestSchema,
  selectSubscriptionResponseSchema,
  verifyCheckoutRequestSchema,
} from '../schemas/subscriptions.js';
import type { AppBindings } from '../types.js';
import { toPublicUser } from './auth.js';

const TAGS = ['Subscriptions'];
const RAW_CARD_KEYS = ['cardNumber', 'card_number', 'cvv', 'cvc', 'expMonth', 'expYear', 'pan'];

function assertNoRawCardData(raw: unknown) {
  if (!raw || typeof raw !== 'object') return;
  for (const key of RAW_CARD_KEYS) {
    if (key in raw) {
      throw badRequest(
        'Raw credit card details are never accepted on Dove servers. Payments are handled exclusively via PCI-compliant Stripe or Flutterwave Checkout.',
        'PCI_COMPLIANCE_ERROR',
      );
    }
  }
}

export type SubscriptionRouteOptions = {
  fetchImpl?: typeof fetch;
  isProduction?: boolean;
};

const plansRoute = createRoute({
  method: 'get',
  path: '/plans',
  tags: TAGS,
  summary: 'List all Dove subscription tiers',
  description: 'Returns the 4 subscription tiers, monthly & annual prices, limits, and features.',
  responses: {
    200: { description: 'Available subscription plans', ...jsonContent(plansListResponseSchema) },
  },
});

const gatewaysRoute = createRoute({
  method: 'get',
  path: '/gateways',
  tags: TAGS,
  summary: 'Check configured payment gateways',
  description: 'Reports whether Stripe and Flutterwave keys are configured and whether sandbox fallback is permitted.',
  responses: {
    200: { description: 'Configured payment gateways', ...jsonContent(gatewayStatusResponseSchema) },
  },
});

const currentRoute = createRoute({
  method: 'get',
  path: '/',
  tags: TAGS,
  summary: 'Get current subscription and usage',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Current subscription plan, habit/AI limits, and feature allowances',
      ...jsonContent(currentSubscriptionResponseSchema),
    },
    ...commonErrors,
  },
});

const selectRoute = createRoute({
  method: 'post',
  path: '/select',
  tags: TAGS,
  summary: 'Select or change subscription tier (dev/test or downgrade to Free)',
  description:
    'In production, upgrading to Mid, Plus, or Ultra requires verified payment via /checkout; downgrading to Free is always allowed.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(selectSubscriptionRequestSchema) } },
  responses: {
    200: {
      description: 'Updated subscription tier and user',
      ...jsonContent(selectSubscriptionResponseSchema),
    },
    ...commonErrors,
  },
});

const checkoutRoute = createRoute({
  method: 'post',
  path: '/checkout',
  tags: TAGS,
  summary: 'Start PCI-compliant Stripe or Flutterwave Checkout session',
  description:
    'Creates a hosted Stripe Checkout or Flutterwave Payment session (supporting cards, Apple/Google Pay, and African Mobile Money). In production, requires a configured gateway.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(checkoutRequestSchema) } },
  responses: {
    200: {
      description: 'Hosted checkout URL or dev/test sandbox confirmation',
      ...jsonContent(checkoutResponseSchema),
    },
    ...commonErrors,
  },
});

const verifyRoute = createRoute({
  method: 'post',
  path: '/verify',
  tags: TAGS,
  summary: 'Verify a completed Stripe or Flutterwave payment and activate subscription',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(verifyCheckoutRequestSchema) } },
  responses: {
    200: {
      description: 'Verified payment and activated subscription',
      ...jsonContent(
        selectSubscriptionResponseSchema.extend({
          alreadyProcessed: z.boolean(),
          invoice: paymentInvoiceSchema.optional(),
        }),
      ),
    },
    ...commonErrors,
  },
});

const cancelRoute = createRoute({
  method: 'post',
  path: '/cancel',
  tags: TAGS,
  summary: 'Schedule subscription cancellation at period end',
  description:
    'Marks the active paid subscription to cancel at the end of the current billing period while preserving paid access until expiration.',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Subscription scheduled to cancel at period end',
      ...jsonContent(cancelSubscriptionResponseSchema),
    },
    ...commonErrors,
  },
});

const resumeRoute = createRoute({
  method: 'post',
  path: '/resume',
  tags: TAGS,
  summary: 'Resume a subscription scheduled to cancel at period end',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Subscription auto-renewal restored',
      ...jsonContent(cancelSubscriptionResponseSchema),
    },
    ...commonErrors,
  },
});

const invoicesRoute = createRoute({
  method: 'get',
  path: '/invoices',
  tags: TAGS,
  summary: 'List user payment history and invoices',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'User payment transactions',
      ...jsonContent(z.object({ invoices: z.array(paymentInvoiceSchema) })),
    },
    ...commonErrors,
  },
});

const portalRoute = createRoute({
  method: 'post',
  path: '/portal',
  tags: TAGS,
  summary: 'Create Stripe Billing Portal session',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Billing portal URL',
      ...jsonContent(z.object({ mode: z.enum(['stripe', 'sandbox']), portalUrl: z.string().nullable() })),
    },
    ...commonErrors,
  },
});

export function createSubscriptionRoutes(db: AppDatabase, options: SubscriptionRouteOptions = {}) {
  const app = new OpenAPIHono<AppBindings>();
  const requireAuth = createRequireAuth(db);
  const fetchImpl = options.fetchImpl ?? fetch;

  const isStrictProduction = () => options.isProduction ?? config.isProduction;

  const resolveTrustedOrigin = (reqUrl: string): string => {
    if (config.appPublicUrl) return config.appPublicUrl;
    let u: URL;
    try {
      u = new URL(reqUrl);
    } catch {
      throw badRequest('Invalid request origin', 'INVALID_ORIGIN');
    }
    if (u.username || u.password || !/^[a-z0-9.-]+(?::\d{1,5})?$/i.test(u.host)) {
      throw badRequest('Invalid request origin', 'INVALID_ORIGIN');
    }
    if (Array.isArray(config.corsOrigins)) {
      if (!config.corsOrigins.includes(u.origin)) {
        throw badRequest('Untrusted origin for payment redirect', 'UNTRUSTED_ORIGIN');
      }
      return u.origin;
    }
    if (config.isProduction) {
      throw badRequest(
        'APP_PUBLIC_URL must be configured in production for payment redirects.',
        'MISSING_PUBLIC_URL',
      );
    }
    return u.origin;
  };

  const billingAttempts = new Map<string, number[]>();
  const consumeBillingRateLimit = (userId: string, action: string, maxPerMin = 20) => {
    const key = `${action}:${userId}`;
    const now = Date.now();
    const cutoff = now - 60_000;
    const recent = (billingAttempts.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= maxPerMin) {
      billingAttempts.set(key, recent);
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many billing requests. Please wait a minute and try again.',
        undefined,
        { 'Retry-After': '60' },
      );
    }
    recent.push(now);
    billingAttempts.set(key, recent);
    if (billingAttempts.size > 5000) {
      for (const [k, list] of billingAttempts.entries()) {
        if (list.every((ts) => ts <= cutoff)) billingAttempts.delete(k);
      }
    }
  };

  const getStripeKey = (env?: Record<string, unknown>) =>
    (typeof env?.STRIPE_SECRET_KEY === 'string' && env.STRIPE_SECRET_KEY) || config.stripe.secretKey;
  const getStripeWebhookSecret = (env?: Record<string, unknown>) =>
    (typeof env?.STRIPE_WEBHOOK_SECRET === 'string' && env.STRIPE_WEBHOOK_SECRET) ||
    config.stripe.webhookSecret;
  const getFlwKey = (env?: Record<string, unknown>) =>
    (typeof env?.FLUTTERWAVE_SECRET_KEY === 'string' && env.FLUTTERWAVE_SECRET_KEY) ||
    config.flutterwave.secretKey;
  const getFlwWebhookHash = (env?: Record<string, unknown>) =>
    (typeof env?.FLUTTERWAVE_WEBHOOK_HASH === 'string' && env.FLUTTERWAVE_WEBHOOK_HASH) ||
    config.flutterwave.webhookHash;

  const recordWebhookEventOnce = async (
    provider: 'stripe' | 'flutterwave',
    eventId: string,
    eventType: string,
  ): Promise<boolean> => {
    const existing = await db
      .select({ id: paymentWebhookEvents.id })
      .from(paymentWebhookEvents)
      .where(
        and(
          eq(paymentWebhookEvents.provider, provider),
          eq(paymentWebhookEvents.eventId, eventId),
        ),
      )
      .limit(1);
    if (existing.length > 0) return false;
    await db.insert(paymentWebhookEvents).values({
      id: randomUUID(),
      provider,
      eventId,
      eventType,
      processedAt: new Date().toISOString(),
    });
    return true;
  };

  const activatePaidSubscription = async (args: {
    userId: string;
    tier: PaidSubscriptionTierId;
    billingCycle: BillingCycle;
    provider: 'stripe' | 'flutterwave' | 'sandbox';
    txRef: string;
    providerSessionId?: string | null;
    providerTransactionId?: string | null;
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
    flutterwaveCustomerId?: string | null;
    flutterwaveSubscriptionId?: string | null;
    currentPeriodEndIso?: string | null;
    amountCents?: number;
    receiptUrl?: string | null;
  }) => {
    const now = new Date().toISOString();
    const periodEnd = args.currentPeriodEndIso ?? computeNextPeriodEndIso(args.billingCycle);
    const amountCents = args.amountCents ?? getTierAmountCents(args.tier, args.billingCycle);

    const [existingTx] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.txRef, args.txRef))
      .limit(1);

    const alreadyPaid = existingTx?.status === 'paid';
    let invoiceRow = existingTx;

    if (!existingTx) {
      const [inserted] = await db
        .insert(paymentTransactions)
        .values({
          id: randomUUID(),
          userId: args.userId,
          provider: args.provider,
          providerSessionId: args.providerSessionId ?? null,
          providerTransactionId: args.providerTransactionId ?? null,
          txRef: args.txRef,
          tier: args.tier,
          billingCycle: args.billingCycle,
          amountCents,
          currency: 'USD',
          status: 'paid',
          receiptUrl: args.receiptUrl ?? null,
          paidAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      invoiceRow = inserted;
    } else if (!alreadyPaid) {
      const [updatedTx] = await db
        .update(paymentTransactions)
        .set({
          status: 'paid',
          providerSessionId: args.providerSessionId ?? existingTx.providerSessionId,
          providerTransactionId: args.providerTransactionId ?? existingTx.providerTransactionId,
          receiptUrl: args.receiptUrl ?? existingTx.receiptUrl,
          paidAt: now,
          updatedAt: now,
        })
        .where(eq(paymentTransactions.id, existingTx.id))
        .returning();
      invoiceRow = updatedTx;
    }

    const [updatedUser] = await db
      .update(users)
      .set({
        subscriptionTier: args.tier,
        paymentProvider: args.provider,
        billingCycle: args.billingCycle,
        stripeCustomerId: args.stripeCustomerId ?? undefined,
        stripeSubscriptionId: args.stripeSubscriptionId ?? undefined,
        flutterwaveCustomerId: args.flutterwaveCustomerId ?? undefined,
        flutterwaveSubscriptionId: args.flutterwaveSubscriptionId ?? undefined,
        subscriptionCurrentPeriodEnd: periodEnd,
        subscriptionCancelAtPeriodEnd: false,
        subscriptionUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, args.userId))
      .returning();

    const { bestDiscountReward } = await getActiveQuotaBonuses(db, args.userId);
    if (bestDiscountReward && !alreadyPaid) {
      await consumeDiscountCoupon(db, bestDiscountReward.id);
    }

    if (!alreadyPaid && updatedUser) {
      const plan = getPlan(args.tier, updatedUser.primaryMode);
      await sendAccountSecurityEmail(db, {
        userId: updatedUser.id,
        to: updatedUser.email,
        name: updatedUser.name,
        event: 'billing_updated',
        summary: `Payment verified via ${args.provider.toUpperCase()}. Your Dove ${plan.name} (${args.billingCycle}) subscription is active through ${periodEnd.slice(0, 10)}.`,
      });
    }

    return { updatedUser, invoiceRow, alreadyPaid };
  };

  app.openapi(plansRoute, (c) => {
    c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    return c.json({ plans: ALL_SUBSCRIPTION_PLANS.map(plan => ({ ...plan, launchPriceMonthly: APPROVED_PRICES[plan.id].launchMonthlyCents / 100, launchPriceAnnual: APPROVED_PRICES[plan.id].launchAnnualCents / 100 })), pricingPolicy: PRICING_POLICY }, 200);
  });

  app.openapi(gatewaysRoute, (c) => {
    c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
    const stripeConfigured = Boolean(getStripeKey(c.env));
    const flutterwaveConfigured = Boolean(getFlwKey(c.env));
    const strict = isStrictProduction();
    return c.json(
      {
        stripe: stripeConfigured,
        flutterwave: flutterwaveConfigured,
        sandboxAllowed: !strict,
        strictProduction: strict,
      },
      200,
    );
  });

  // Stripe Webhook
  app.post('/webhook', async (c) => {
    const secret = getStripeWebhookSecret(c.env);
    if (!secret) {
      return c.json({ received: true, mode: 'unconfigured' }, 200);
    }
    const rawBody = await c.req.text();
    const signature = c.req.header('stripe-signature') ?? '';
    if (!verifyStripeWebhookSignature(rawBody, signature, secret)) {
      throw badRequest('Invalid Stripe webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
    }

    const event = JSON.parse(rawBody) as {
      id?: string;
      type?: string;
      data?: {
        object?: {
          id?: string;
          customer?: string;
          subscription?: string;
          amount_total?: number;
          payment_status?: string;
          cancel_at_period_end?: boolean;
          current_period_end?: number;
          hosted_invoice_url?: string;
          metadata?: { userId?: string; tier?: string; billingCycle?: string; txRef?: string };
        };
      };
    };

    if (event.id) {
      const isNew = await recordWebhookEventOnce('stripe', event.id, event.type ?? 'unknown');
      if (!isNew) {
        return c.json({ received: true, deduplicated: true }, 200);
      }
    }

    const obj = event.data?.object;
    if (event.type === 'checkout.session.completed' && obj?.metadata?.userId) {
      const nextTier = normalizeTier(obj.metadata.tier);
      if (nextTier === 'mid' || nextTier === 'plus' || nextTier === 'ultra') {
        const billingCycle: BillingCycle =
          obj.metadata.billingCycle === 'annual' ? 'annual' : 'monthly';
        const stripeKey = getStripeKey(c.env);
        let periodEndIso: string | null = null;
        if (stripeKey && obj.subscription) {
          const sub = await retrieveStripeSubscription(stripeKey, obj.subscription, fetchImpl).catch(
            () => null,
          );
          periodEndIso = sub?.currentPeriodEndIso ?? null;
        }
        await activatePaidSubscription({
          userId: obj.metadata.userId,
          tier: nextTier,
          billingCycle,
          provider: 'stripe',
          txRef: obj.metadata.txRef || `stripe_${obj.id ?? randomUUID()}`,
          providerSessionId: obj.id ?? null,
          stripeCustomerId: obj.customer ?? null,
          stripeSubscriptionId: obj.subscription ?? null,
          currentPeriodEndIso: periodEndIso,
          amountCents: obj.amount_total,
        });
      }
    } else if (event.type === 'invoice.payment_succeeded' && obj?.subscription) {
      const [owner] = await db
        .select()
        .from(users)
        .where(eq(users.stripeSubscriptionId, obj.subscription))
        .limit(1);
      if (owner) {
        const now = new Date().toISOString();
        const cycle: BillingCycle = owner.billingCycle === 'annual' ? 'annual' : 'monthly';
        const nextEnd = computeNextPeriodEndIso(cycle);
        await db
          .update(users)
          .set({
            subscriptionCurrentPeriodEnd: nextEnd,
            subscriptionUpdatedAt: now,
            updatedAt: now,
          })
          .where(eq(users.id, owner.id));
        if (obj.id) {
          const ownerTier = normalizeTier(owner.subscriptionTier);
          const paidTier: PaidSubscriptionTierId =
            ownerTier === 'mid' || ownerTier === 'plus' || ownerTier === 'ultra'
              ? ownerTier
              : 'plus';
          await db
            .insert(paymentTransactions)
            .values({
              id: randomUUID(),
              userId: owner.id,
              provider: 'stripe',
              providerTransactionId: obj.id,
              txRef: `stripe_inv_${obj.id}`,
              tier: paidTier,
              billingCycle: cycle,
              amountCents: getTierAmountCents(paidTier, cycle),
              currency: 'USD',
              status: 'paid',
              receiptUrl: obj.hosted_invoice_url ?? null,
              paidAt: now,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoNothing();
        }
      }
    } else if (event.type === 'invoice.payment_failed' && obj?.subscription) {
      const [owner] = await db
        .select()
        .from(users)
        .where(eq(users.stripeSubscriptionId, obj.subscription))
        .limit(1);
      if (owner) {
        await sendAccountSecurityEmail(db, {
          userId: owner.id,
          to: owner.email,
          name: owner.name,
          event: 'billing_updated',
          summary:
            'Your latest Dove renewal payment failed. Please update your payment method in Billing Portal to avoid losing paid subscription access.',
        });
      }
    } else if (event.type === 'customer.subscription.updated' && obj?.id) {
      const now = new Date().toISOString();
      const periodEndIso =
        typeof obj.current_period_end === 'number'
          ? new Date(obj.current_period_end * 1000).toISOString()
          : undefined;
      await db
        .update(users)
        .set({
          subscriptionCancelAtPeriodEnd: Boolean(obj.cancel_at_period_end),
          ...(periodEndIso ? { subscriptionCurrentPeriodEnd: periodEndIso } : {}),
          updatedAt: now,
        })
        .where(eq(users.stripeSubscriptionId, obj.id));
    } else if (event.type === 'customer.subscription.deleted' && obj?.id) {
      const now = new Date().toISOString();
      const [updated] = await db
        .update(users)
        .set({
          subscriptionTier: 'free',
          stripeSubscriptionId: null,
          subscriptionCancelAtPeriodEnd: false,
          subscriptionCurrentPeriodEnd: null,
          subscriptionUpdatedAt: now,
          updatedAt: now,
        })
        .where(eq(users.stripeSubscriptionId, obj.id))
        .returning();
      if (updated) {
        await sendAccountSecurityEmail(db, {
          userId: updated.id,
          to: updated.email,
          name: updated.name,
          event: 'subscription_cancelled',
          summary: 'Your Dove paid subscription period has ended and your account was moved to Free.',
        });
      }
    }

    return c.json({ received: true }, 200);
  });

  // Flutterwave Webhook (verifies verif-hash + re-queries Flutterwave Verify API)
  app.post('/webhook/flutterwave', async (c) => {
    const flwHash = getFlwWebhookHash(c.env);
    const flwSecret = getFlwKey(c.env);
    if (!flwHash || !flwSecret) {
      return c.json({ received: true, mode: 'unconfigured' }, 200);
    }
    const headerHash = c.req.header('verif-hash');
    if (!verifyFlutterwaveWebhookHash(headerHash, flwHash)) {
      throw badRequest('Invalid Flutterwave webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      event?: string;
      data?: { id?: number | string; tx_ref?: string; status?: string };
    };
    const txId = body.data?.id != null ? String(body.data.id) : null;
    if (!txId) {
      return c.json({ received: true }, 200);
    }

    const isNew = await recordWebhookEventOnce(
      'flutterwave',
      `${body.event ?? 'charge'}:${txId}`,
      body.event ?? 'charge.completed',
    );
    if (!isNew) {
      return c.json({ received: true, deduplicated: true }, 200);
    }

    if (body.event === 'charge.completed' || body.data?.status === 'successful') {
      const verified = await verifyFlutterwaveTransaction(flwSecret, txId, fetchImpl);
      if (verified.verified && verified.meta.userId) {
        const tier = normalizeTier(verified.meta.tier);
        if (tier === 'mid' || tier === 'plus' || tier === 'ultra') {
          const billingCycle: BillingCycle =
            verified.meta.billingCycle === 'annual' ? 'annual' : 'monthly';
          const expectedDollars = getTierAmountCents(tier, billingCycle) / 100;
          if (verified.currency === 'USD' && verified.amount >= expectedDollars) {
            await activatePaidSubscription({
              userId: verified.meta.userId,
              tier,
              billingCycle,
              provider: 'flutterwave',
              txRef: verified.txRef || verified.meta.txRef || `flw_${txId}`,
              providerTransactionId: txId,
              flutterwaveCustomerId: verified.customerId,
              amountCents: Math.round(verified.amount * 100),
            });
          }
        }
      }
    }

    return c.json({ received: true }, 200);
  });

  app.use('/', requireAuth);
  app.use('/select', requireAuth);
  app.use('/checkout', requireAuth);
  app.use('/verify', requireAuth);
  app.use('/cancel', requireAuth);
  app.use('/resume', requireAuth);
  app.use('/invoices', requireAuth);
  app.use('/portal', requireAuth);

  const rejectRawCards = async (c: { req: { raw: Request } }, next: () => Promise<void>) => {
    const raw = await c.req.raw.clone().json().catch(() => null);
    assertNoRawCardData(raw);
    await next();
  };
  app.use('/select', rejectRawCards);
  app.use('/checkout', rejectRawCards);
  app.use('/verify', rejectRawCards);

  const buildUsage = async (
    userId: string,
    tier: string,
    timezone: string,
    primaryMode?: string | null,
  ) => {
    const plan = getPlan(tier, primaryMode);
    const monthPrefix = todayInTimezone(timezone).slice(0, 7);
    const [activeHabits, streakFreezesUsedThisMonth, autoReschedulesUsedThisWeek, manualBusyBlocks] =
      await Promise.all([
        countActiveHabits(db, userId),
        countMonthlyStreakFreezes(db, userId, monthPrefix),
        countWeeklyAutoReschedules(db, userId),
        countManualBusyBlocks(db, userId),
      ]);
    return {
      plan,
      usage: {
        activeHabits,
        maxActiveHabits: plan.limits.maxActiveHabits,
        aiDailyLimit: plan.limits.aiDailyLimit,
        customerTestDailyLimit: plan.limits.customerTestDailyLimit,
      },
      allowances: {
        voiceDailyLimit: plan.limits.voiceDailyLimit,
        dailyTokenLimit: plan.limits.dailyTokenLimit,
        deepTurnsPerDay: plan.limits.deepTurnsPerDay,
        customerTestMonthlyLimit: plan.limits.customerTestMonthlyLimit,
        streakFreezesUsedThisMonth,
        streakFreezesPerMonth: plan.limits.streakFreezesPerMonth,
        autoReschedulesUsedThisWeek,
        autoReschedulesPerWeek: plan.limits.autoReschedulesPerWeek,
        manualBusyBlocks,
        maxManualBusyBlocks: plan.limits.maxManualBusyBlocks,
        calendarSyncDailyLimit: plan.limits.calendarSyncDailyLimit,
        capabilities: plan.capabilities,
      },
    };
  };

  app.openapi(currentRoute, async (c) => {
    const user = c.get('user');
    const currentTier = normalizeTier(user.subscriptionTier);
    const { plan, usage, allowances } = await buildUsage(
      user.id,
      currentTier,
      user.timezone,
      user.primaryMode,
    );

    return c.json(
      {
        currentTier,
        plan,
        usage,
        allowances,
        plans: ALL_SUBSCRIPTION_PLANS,
      },
      200,
    );
  });

  app.openapi(selectRoute, async (c) => {
    const user = c.get('user');
    const { tier } = c.req.valid('json');
    if (isStrictProduction() && tier !== 'free' && tier !== user.subscriptionTier) {
      throw new AppError(
        402,
        'PAYMENT_REQUIRED',
        'Paid plans require verified payment through Stripe or Flutterwave Checkout in production.',
      );
    }

    const now = new Date().toISOString();
    const [updated] = await db
      .update(users)
      .set({
        subscriptionTier: tier,
        paymentProvider: tier === 'free' ? null : 'sandbox',
        billingCycle: tier === 'free' ? null : 'monthly',
        subscriptionCurrentPeriodEnd:
          tier === 'free' ? null : computeNextPeriodEndIso('monthly'),
        subscriptionCancelAtPeriodEnd: false,
        subscriptionUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, user.id))
      .returning();

    const { plan, usage, allowances } = await buildUsage(
      updated.id,
      tier,
      updated.timezone,
      updated.primaryMode,
    );

    if (tier !== user.subscriptionTier) {
      await sendAccountSecurityEmail(db, {
        userId: updated.id,
        to: updated.email,
        name: updated.name,
        event: tier === 'free' ? 'subscription_cancelled' : 'billing_updated',
        summary: `Your Dove subscription plan is now ${plan.name} (${plan.priceLabel}).`,
      });
    }

    return c.json(
      {
        user: toPublicUser(updated),
        currentTier: tier,
        plan,
        usage,
        allowances,
      },
      200,
    );
  });

  app.openapi(checkoutRoute, async (c) => {
    // New catalogue is preview-only until recurring offer/renewal and provider prices are accepted.
    // Existing renewals, invoices, cancellation and portal routes are not repriced here.
    if (isStrictProduction() && !PRICING_POLICY.checkoutEnabled) throw new AppError(503, 'PRICING_ROLLOUT_PENDING', 'New purchases are not open. Launch terms and recurring billing must be verified before checkout is enabled.');
    const user = c.get('user');
    consumeBillingRateLimit(user.id, 'checkout', 15);
    const { tier, billingCycle, provider } = c.req.valid('json');
    const stripeKey = getStripeKey(c.env);
    const flwKey = getFlwKey(c.env);
    const origin = resolveTrustedOrigin(c.req.url);
    const txRef = `dove_${user.id.slice(0, 8)}_${Date.now()}_${randomUUID().slice(0, 8)}`;
    const baseAmountCents = getTierAmountCents(tier, billingCycle);
    const { bestDiscountReward } = await getActiveQuotaBonuses(db, user.id);
    const discountPercent = bestDiscountReward?.discountPercent ?? 0;
    const amountCents = Math.max(100, Math.round(baseAmountCents * (1 - discountPercent / 100)));
    const now = new Date().toISOString();

    if (provider === 'stripe' && stripeKey) {
      const priceId =
        tier === 'mid'
          ? billingCycle === 'annual'
            ? config.stripe.priceIds.midAnnual
            : config.stripe.priceIds.midMonthly
          : tier === 'plus'
            ? billingCycle === 'annual'
              ? config.stripe.priceIds.plusAnnual
              : config.stripe.priceIds.plusMonthly
            : billingCycle === 'annual'
              ? config.stripe.priceIds.ultraAnnual
              : config.stripe.priceIds.ultraMonthly;

      const session = await createStripeCheckoutSession(
        {
          secretKey: stripeKey,
          priceId,
          tier,
          billingCycle,
          amountCents,
          customerEmail: user.email,
          userId: user.id,
          txRef,
          successUrl: `${origin}/plans?checkout=success&provider=stripe&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${origin}/plans?checkout=cancelled`,
        },
        fetchImpl,
      ).catch((err: Error) => {
        throw badRequest(err.message, 'STRIPE_CHECKOUT_ERROR');
      });

      await db.insert(paymentTransactions).values({
        id: randomUUID(),
        userId: user.id,
        provider: 'stripe',
        providerSessionId: session.sessionId,
        txRef,
        tier,
        billingCycle,
        amountCents,
        currency: 'USD',
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });

      return c.json(
        {
          mode: 'stripe' as const,
          provider: 'stripe' as const,
          txRef,
          checkoutUrl: session.checkoutUrl,
          message: 'Redirecting to PCI-compliant Stripe Checkout.',
        },
        200,
      );
    }

    if (provider === 'flutterwave' && flwKey) {
      const planId =
        tier === 'mid'
          ? billingCycle === 'annual'
            ? config.flutterwave.planIds.midAnnual
            : config.flutterwave.planIds.midMonthly
          : tier === 'plus'
            ? billingCycle === 'annual'
              ? config.flutterwave.planIds.plusAnnual
              : config.flutterwave.planIds.plusMonthly
            : billingCycle === 'annual'
              ? config.flutterwave.planIds.ultraAnnual
              : config.flutterwave.planIds.ultraMonthly;

      const flw = await createFlutterwavePaymentLink(
        {
          secretKey: flwKey,
          planId,
          tier,
          billingCycle,
          amountDollars: amountCents / 100,
          customerEmail: user.email,
          customerName: user.name,
          userId: user.id,
          txRef,
          redirectUrl: `${origin}/plans?checkout=success&provider=flutterwave`,
        },
        fetchImpl,
      ).catch((err: Error) => {
        throw badRequest(err.message, 'FLUTTERWAVE_CHECKOUT_ERROR');
      });

      await db.insert(paymentTransactions).values({
        id: randomUUID(),
        userId: user.id,
        provider: 'flutterwave',
        txRef,
        tier,
        billingCycle,
        amountCents,
        currency: 'USD',
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });

      return c.json(
        {
          mode: 'flutterwave' as const,
          provider: 'flutterwave' as const,
          txRef,
          checkoutUrl: flw.checkoutUrl,
          message: 'Redirecting to Flutterwave Checkout (Cards & Mobile Money).',
        },
        200,
      );
    }

    // Strict Production Guard: never allow unpaid sandbox upgrades in production!
    if (isStrictProduction()) {
      throw new AppError(
        402,
        'PAYMENT_GATEWAY_UNCONFIGURED',
        `${provider === 'flutterwave' ? 'Flutterwave' : 'Stripe'} API credentials are not configured on the server. Live payment verification is required in production.`,
      );
    }

    // Development / automated test sandbox fallback (records a sandbox receipt)
    const { updatedUser } = await activatePaidSubscription({
      userId: user.id,
      tier,
      billingCycle,
      provider: 'sandbox',
      txRef,
      amountCents,
    });

    const { plan, usage, allowances } = await buildUsage(
      updatedUser.id,
      tier,
      updatedUser.timezone,
      updatedUser.primaryMode,
    );

    return c.json(
      {
        mode: 'sandbox' as const,
        provider: 'sandbox' as const,
        txRef,
        checkoutUrl: null,
        user: toPublicUser(updatedUser),
        currentTier: tier,
        plan,
        usage,
        allowances,
        message: `Activated ${plan.name} (${billingCycle} billing cycle) in sandbox mode.`,
      },
      200,
    );
  });

  app.openapi(verifyRoute, async (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');

    if (body.provider === 'stripe') {
      const stripeKey = getStripeKey(c.env);
      if (!stripeKey) {
        throw badRequest('Stripe is not configured on the server.', 'PAYMENT_GATEWAY_UNCONFIGURED');
      }
      if (!body.sessionId) {
        throw badRequest('sessionId is required to verify a Stripe Checkout payment.');
      }

      const session = await retrieveStripeCheckoutSession(stripeKey, body.sessionId, fetchImpl).catch(
        (err: Error) => {
          throw badRequest(err.message, 'STRIPE_VERIFY_ERROR');
        },
      );
      if (session.metadata.userId && session.metadata.userId !== user.id) {
        throw badRequest('This payment session belongs to a different user.', 'PAYMENT_MISMATCH');
      }
      if (session.paymentStatus !== 'paid') {
        throw badRequest(
          `Stripe Checkout session is not paid yet (status: ${session.paymentStatus}).`,
          'PAYMENT_NOT_COMPLETED',
        );
      }

      const normalizedMetaTier = normalizeTier(session.metadata.tier);
      const tier: PaidSubscriptionTierId =
        normalizedMetaTier === 'mid' || normalizedMetaTier === 'ultra'
          ? normalizedMetaTier
          : 'plus';
      const billingCycle: BillingCycle =
        session.metadata.billingCycle === 'annual' ? 'annual' : 'monthly';
      const sub = session.subscriptionId
        ? await retrieveStripeSubscription(stripeKey, session.subscriptionId, fetchImpl).catch(
            () => null,
          )
        : null;

      const { updatedUser, invoiceRow, alreadyPaid } = await activatePaidSubscription({
        userId: user.id,
        tier,
        billingCycle,
        provider: 'stripe',
        txRef: session.metadata.txRef || `stripe_${session.id}`,
        providerSessionId: session.id,
        stripeCustomerId: session.customerId,
        stripeSubscriptionId: session.subscriptionId,
        currentPeriodEndIso: sub?.currentPeriodEndIso ?? null,
        amountCents: session.amountTotal ?? undefined,
      });

      const { plan, usage, allowances } = await buildUsage(
        updatedUser.id,
        tier,
        updatedUser.timezone,
        updatedUser.primaryMode,
      );

      return c.json(
        {
          alreadyProcessed: alreadyPaid,
          user: toPublicUser(updatedUser),
          currentTier: tier,
          plan,
          usage,
          allowances,
          invoice: invoiceRow ?? undefined,
        },
        200,
      );
    }

    // Flutterwave verification
    const flwKey = getFlwKey(c.env);
    if (!flwKey) {
      throw badRequest(
        'Flutterwave is not configured on the server.',
        'PAYMENT_GATEWAY_UNCONFIGURED',
      );
    }
    if (!body.transactionId) {
      throw badRequest('transactionId is required to verify a Flutterwave payment.');
    }

    const verified = await verifyFlutterwaveTransaction(
      flwKey,
      body.transactionId,
      fetchImpl,
    ).catch((err: Error) => {
      throw badRequest(err.message, 'FLUTTERWAVE_VERIFY_ERROR');
    });

    if (!verified.verified) {
      throw badRequest(
        `Flutterwave payment status is "${verified.status}", not successful.`,
        'PAYMENT_NOT_COMPLETED',
      );
    }
    if (verified.meta.userId && verified.meta.userId !== user.id) {
      throw badRequest('This Flutterwave transaction belongs to another user.', 'PAYMENT_MISMATCH');
    }

    const txRef = verified.txRef || body.txRef || `flw_${body.transactionId}`;
    const [pendingTx] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.txRef, txRef))
      .limit(1);

    const rawMetaTier = normalizeTier(pendingTx?.tier ?? verified.meta.tier);
    const tier: PaidSubscriptionTierId =
      rawMetaTier === 'mid' || rawMetaTier === 'ultra' ? rawMetaTier : 'plus';
    const billingCycle: BillingCycle =
      pendingTx?.billingCycle === 'annual' || verified.meta.billingCycle === 'annual'
        ? 'annual'
        : 'monthly';

    const expectedDollars = getTierAmountCents(tier, billingCycle) / 100;
    if (verified.currency !== 'USD' || verified.amount < expectedDollars) {
      throw badRequest(
        `Verified amount (${verified.currency} ${verified.amount}) does not match expected USD ${expectedDollars}.`,
        'PAYMENT_AMOUNT_MISMATCH',
      );
    }

    const { updatedUser, invoiceRow, alreadyPaid } = await activatePaidSubscription({
      userId: user.id,
      tier,
      billingCycle,
      provider: 'flutterwave',
      txRef,
      providerTransactionId: body.transactionId,
      flutterwaveCustomerId: verified.customerId,
      amountCents: Math.round(verified.amount * 100),
    });

    const { plan, usage, allowances } = await buildUsage(
      updatedUser.id,
      tier,
      updatedUser.timezone,
      updatedUser.primaryMode,
    );

    return c.json(
      {
        alreadyProcessed: alreadyPaid,
        user: toPublicUser(updatedUser),
        currentTier: tier,
        plan,
        usage,
        allowances,
        invoice: invoiceRow ?? undefined,
      },
      200,
    );
  });

  app.openapi(portalRoute, async (c) => {
    const user = c.get('user');
    const stripeKey = getStripeKey(c.env);
    const [row] = await db
      .select({ stripeCustomerId: users.stripeCustomerId })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (stripeKey && row?.stripeCustomerId) {
      const origin = resolveTrustedOrigin(c.req.url);
      const portalUrl = await createStripePortalSession(
        stripeKey,
        row.stripeCustomerId,
        `${origin}/settings`,
        fetchImpl,
      );
      if (portalUrl) {
        return c.json({ mode: 'stripe' as const, portalUrl }, 200);
      }
    }

    return c.json({ mode: 'sandbox' as const, portalUrl: null }, 200);
  });

  // Cancel at period end (retains access until subscriptionCurrentPeriodEnd)
  app.openapi(cancelRoute, async (c) => {
    const user = c.get('user');
    const currentTier = normalizeTier(user.subscriptionTier);
    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (currentTier === 'free' || !row) {
      const { plan, usage, allowances } = await buildUsage(
        user.id,
        'free',
        user.timezone,
        user.primaryMode,
      );
      return c.json(
        {
          user: toPublicUser(row!),
          currentTier: 'free' as const,
          plan,
          usage,
          allowances,
          message: 'Your account is already on the Free plan.',
        },
        200,
      );
    }

    const stripeKey = getStripeKey(c.env);
    let periodEndIso =
      row.subscriptionCurrentPeriodEnd ??
      computeNextPeriodEndIso(row.billingCycle === 'annual' ? 'annual' : 'monthly');

    if (stripeKey && row.stripeSubscriptionId) {
      const stripeRes = await updateStripeSubscriptionCancelAtPeriodEnd(
        stripeKey,
        row.stripeSubscriptionId,
        true,
        fetchImpl,
      ).catch(() => null);
      if (stripeRes?.currentPeriodEndIso) {
        periodEndIso = stripeRes.currentPeriodEndIso;
      }
    }

    const now = new Date().toISOString();
    const [updated] = await db
      .update(users)
      .set({
        subscriptionCancelAtPeriodEnd: true,
        subscriptionCurrentPeriodEnd: periodEndIso,
        subscriptionUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, user.id))
      .returning();

    const { plan, usage, allowances } = await buildUsage(
      updated.id,
      currentTier,
      updated.timezone,
      updated.primaryMode,
    );

    await sendAccountSecurityEmail(db, {
      userId: updated.id,
      to: updated.email,
      name: updated.name,
      event: 'subscription_cancelled',
      summary: `Your Dove ${plan.name} subscription is scheduled to cancel at the end of your current billing period (${periodEndIso.slice(0, 10)}). You retain full access until then.`,
    });

    return c.json(
      {
        user: toPublicUser(updated),
        currentTier,
        plan,
        usage,
        allowances,
        message: `Subscription scheduled to cancel on ${periodEndIso.slice(0, 10)}. You keep full ${plan.name} access until then.`,
      },
      200,
    );
  });

  app.openapi(resumeRoute, async (c) => {
    const user = c.get('user');
    const currentTier = normalizeTier(user.subscriptionTier);
    const [row] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
    if (!row || currentTier === 'free') {
      throw badRequest('Only an active paid subscription can be resumed.');
    }

    const stripeKey = getStripeKey(c.env);
    if (stripeKey && row.stripeSubscriptionId) {
      await updateStripeSubscriptionCancelAtPeriodEnd(
        stripeKey,
        row.stripeSubscriptionId,
        false,
        fetchImpl,
      ).catch((err: Error) => {
        throw badRequest(err.message, 'STRIPE_RESUME_ERROR');
      });
    }

    const now = new Date().toISOString();
    const [updated] = await db
      .update(users)
      .set({
        subscriptionCancelAtPeriodEnd: false,
        subscriptionUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, user.id))
      .returning();

    const { plan, usage, allowances } = await buildUsage(
      updated.id,
      currentTier,
      updated.timezone,
      updated.primaryMode,
    );

    await sendAccountSecurityEmail(db, {
      userId: updated.id,
      to: updated.email,
      name: updated.name,
      event: 'billing_updated',
      summary: `Your Dove ${plan.name} subscription auto-renewal has been resumed.`,
    });

    return c.json(
      {
        user: toPublicUser(updated),
        currentTier,
        plan,
        usage,
        allowances,
        message: `Auto-renewal restored for your Dove ${plan.name} subscription.`,
      },
      200,
    );
  });

  app.openapi(invoicesRoute, async (c) => {
    const user = c.get('user');
    const rows = await withRlsContext(db, user.id, (tx) =>
      tx
        .select()
        .from(paymentTransactions)
        .where(eq(paymentTransactions.userId, user.id))
        .orderBy(desc(paymentTransactions.createdAt))
        .limit(50),
    );
    return c.json(
      {
        invoices: rows.map((r) => ({
          id: r.id,
          provider: r.provider,
          txRef: r.txRef,
          tier: r.tier,
          billingCycle: r.billingCycle,
          amountCents: r.amountCents,
          currency: r.currency,
          status: r.status,
          receiptUrl: r.receiptUrl ?? null,
          paidAt: r.paidAt ?? null,
          createdAt: r.createdAt,
        })),
      },
      200,
    );
  });

  return app;
}
