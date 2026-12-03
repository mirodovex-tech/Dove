import { eq } from 'drizzle-orm';
import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { users } from '../db/schema.js';
import {
  ALL_SUBSCRIPTION_PLANS,
  countActiveHabits,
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
  description: 'Returns the 3 subscription tiers, prices, limits, and features.',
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
      description: 'Current subscription plan and habit/AI limits',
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

  const buildUsage = (userId: string, tier: string) => {
    const plan = getPlan(tier);
    return {
      plan,
      usage: {
        activeHabits: countActiveHabits(db, userId),
        maxActiveHabits: plan.limits.maxActiveHabits,
        aiDailyLimit: plan.limits.aiDailyLimit,
        customerTestDailyLimit: plan.limits.customerTestDailyLimit,
      },
    };
  };

  app.openapi(currentRoute, (c) => {
    const user = c.get('user');
    const currentTier = normalizeTier(user.subscriptionTier);
    const { plan, usage } = buildUsage(user.id, currentTier);

    return c.json(
      {
        currentTier,
        plan,
        usage,
        plans: ALL_SUBSCRIPTION_PLANS,
      },
      200,
    );
  });

  app.openapi(selectRoute, (c) => {
    const user = c.get('user');
    const { tier } = c.req.valid('json');
    const now = new Date().toISOString();

    const updated = db
      .update(users)
      .set({
        subscriptionTier: tier,
        subscriptionUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, user.id))
      .returning()
      .get();

    const { plan, usage } = buildUsage(updated.id, tier);
    return c.json(
      {
        user: toPublicUser(updated),
        currentTier: tier,
        plan,
        usage,
      },
      200,
    );
  });

  return app;
}
