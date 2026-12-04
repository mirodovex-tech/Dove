import { eq } from 'drizzle-orm';
import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { users } from '../db/schema.js';
import { todayInTimezone } from '../lib/dates.js';
import {
  ALL_SUBSCRIPTION_PLANS,
  countActiveHabits,
  countManualBusyBlocks,
  countMonthlyStreakFreezes,
  countWeeklyAutoReschedules,
  getPlan,
  normalizeTier,
} from '../lib/subscriptions.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import {
  currentSubscriptionResponseSchema,
  plansListResponseSchema,
  selectSubscriptionRequestSchema,
  selectSubscriptionResponseSchema,
} from '../schemas/subscriptions.js';
import type { AppBindings } from '../types.js';
import { toPublicUser } from './auth.js';

const TAGS = ['Subscriptions'];

const plansRoute = createRoute({
  method: 'get',
  path: '/plans',
  tags: TAGS,
  summary: 'List all Dove subscription tiers',
  description: 'Returns the 3 subscription tiers, prices, limits, capabilities, and features.',
  responses: {
    200: { description: 'Available subscription plans', ...jsonContent(plansListResponseSchema) },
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
  summary: 'Select or change subscription tier',
  description: 'Updates the signed-in account to Free, Plus, or Business.',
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

export function createSubscriptionRoutes(db: AppDatabase) {
  const app = new OpenAPIHono<AppBindings>();
  const requireAuth = createRequireAuth(db);

  app.openapi(plansRoute, (c) => c.json({ plans: ALL_SUBSCRIPTION_PLANS }, 200));

  app.use('/', requireAuth);
  app.use('/select', requireAuth);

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
    const now = new Date().toISOString();

    const [updated] = await db
      .update(users)
      .set({
        subscriptionTier: tier,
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

  return app;
}
