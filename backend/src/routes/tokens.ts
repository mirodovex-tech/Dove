import { and, eq, isNull } from 'drizzle-orm';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import { users } from '../db/schema.js';
import { AppError, badRequest, notFound } from '../lib/errors.js';
import { sanitizeText } from '../lib/sanitize.js';
import { normalizeTier } from '../lib/subscriptions.js';
import {
  TOKEN_STORE_ITEMS,
  awardTokens,
  ensureReferralCode,
  getLeaderboard,
  getWalletSummary,
  redeemStoreItem,
} from '../lib/dove-tokens.js';
import { createRequireAuth } from '../middleware/auth.js';
import { commonErrors, jsonContent } from '../openapi.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Tokens'];

const metalSpecSchema = z.object({
  metal: z.enum(['wood', 'bronze', 'silver', 'gold']),
  name: z.string(),
  tierId: z.enum(['free', 'mid', 'plus', 'ultra']),
  tierName: z.string(),
  multiplier: z.number().int(),
  perTaskTokens: z.number().int(),
  fullDayBonusTokens: z.number().int(),
  perTaskXp: z.number().int(),
  fullDayXp: z.number().int(),
  accentHex: z.string(),
  tagline: z.string(),
});

const leagueSchema = z.object({
  id: z.string(),
  name: z.string(),
  minScore: z.number().int(),
  accent: z.string(),
});

const walletResponseSchema = z.object({
  tier: z.enum(['free', 'mid', 'plus', 'ultra']),
  effectiveTier: z.enum(['free', 'mid', 'plus', 'ultra']),
  currentMetal: metalSpecSchema,
  allMetals: z.array(metalSpecSchema),
  balances: z.object({
    totalTokensEarned: z.number().int(),
    powerBalance: z.number().int(),
    powerEarned: z.number().int(),
    powerSpent: z.number().int(),
    byMetal: z.object({
      wood: z.number().int(),
      bronze: z.number().int(),
      silver: z.number().int(),
      gold: z.number().int(),
    }),
  }),
  xp: z.object({
    xpTotal: z.number().int(),
    weeklyXp: z.number().int(),
    level: z.number().int(),
    fullDayStreak: z.number().int(),
    lastFullDayDate: z.string().nullable(),
    weeklyRankingScore: z.number().int(),
    allTimeRankingScore: z.number().int(),
    league: leagueSchema,
    nextLeague: leagueSchema.nullable(),
  }),
  profile: z.object({
    leaderboardHandle: z.string().nullable(),
    displayName: z.string(),
    showOnLeaderboard: z.boolean(),
    referralCode: z.string(),
    hasClaimedReferral: z.boolean(),
    hasCrown: z.boolean(),
    rankBoostScore: z.number().int(),
    activeDiscountPercent: z.number().int().nullable(),
  }),
  roadmap: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      tokens: z.number().int(),
      requirement: z.string(),
      badge: z.string(),
    }),
  ),
  activeRewards: z.array(
    z.object({
      id: z.string(),
      itemId: z.string(),
      kind: z.string(),
      tierGrant: z.string().nullable(),
      discountPercent: z.number().int().nullable(),
      bonusAmount: z.number().int(),
      remainingUses: z.number().int(),
      expiresAt: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  recentLedger: z.array(
    z.object({
      id: z.string(),
      metal: z.string(),
      delta: z.number().int(),
      powerDelta: z.number().int(),
      xpDelta: z.number().int(),
      source: z.string(),
      description: z.string(),
      createdAt: z.string(),
    }),
  ),
});

const storeItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.enum(['tier_passes', 'power_ups', 'discounts', 'rankings']),
  kind: z.enum(['tier_pass', 'quota_boost', 'discount_coupon', 'rank_boost', 'cosmetic_crown']),
  powerCost: z.number().int(),
  tierGrant: z.enum(['mid', 'plus', 'ultra']).optional(),
  discountPercent: z.number().int().optional(),
  bonusAmount: z.number().int().optional(),
  durationHours: z.number().int().optional(),
  badge: z.string(),
  affordable: z.boolean(),
});

const walletRoute = createRoute({
  method: 'get',
  path: '/wallet',
  tags: TAGS,
  summary: 'Get Dove Token wallet, metal multiplier, XP league, roadmap, and active perks',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'User Dove Token wallet & XP summary',
      ...jsonContent(walletResponseSchema),
    },
    ...commonErrors,
  },
});

const storeRoute = createRoute({
  method: 'get',
  path: '/store',
  tags: TAGS,
  summary: 'List Token Store perks, 24h tier passes, future discounts, and rank boosts',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Available Token Store catalog with current affordability',
      ...jsonContent(
        z.object({
          powerBalance: z.number().int(),
          currentMetal: metalSpecSchema,
          items: z.array(storeItemSchema),
        }),
      ),
    },
    ...commonErrors,
  },
});

const redeemRoute = createRoute({
  method: 'post',
  path: '/redeem',
  tags: TAGS,
  summary: 'Redeem Dove Token Power for a feature pass, discount coupon, or rank boost',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      ...jsonContent(z.object({ itemId: z.string().min(1).max(80) })),
    },
  },
  responses: {
    200: {
      description: 'Redeemed store item and updated wallet',
      ...jsonContent(
        z.object({
          message: z.string(),
          redeemedItemId: z.string(),
          wallet: walletResponseSchema,
        }),
      ),
    },
    ...commonErrors,
  },
});

const leaderboardRoute = createRoute({
  method: 'get',
  path: '/leaderboard',
  tags: TAGS,
  summary: 'Get Top 100 XP + Dove Token Leaderboard & Weekly Leagues',
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      scope: z.enum(['weekly', 'all_time']).default('weekly'),
    }),
  },
  responses: {
    200: {
      description: 'Ranked leaderboard entries and weekly leagues',
      ...jsonContent(
        z.object({
          scope: z.enum(['weekly', 'all_time']),
          leagues: z.array(leagueSchema),
          totalRankedUsers: z.number().int(),
          top100: z.array(
            z.object({
              rank: z.number().int(),
              displayName: z.string(),
              tier: z.enum(['free', 'mid', 'plus', 'ultra']),
              metal: z.enum(['wood', 'bronze', 'silver', 'gold']),
              metalName: z.string(),
              xp: z.number().int(),
              tokensEarned: z.number().int(),
              rankingScore: z.number().int(),
              league: z.string(),
              leagueId: z.string(),
              fullDayStreak: z.number().int(),
              hasCrown: z.boolean(),
              isBoosted: z.boolean(),
              isSelf: z.boolean(),
            }),
          ),
          myEntry: z
            .object({
              rank: z.number().int().nullable(),
              displayName: z.string(),
              tier: z.enum(['free', 'mid', 'plus', 'ultra']),
              metal: z.enum(['wood', 'bronze', 'silver', 'gold']),
              metalName: z.string(),
              xp: z.number().int(),
              tokensEarned: z.number().int(),
              rankingScore: z.number().int(),
              league: z.string(),
              leagueId: z.string(),
              fullDayStreak: z.number().int(),
              hasCrown: z.boolean(),
              isBoosted: z.boolean(),
              visiblePublicly: z.boolean(),
            })
            .nullable(),
        }),
      ),
    },
    ...commonErrors,
  },
});

const updateProfileRoute = createRoute({
  method: 'patch',
  path: '/profile',
  tags: TAGS,
  summary: 'Update public leaderboard handle or visibility opt-in',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      ...jsonContent(
        z.object({
          leaderboardHandle: z
            .string()
            .trim()
            .transform(sanitizeText)
            .pipe(z.string().min(2).max(28))
            .nullable()
            .optional(),
          showOnLeaderboard: z.boolean().optional(),
        }),
      ),
    },
  },
  responses: {
    200: {
      description: 'Updated wallet & leaderboard profile',
      ...jsonContent(walletResponseSchema),
    },
    ...commonErrors,
  },
});

const claimReferralRoute = createRoute({
  method: 'post',
  path: '/referral/claim',
  tags: TAGS,
  summary: 'Claim a friend referral code to earn +10 Dove Tokens for both users',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      ...jsonContent(z.object({ code: z.string().trim().min(4).max(32) })),
    },
  },
  responses: {
    200: {
      description: 'Referral bonus credited to both accounts',
      ...jsonContent(
        z.object({
          message: z.string(),
          tokensAwarded: z.number().int(),
          wallet: walletResponseSchema,
        }),
      ),
    },
    ...commonErrors,
  },
});

export function createTokenRoutes(db: AppDatabase) {
  const app = new OpenAPIHono<AppBindings>();
  app.use('*', createRequireAuth(db));

  app.openapi(walletRoute, async (c) => {
    const user = c.get('user');
    const wallet = await getWalletSummary(db, user);
    return c.json(wallet, 200);
  });

  app.openapi(storeRoute, async (c) => {
    const user = c.get('user');
    const wallet = await getWalletSummary(db, user);
    return c.json(
      {
        powerBalance: wallet.balances.powerBalance,
        currentMetal: wallet.currentMetal,
        items: TOKEN_STORE_ITEMS.map((item) => ({
          ...item,
          affordable: wallet.balances.powerBalance >= item.powerCost,
        })),
      },
      200,
    );
  });

  app.openapi(redeemRoute, async (c) => {
    const user = c.get('user');
    const { itemId } = c.req.valid('json');
    const result = await redeemStoreItem(db, user, itemId);
    return c.json(
      {
        message: `Unlocked "${result.redeemedItem.name}"!`,
        redeemedItemId: result.redeemedItem.id,
        wallet: result.wallet,
      },
      200,
    );
  });

  app.openapi(leaderboardRoute, async (c) => {
    const user = c.get('user');
    const { scope } = c.req.valid('query');
    const data = await getLeaderboard(db, user, scope);
    return c.json(data, 200);
  });

  app.openapi(updateProfileRoute, async (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');
    await db
      .update(users)
      .set({
        ...(body.leaderboardHandle !== undefined
          ? { leaderboardHandle: body.leaderboardHandle }
          : {}),
        ...(body.showOnLeaderboard !== undefined
          ? { showOnLeaderboard: body.showOnLeaderboard }
          : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, user.id));
    const wallet = await getWalletSummary(db, user);
    return c.json(wallet, 200);
  });

  app.openapi(claimReferralRoute, async (c) => {
    const user = c.get('user');
    const normalizedCode = c.req.valid('json').code.trim().toUpperCase();
    const myCode = await ensureReferralCode(db, user.id);

    const [uRow] = await db
      .select({ referredByUserId: users.referredByUserId })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (uRow?.referredByUserId) {
      throw new AppError(
        409,
        'REFERRAL_ALREADY_CLAIMED',
        'You have already claimed a referral bonus.',
      );
    }
    if (normalizedCode === myCode.toUpperCase()) {
      throw badRequest('You cannot claim your own referral code.', 'SELF_REFERRAL_NOT_ALLOWED');
    }

    const [referrer] = await db
      .select()
      .from(users)
      .where(eq(users.referralCode, normalizedCode))
      .limit(1);

    if (!referrer) {
      throw notFound('No Dove user matches that referral code.', 'REFERRAL_NOT_FOUND');
    }

    const claimedRows = await db
      .update(users)
      .set({ referredByUserId: referrer.id, updatedAt: new Date().toISOString() })
      .where(and(eq(users.id, user.id), isNull(users.referredByUserId)))
      .returning({ id: users.id });

    if (claimedRows.length === 0) {
      throw new AppError(
        409,
        'REFERRAL_ALREADY_CLAIMED',
        'You have already claimed a referral bonus.',
      );
    }

    const guestAward = await awardTokens(db, {
      userId: user.id,
      tier: normalizeTier(user.subscriptionTier),
      timezone: user.timezone,
      tokens: 10,
      source: 'referral_bonus',
      idempotencyKey: `referral_claim:${user.id}`,
      description: `Joined via Dove referral code ${normalizedCode}`,
      metadata: { referrerId: referrer.id },
    });

    await awardTokens(db, {
      userId: referrer.id,
      tier: normalizeTier(referrer.subscriptionTier),
      timezone: referrer.timezone,
      tokens: 10,
      source: 'referral_bonus',
      idempotencyKey: `referral_invite:${user.id}`,
      description: `Friend joined using your referral code!`,
      metadata: { invitedUserId: user.id },
    });

    const wallet = await getWalletSummary(db, user);
    return c.json(
      {
        message: `Referral applied! +${guestAward.tokens} ${wallet.currentMetal.name}s credited to both accounts.`,
        tokensAwarded: guestAward.tokens,
        wallet,
      },
      200,
    );
  });

  return app;
}
