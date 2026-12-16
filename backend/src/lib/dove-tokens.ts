import { randomUUID } from 'node:crypto';
import { and, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import {
  checkins,
  habits,
  tokenLedger,
  tokenRewards,
  users,
  type HabitRow,
  type TokenLedgerRow,
  type TokenRewardRow,
} from '../db/schema.js';
import { addDays, startOfWeek, todayInTimezone } from './dates.js';
import { AppError, badRequest } from './errors.js';
import { isScheduledOn } from './streaks.js';
import { toSchedule } from '../services/habits.js';
import {
  SUBSCRIPTION_TIER_IDS,
  normalizeTier,
  type PaidSubscriptionTierId,
  type SubscriptionTierId,
} from './subscriptions.js';
import type { AuthUser } from '../types.js';

export const TOKEN_METALS = ['wood', 'bronze', 'silver', 'gold'] as const;
export type TokenMetalId = (typeof TOKEN_METALS)[number];

export type TokenMetalSpec = {
  metal: TokenMetalId;
  name: string;
  tierId: SubscriptionTierId;
  tierName: string;
  multiplier: number;
  perTaskTokens: number;
  fullDayBonusTokens: number;
  perTaskXp: number;
  fullDayXp: number;
  accentHex: string;
  tagline: string;
};

export const TIER_TOKEN_SPECS: Record<SubscriptionTierId, TokenMetalSpec> = {
  free: {
    metal: 'wood',
    name: 'Wood Token',
    tierId: 'free',
    tierName: 'Free',
    multiplier: 1,
    perTaskTokens: 1,
    fullDayBonusTokens: 2,
    perTaskXp: 10,
    fullDayXp: 25,
    accentHex: '#b45309',
    tagline: 'Starter discipline tokens (1x Shop & XP power)',
  },
  mid: {
    metal: 'bronze',
    name: 'Bronze Token',
    tierId: 'mid',
    tierName: 'Mid',
    multiplier: 2,
    perTaskTokens: 1,
    fullDayBonusTokens: 2,
    perTaskXp: 20,
    fullDayXp: 50,
    accentHex: '#cd7f32',
    tagline: 'Forged consistency tokens (2x Shop & XP power)',
  },
  plus: {
    metal: 'silver',
    name: 'Silver Token',
    tierId: 'plus',
    tierName: 'Plus',
    multiplier: 3,
    perTaskTokens: 1,
    fullDayBonusTokens: 2,
    perTaskXp: 30,
    fullDayXp: 75,
    accentHex: '#94a3b8',
    tagline: 'Precision builder tokens (3x Shop & XP power)',
  },
  ultra: {
    metal: 'gold',
    name: 'Gold Token',
    tierId: 'ultra',
    tierName: 'Ultra',
    multiplier: 5,
    perTaskTokens: 1,
    fullDayBonusTokens: 2,
    perTaskXp: 50,
    fullDayXp: 125,
    accentHex: '#f59e0b',
    tagline: 'Apex sovereign tokens (5x Shop & XP power)',
  },
};

export const TOKEN_ROADMAP_MILESTONES = [
  {
    id: 'task_complete',
    title: 'Accomplish a scheduled task',
    tokens: 1,
    requirement: '1 completed task',
    badge: 'Daily Action',
  },
  {
    id: 'full_day_bonus',
    title: 'Full daily objective fulfillment',
    tokens: 2,
    requirement: '100% of scheduled tasks done in a day',
    badge: 'First Milestone',
  },
  {
    id: 'streak_3',
    title: '3-day full-objective streak',
    tokens: 5,
    requirement: '3 consecutive full days',
    badge: 'Momentum',
  },
  {
    id: 'streak_7',
    title: '7-day full-objective streak',
    tokens: 12,
    requirement: '7 consecutive full days',
    badge: 'Weekly Mastery',
  },
  {
    id: 'streak_14',
    title: '14-day full-objective streak',
    tokens: 25,
    requirement: '14 consecutive full days',
    badge: 'Fortnight Forge',
  },
  {
    id: 'streak_30',
    title: '30-day full-objective streak',
    tokens: 60,
    requirement: '30 consecutive full days',
    badge: 'Apex Discipline',
  },
  {
    id: 'dream_milestone',
    title: 'Dream roadmap milestone',
    tokens: 20,
    requirement: 'Onboarding Dream Plan or every 10th goal milestone',
    badge: 'Dream Builder',
  },
] as const;

export type TokenRewardKind =
  | 'tier_pass'
  | 'quota_boost'
  | 'discount_coupon'
  | 'rank_boost'
  | 'cosmetic_crown';

export type TokenStoreItem = {
  id: string;
  name: string;
  description: string;
  category: 'tier_passes' | 'power_ups' | 'discounts' | 'rankings';
  kind: TokenRewardKind;
  powerCost: number;
  tierGrant?: PaidSubscriptionTierId;
  discountPercent?: number;
  bonusAmount?: number;
  durationHours?: number;
  badge: string;
};

export const TOKEN_STORE_ITEMS: TokenStoreItem[] = [
  {
    id: 'try_mid_24h',
    name: 'Try Mid Tier (24h Pass)',
    description:
      'Unlock unlimited habits, 23 smart AI models, Vacation Mode, and all 7+ neural voices for 24 hours.',
    category: 'tier_passes',
    kind: 'tier_pass',
    powerCost: 12,
    tierGrant: 'mid',
    durationHours: 24,
    badge: '24h Trial',
  },
  {
    id: 'try_plus_24h',
    name: 'Try Plus Tier (24h Pass)',
    description:
      'Unlock 31 AI models, Voicebox Studio, hands-free Dove Voice, and 100-Customer Market Tests for 24 hours.',
    category: 'tier_passes',
    kind: 'tier_pass',
    powerCost: 24,
    tierGrant: 'plus',
    durationHours: 24,
    badge: 'Popular Pass',
  },
  {
    id: 'try_ultra_24h',
    name: 'Try Ultra Tier (24h Pass)',
    description:
      'Experience all 38 flagship AI models, 100 deep turns/day, and priority reasoning for 24 hours.',
    category: 'tier_passes',
    kind: 'tier_pass',
    powerCost: 40,
    tierGrant: 'ultra',
    durationHours: 24,
    badge: 'Apex Pass',
  },
  {
    id: 'streak_freeze_pack',
    name: 'Extra Streak Freeze',
    description: 'Adds +1 extra Streak Freeze allowance so a busy day never breaks your streak.',
    category: 'power_ups',
    kind: 'quota_boost',
    powerCost: 8,
    bonusAmount: 1,
    durationHours: 24 * 30,
    badge: 'Protection',
  },
  {
    id: 'deep_turns_pack',
    name: '+5 Deep AI Turns',
    description: 'Adds +5 flagship Deep Mode reasoning turns for today across any tier.',
    category: 'power_ups',
    kind: 'quota_boost',
    powerCost: 10,
    bonusAmount: 5,
    durationHours: 24,
    badge: 'AI Boost',
  },
  {
    id: 'market_test_pass',
    name: '100-Customer Market Test Pass',
    description: 'Adds +1 extra 100-Customer Market Simulation run (works even on Free/Mid!).',
    category: 'power_ups',
    kind: 'quota_boost',
    powerCost: 15,
    bonusAmount: 1,
    durationHours: 24 * 14,
    badge: 'Business',
  },
  {
    id: 'discount_10',
    name: '10% Off Future Upgrade',
    description:
      'Redeemable coupon automatically taking 10% off your next Mid, Plus, or Ultra checkout.',
    category: 'discounts',
    kind: 'discount_coupon',
    powerCost: 35,
    discountPercent: 10,
    durationHours: 24 * 90,
    badge: '10% OFF',
  },
  {
    id: 'discount_20',
    name: '20% Off Future Upgrade',
    description:
      'Redeemable coupon automatically taking 20% off your next Mid, Plus, or Ultra checkout.',
    category: 'discounts',
    kind: 'discount_coupon',
    powerCost: 65,
    discountPercent: 20,
    durationHours: 24 * 90,
    badge: '20% OFF',
  },
  {
    id: 'discount_30',
    name: '30% Off Future Upgrade',
    description:
      'Maximum loyalty discount: 30% off your next Mid, Plus, or Ultra subscription checkout.',
    category: 'discounts',
    kind: 'discount_coupon',
    powerCost: 100,
    discountPercent: 30,
    durationHours: 24 * 90,
    badge: '30% OFF',
  },
  {
    id: 'rank_boost_250',
    name: 'Leaderboard Rank Boost (+250)',
    description: 'Adds +250 Ranking Score on the Global & Weekly Leaderboard for 7 days.',
    category: 'rankings',
    kind: 'rank_boost',
    powerCost: 15,
    bonusAmount: 250,
    durationHours: 24 * 7,
    badge: '+250 Rank',
  },
  {
    id: 'crown_spotlight',
    name: 'Golden Crown & Spotlight (7d)',
    description:
      'Equips a Golden Crown & radiant spotlight row on the Top 100 Leaderboard for 7 days.',
    category: 'rankings',
    kind: 'cosmetic_crown',
    powerCost: 25,
    bonusAmount: 1,
    durationHours: 24 * 7,
    badge: 'Prestige',
  },
];

export const WEEKLY_LEAGUES = [
  { id: 'wood_seed', name: 'Wood Seed', minScore: 0, accent: '#b45309' },
  { id: 'bronze_spark', name: 'Bronze Spark', minScore: 100, accent: '#cd7f32' },
  { id: 'silver_wing', name: 'Silver Wing', minScore: 350, accent: '#94a3b8' },
  { id: 'gold_crest', name: 'Gold Crest', minScore: 900, accent: '#f59e0b' },
  { id: 'dove_elite', name: 'Dove Elite', minScore: 2000, accent: '#22d3ee' },
] as const;

export function getLeagueForScore(score: number) {
  let current: (typeof WEEKLY_LEAGUES)[number] = WEEKLY_LEAGUES[0];
  let next: (typeof WEEKLY_LEAGUES)[number] | null = WEEKLY_LEAGUES[1];
  for (let i = 0; i < WEEKLY_LEAGUES.length; i++) {
    if (score >= WEEKLY_LEAGUES[i].minScore) {
      current = WEEKLY_LEAGUES[i];
      next = WEEKLY_LEAGUES[i + 1] ?? null;
    }
  }
  return { current, next };
}

export function getTokenSpecForTier(tier: string | null | undefined): TokenMetalSpec {
  return TIER_TOKEN_SPECS[normalizeTier(tier)];
}

export function getWeekKey(timezone: string, now = new Date()): string {
  const today = todayInTimezone(timezone || 'UTC', now);
  return startOfWeek(today, 1);
}

export function buildDefaultHandle(userId: string): string {
  const clean =
    userId
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 4)
      .toUpperCase() || 'DOVE';
  return `Dove #${clean}`;
}

export function buildReferralCode(userId: string): string {
  const clean =
    userId
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 6)
      .toUpperCase() || 'DOVE01';
  return `DOVE-${clean}`;
}

export async function ensureReferralCode(
  db: AppDatabase,
  userId: string,
  existing?: string | null,
): Promise<string> {
  if (existing && existing.trim()) return existing;
  const code = buildReferralCode(userId);
  await db
    .update(users)
    .set({ referralCode: code })
    .where(and(eq(users.id, userId), isNull(users.referralCode)));
  return code;
}

const LEADERBOARD_CACHE_TTL_MS = 15_000;
type LeaderboardSnapshot = {
  expiresAt: number;
  rankedPublic: Array<{
    userId: string;
    displayName: string;
    tier: SubscriptionTierId;
    metal: TokenMetalId;
    metalName: string;
    xp: number;
    tokensEarned: number;
    powerEarned: number;
    boostScore: number;
    rankingScore: number;
    league: string;
    leagueId: string;
    fullDayStreak: number;
    hasCrown: boolean;
    isBoosted: boolean;
  }>;
};
const leaderboardCacheByDb = new WeakMap<AppDatabase, Map<string, LeaderboardSnapshot>>();

function invalidateLeaderboardCache(db: AppDatabase) {
  leaderboardCacheByDb.delete(db);
}

export async function awardTokens(
  db: AppDatabase,
  args: {
    userId: string;
    tier: SubscriptionTierId;
    timezone?: string;
    tokens: number;
    xp?: number;
    source: string;
    idempotencyKey?: string;
    description: string;
    metadata?: Record<string, unknown>;
  },
): Promise<{
  awarded: boolean;
  tokens: number;
  metal: TokenMetalId;
  powerDelta: number;
  xpDelta: number;
}> {
  const spec = getTokenSpecForTier(args.tier);
  const safeTokens = Math.max(0, Math.round(args.tokens));
  const powerDelta = safeTokens * spec.multiplier;
  invalidateLeaderboardCache(db);
  const xpDelta =
    args.xp !== undefined ? Math.max(0, Math.round(args.xp)) : safeTokens * 10 * spec.multiplier;
  const nowIso = new Date().toISOString();

  if (safeTokens === 0 && xpDelta === 0) {
    return { awarded: false, tokens: 0, metal: spec.metal, powerDelta: 0, xpDelta: 0 };
  }

  const inserted = await db
    .insert(tokenLedger)
    .values({
      id: randomUUID(),
      userId: args.userId,
      metal: spec.metal,
      delta: safeTokens,
      powerDelta,
      xpDelta,
      source: args.source,
      idempotencyKey: args.idempotencyKey ?? null,
      description: args.description,
      metadataJson: args.metadata ?? null,
      createdAt: nowIso,
    })
    .onConflictDoNothing()
    .returning({ id: tokenLedger.id });

  if (inserted.length === 0) {
    return { awarded: false, tokens: 0, metal: spec.metal, powerDelta: 0, xpDelta: 0 };
  }

  const weekKey = getWeekKey(args.timezone || 'UTC');
  const [owner] = await db
    .select({
      xpTotal: users.xpTotal,
      weeklyXp: users.weeklyXp,
      weeklyXpWeek: users.weeklyXpWeek,
    })
    .from(users)
    .where(eq(users.id, args.userId))
    .limit(1);

  if (owner) {
    const baseWeekly = owner.weeklyXpWeek === weekKey ? owner.weeklyXp : 0;
    await db
      .update(users)
      .set({
        xpTotal: owner.xpTotal + xpDelta,
        weeklyXp: baseWeekly + xpDelta,
        weeklyXpWeek: weekKey,
        updatedAt: nowIso,
      })
      .where(eq(users.id, args.userId));
  }

  return {
    awarded: true,
    tokens: safeTokens,
    metal: spec.metal,
    powerDelta,
    xpDelta,
  };
}

export async function awardHabitCompletionRewards(
  db: AppDatabase,
  user: Pick<AuthUser, 'id' | 'subscriptionTier' | 'timezone'>,
  habit: HabitRow,
  date: string,
): Promise<{
  tokensAwarded: number;
  xpAwarded: number;
  metal: TokenMetalId;
  unlockedMilestones: string[];
}> {
  const tier = normalizeTier(user.subscriptionTier);
  const spec = getTokenSpecForTier(tier);
  const unlockedMilestones: string[] = [];
  let tokensAwarded = 0;
  let xpAwarded = 0;

  // 1) +1 Token per accomplished habit/task (idempotent per habit + date)
  const taskAward = await awardTokens(db, {
    userId: user.id,
    tier,
    timezone: user.timezone,
    tokens: spec.perTaskTokens,
    xp: spec.perTaskXp,
    source: 'task_complete',
    idempotencyKey: `habit:${habit.id}:${date}`,
    description: `Completed "${habit.name}" (${date})`,
    metadata: { habitId: habit.id, date },
  });
  if (taskAward.awarded) {
    tokensAwarded += taskAward.tokens;
    xpAwarded += taskAward.xpDelta;
  }

  // 2) Check full daily objective fulfillment for `date`
  const activeHabits = await db
    .select()
    .from(habits)
    .where(and(eq(habits.userId, user.id), isNull(habits.archivedAt)));

  const dueHabits = activeHabits.filter((row) =>
    isScheduledOn(toSchedule(row), date, {
      startDate: row.startDate,
      endDate: row.endDate,
      anchorDate: row.createdAt.slice(0, 10),
    }),
  );

  if (dueHabits.length > 0) {
    const dayCheckins = await db
      .select({ habitId: checkins.habitId, status: checkins.status })
      .from(checkins)
      .where(and(eq(checkins.userId, user.id), eq(checkins.date, date)));
    const doneSet = new Set(
      dayCheckins
        .filter((c) => c.status === 'completed' || c.status === 'frozen')
        .map((c) => c.habitId),
    );
    const allDueDone = dueHabits.every((h) => doneSet.has(h.id));

    if (allDueDone) {
      const fullDayAward = await awardTokens(db, {
        userId: user.id,
        tier,
        timezone: user.timezone,
        tokens: spec.fullDayBonusTokens,
        xp: spec.fullDayXp,
        source: 'full_day_bonus',
        idempotencyKey: `full_day:${date}`,
        description: `Full daily objectives fulfilled (${date})`,
        metadata: { date, completedCount: dueHabits.length },
      });
      if (fullDayAward.awarded) {
        tokensAwarded += fullDayAward.tokens;
        xpAwarded += fullDayAward.xpDelta;
        unlockedMilestones.push(`Full Day Objective (+${fullDayAward.tokens} ${spec.name})`);

        // Update full-day streak
        const [uRow] = await db
          .select({ fullDayStreak: users.fullDayStreak, lastFullDayDate: users.lastFullDayDate })
          .from(users)
          .where(eq(users.id, user.id))
          .limit(1);

        let nextStreak = uRow?.fullDayStreak ?? 0;
        if (uRow?.lastFullDayDate !== date) {
          const yesterday = addDays(date, -1);
          nextStreak = uRow?.lastFullDayDate === yesterday ? nextStreak + 1 : 1;
          await db
            .update(users)
            .set({
              fullDayStreak: nextStreak,
              lastFullDayDate: date,
              updatedAt: new Date().toISOString(),
            })
            .where(eq(users.id, user.id));
        }

        // Escalating streak milestones: 3d (+5), 7d (+12), 14d (+25), 30d (+60)
        const streakMilestones = [
          { days: 3, tokens: 5, label: '3-Day Full Streak' },
          { days: 7, tokens: 12, label: '7-Day Full Streak' },
          { days: 14, tokens: 25, label: '14-Day Full Streak' },
          { days: 30, tokens: 60, label: '30-Day Full Streak' },
        ];
        for (const m of streakMilestones) {
          if (nextStreak >= m.days && nextStreak % m.days === 0) {
            const mAward = await awardTokens(db, {
              userId: user.id,
              tier,
              timezone: user.timezone,
              tokens: m.tokens,
              xp: m.tokens * 12 * spec.multiplier,
              source: 'streak_milestone',
              idempotencyKey: `streak_${m.days}:${date}`,
              description: `${m.label} milestone reached!`,
              metadata: { days: m.days, date, streak: nextStreak },
            });
            if (mAward.awarded) {
              tokensAwarded += mAward.tokens;
              xpAwarded += mAward.xpDelta;
              unlockedMilestones.push(`${m.label} (+${mAward.tokens} ${spec.name})`);
            }
          }
        }
      }
    }
  }

  // 3) Check Dream Milestone every 10 completed task check-ins
  const completedTotal = await db
    .select({ total: sql<number>`count(*)` })
    .from(checkins)
    .where(and(eq(checkins.userId, user.id), eq(checkins.status, 'completed')));
  const countNum = Number(completedTotal[0]?.total ?? 0);
  if (countNum >= 10 && countNum % 10 === 0) {
    const step = Math.floor(countNum / 10);
    const dreamAward = await awardTokens(db, {
      userId: user.id,
      tier,
      timezone: user.timezone,
      tokens: 20,
      xp: 150 * spec.multiplier,
      source: 'dream_milestone',
      idempotencyKey: `dream_step:${step}`,
      description: `Dream momentum milestone (${countNum} tasks accomplished)`,
      metadata: { completedTotal: countNum, step },
    });
    if (dreamAward.awarded) {
      tokensAwarded += dreamAward.tokens;
      xpAwarded += dreamAward.xpDelta;
      unlockedMilestones.push(`Dream Momentum #${step} (+${dreamAward.tokens} ${spec.name})`);
    }
  }

  return { tokensAwarded, xpAwarded, metal: spec.metal, unlockedMilestones };
}

export async function getActiveRewards(db: AppDatabase, userId: string): Promise<TokenRewardRow[]> {
  const nowIso = new Date().toISOString();
  return db
    .select()
    .from(tokenRewards)
    .where(
      and(
        eq(tokenRewards.userId, userId),
        isNull(tokenRewards.consumedAt),
        gt(tokenRewards.remainingUses, 0),
        or(isNull(tokenRewards.expiresAt), gt(tokenRewards.expiresAt, nowIso)),
      ),
    )
    .orderBy(desc(tokenRewards.createdAt));
}

export async function getEffectiveSubscriptionTier(
  db: AppDatabase,
  user: Pick<AuthUser, 'id' | 'subscriptionTier'>,
): Promise<SubscriptionTierId> {
  const baseTier = normalizeTier(user.subscriptionTier);
  const active = await getActiveRewards(db, user.id);
  let bestIdx = SUBSCRIPTION_TIER_IDS.indexOf(baseTier);
  for (const reward of active) {
    if (reward.kind === 'tier_pass' && reward.tierGrant) {
      const idx = SUBSCRIPTION_TIER_IDS.indexOf(normalizeTier(reward.tierGrant));
      if (idx > bestIdx) bestIdx = idx;
    }
  }
  return SUBSCRIPTION_TIER_IDS[Math.max(0, bestIdx)];
}

export async function getActiveQuotaBonuses(db: AppDatabase, userId: string) {
  const active = await getActiveRewards(db, userId);
  let extraStreakFreezes = 0;
  let extraDeepTurns = 0;
  let extraMarketTests = 0;
  let rankBoostScore = 0;
  let hasCrown = false;
  let bestDiscountReward: TokenRewardRow | null = null;

  for (const reward of active) {
    if (reward.itemId === 'streak_freeze_pack') extraStreakFreezes += reward.bonusAmount;
    if (reward.itemId === 'deep_turns_pack') extraDeepTurns += reward.bonusAmount;
    if (reward.itemId === 'market_test_pass') extraMarketTests += reward.bonusAmount;
    if (reward.kind === 'rank_boost') rankBoostScore += reward.bonusAmount;
    if (reward.kind === 'cosmetic_crown') hasCrown = true;
    if (reward.kind === 'discount_coupon' && reward.discountPercent) {
      if (
        !bestDiscountReward ||
        reward.discountPercent > (bestDiscountReward.discountPercent ?? 0)
      ) {
        bestDiscountReward = reward;
      }
    }
  }

  return {
    extraStreakFreezes,
    extraDeepTurns,
    extraMarketTests,
    rankBoostScore,
    hasCrown,
    bestDiscountReward,
    activeRewards: active,
  };
}

export async function consumeDiscountCoupon(db: AppDatabase, rewardId: string): Promise<void> {
  const nowIso = new Date().toISOString();
  await db
    .update(tokenRewards)
    .set({
      remainingUses: 0,
      consumedAt: nowIso,
    })
    .where(eq(tokenRewards.id, rewardId));
}

export async function getWalletSummary(db: AppDatabase, user: AuthUser) {
  const tier = normalizeTier(user.subscriptionTier);
  const effectiveTier = await getEffectiveSubscriptionTier(db, user);
  const spec = getTokenSpecForTier(tier);
  const referralCode = await ensureReferralCode(db, user.id);

  const ledgerRows = await db
    .select()
    .from(tokenLedger)
    .where(eq(tokenLedger.userId, user.id))
    .orderBy(desc(tokenLedger.createdAt));

  const byMetal: Record<TokenMetalId, number> = {
    wood: 0,
    bronze: 0,
    silver: 0,
    gold: 0,
  };
  let totalTokensEarned = 0;
  let powerEarned = 0;
  let powerSpent = 0;

  for (const row of ledgerRows) {
    if (row.delta > 0) {
      totalTokensEarned += row.delta;
      if (row.metal in byMetal) {
        byMetal[row.metal as TokenMetalId] += row.delta;
      }
    }
    if (row.powerDelta > 0) powerEarned += row.powerDelta;
    if (row.powerDelta < 0) powerSpent += Math.abs(row.powerDelta);
  }

  const powerBalance = Math.max(0, powerEarned - powerSpent);
  const [uRow] = await db
    .select({
      xpTotal: users.xpTotal,
      weeklyXp: users.weeklyXp,
      weeklyXpWeek: users.weeklyXpWeek,
      fullDayStreak: users.fullDayStreak,
      lastFullDayDate: users.lastFullDayDate,
      leaderboardHandle: users.leaderboardHandle,
      showOnLeaderboard: users.showOnLeaderboard,
      referredByUserId: users.referredByUserId,
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  const currentWeek = getWeekKey(user.timezone || 'UTC');
  const weeklyXp = uRow?.weeklyXpWeek === currentWeek ? (uRow?.weeklyXp ?? 0) : 0;
  const xpTotal = uRow?.xpTotal ?? 0;
  const bonuses = await getActiveQuotaBonuses(db, user.id);
  const weeklyRankingScore = weeklyXp + powerEarned + bonuses.rankBoostScore;
  const allTimeRankingScore = xpTotal + powerEarned + bonuses.rankBoostScore;
  const leagueInfo = getLeagueForScore(weeklyRankingScore);

  return {
    tier,
    effectiveTier,
    currentMetal: spec,
    allMetals: Object.values(TIER_TOKEN_SPECS),
    balances: {
      totalTokensEarned,
      powerBalance,
      powerEarned,
      powerSpent,
      byMetal,
    },
    xp: {
      xpTotal,
      weeklyXp,
      level: Math.floor(xpTotal / 100) + 1,
      fullDayStreak: uRow?.fullDayStreak ?? 0,
      lastFullDayDate: uRow?.lastFullDayDate ?? null,
      weeklyRankingScore,
      allTimeRankingScore,
      league: leagueInfo.current,
      nextLeague: leagueInfo.next,
    },
    profile: {
      leaderboardHandle: uRow?.leaderboardHandle ?? null,
      displayName: uRow?.leaderboardHandle || buildDefaultHandle(user.id),
      showOnLeaderboard: uRow?.showOnLeaderboard ?? true,
      referralCode,
      hasClaimedReferral: Boolean(uRow?.referredByUserId),
      hasCrown: bonuses.hasCrown,
      rankBoostScore: bonuses.rankBoostScore,
      activeDiscountPercent: bonuses.bestDiscountReward?.discountPercent ?? null,
    },
    roadmap: TOKEN_ROADMAP_MILESTONES.map((m) => ({ ...m })),
    activeRewards: bonuses.activeRewards.map((r) => ({
      id: r.id,
      itemId: r.itemId,
      kind: r.kind,
      tierGrant: r.tierGrant,
      discountPercent: r.discountPercent,
      bonusAmount: r.bonusAmount,
      remainingUses: r.remainingUses,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
    })),
    recentLedger: ledgerRows.slice(0, 30).map((r: TokenLedgerRow) => ({
      id: r.id,
      metal: r.metal,
      delta: r.delta,
      powerDelta: r.powerDelta,
      xpDelta: r.xpDelta,
      source: r.source,
      description: r.description,
      createdAt: r.createdAt,
    })),
  };
}

export async function redeemStoreItem(db: AppDatabase, user: AuthUser, itemId: string) {
  invalidateLeaderboardCache(db);
  const item = TOKEN_STORE_ITEMS.find((entry) => entry.id === itemId);
  if (!item) {
    throw badRequest(`Unknown Token Store item "${itemId}".`, 'UNKNOWN_STORE_ITEM');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = item.durationHours
    ? new Date(now.getTime() + item.durationHours * 3_600_000).toISOString()
    : null;
  const spec = getTokenSpecForTier(user.subscriptionTier);

  const reward = await db.transaction(async (tx) => {
    // Serialize concurrent redemptions per user row to prevent double-spend races.
    await tx.execute(sql`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`);

    const ledgerRows = await tx
      .select({ powerDelta: tokenLedger.powerDelta })
      .from(tokenLedger)
      .where(eq(tokenLedger.userId, user.id));

    let powerEarned = 0;
    let powerSpent = 0;
    for (const row of ledgerRows) {
      if (row.powerDelta > 0) powerEarned += row.powerDelta;
      if (row.powerDelta < 0) powerSpent += Math.abs(row.powerDelta);
    }
    const powerBalance = Math.max(0, powerEarned - powerSpent);

    if (powerBalance < item.powerCost) {
      throw new AppError(
        400,
        'INSUFFICIENT_TOKEN_POWER',
        `You need ${item.powerCost} Token Power for "${item.name}", and currently have ${powerBalance}. Complete more daily habits or full-day milestones!`,
      );
    }

    await tx.insert(tokenLedger).values({
      id: randomUUID(),
      userId: user.id,
      metal: spec.metal,
      delta: 0,
      powerDelta: -item.powerCost,
      xpDelta: 0,
      source:
        item.kind === 'rank_boost' || item.kind === 'cosmetic_crown' ? 'rank_boost' : 'shop_redeem',
      idempotencyKey: null,
      description: `Redeemed "${item.name}" (-${item.powerCost} Power)`,
      metadataJson: { itemId: item.id, kind: item.kind, powerCost: item.powerCost },
      createdAt: nowIso,
    });

    const [insertedReward] = await tx
      .insert(tokenRewards)
      .values({
        id: randomUUID(),
        userId: user.id,
        itemId: item.id,
        kind: item.kind,
        tierGrant: item.tierGrant ?? null,
        discountPercent: item.discountPercent ?? null,
        bonusAmount: item.bonusAmount ?? 1,
        remainingUses: 1,
        expiresAt,
        consumedAt: null,
        createdAt: nowIso,
      })
      .returning();

    return insertedReward;
  });

  const updatedWallet = await getWalletSummary(db, user);
  return {
    redeemedItem: item,
    reward,
    wallet: updatedWallet,
  };
}

export async function getLeaderboard(
  db: AppDatabase,
  currentUser: AuthUser,
  scope: 'weekly' | 'all_time' = 'weekly',
) {
  const currentWeek = getWeekKey(currentUser.timezone || 'UTC');
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cacheKey = `${scope}:${currentWeek}`;

  let dbCache = leaderboardCacheByDb.get(db);
  if (!dbCache) {
    dbCache = new Map();
    leaderboardCacheByDb.set(db, dbCache);
  }
  const cachedSnapshot = dbCache.get(cacheKey);

  let publicEntries: LeaderboardSnapshot['rankedPublic'];
  if (cachedSnapshot && cachedSnapshot.expiresAt > nowMs) {
    publicEntries = cachedSnapshot.rankedPublic;
  } else {
    const visibleUsers = await db
      .select({
        id: users.id,
        subscriptionTier: users.subscriptionTier,
        leaderboardHandle: users.leaderboardHandle,
        showOnLeaderboard: users.showOnLeaderboard,
        xpTotal: users.xpTotal,
        weeklyXp: users.weeklyXp,
        weeklyXpWeek: users.weeklyXpWeek,
        fullDayStreak: users.fullDayStreak,
      })
      .from(users)
      .where(eq(users.showOnLeaderboard, true));

    const ledgerAgg = await db
      .select({
        userId: tokenLedger.userId,
        tokensEarned: sql<number>`coalesce(sum(case when ${tokenLedger.delta} > 0 then ${tokenLedger.delta} else 0 end), 0)`,
        powerEarned: sql<number>`coalesce(sum(case when ${tokenLedger.powerDelta} > 0 then ${tokenLedger.powerDelta} else 0 end), 0)`,
      })
      .from(tokenLedger)
      .groupBy(tokenLedger.userId);

    const tokenStatsByUser = new Map(
      ledgerAgg.map((row) => [
        row.userId,
        {
          tokensEarned: Number(row.tokensEarned ?? 0),
          powerEarned: Number(row.powerEarned ?? 0),
        },
      ]),
    );

    const activeBoostRows = await db
      .select({
        userId: tokenRewards.userId,
        kind: tokenRewards.kind,
        bonusAmount: tokenRewards.bonusAmount,
      })
      .from(tokenRewards)
      .where(
        and(
          isNull(tokenRewards.consumedAt),
          gt(tokenRewards.remainingUses, 0),
          or(isNull(tokenRewards.expiresAt), gt(tokenRewards.expiresAt, nowIso)),
        ),
      );

    const boostByUser = new Map<string, { boostScore: number; hasCrown: boolean }>();
    for (const row of activeBoostRows) {
      const prev = boostByUser.get(row.userId) ?? { boostScore: 0, hasCrown: false };
      if (row.kind === 'rank_boost') prev.boostScore += row.bonusAmount;
      if (row.kind === 'cosmetic_crown') prev.hasCrown = true;
      boostByUser.set(row.userId, prev);
    }

    publicEntries = visibleUsers
      .map((u) => {
        const tier = normalizeTier(u.subscriptionTier);
        const spec = getTokenSpecForTier(tier);
        const stats = tokenStatsByUser.get(u.id) ?? { tokensEarned: 0, powerEarned: 0 };
        const boosts = boostByUser.get(u.id) ?? { boostScore: 0, hasCrown: false };
        const userWeeklyXp = u.weeklyXpWeek === currentWeek ? u.weeklyXp : 0;
        const xp = scope === 'weekly' ? userWeeklyXp : u.xpTotal;
        const rankingScore = xp + stats.powerEarned + boosts.boostScore;
        const league = getLeagueForScore(rankingScore).current;

        return {
          userId: u.id,
          displayName: u.leaderboardHandle || buildDefaultHandle(u.id),
          tier,
          metal: spec.metal,
          metalName: spec.name,
          xp,
          tokensEarned: stats.tokensEarned,
          powerEarned: stats.powerEarned,
          boostScore: boosts.boostScore,
          rankingScore,
          league: league.name,
          leagueId: league.id,
          fullDayStreak: u.fullDayStreak,
          hasCrown: boosts.hasCrown,
          isBoosted: boosts.boostScore > 0,
        };
      })
      .sort(
        (a, b) =>
          b.rankingScore - a.rankingScore ||
          b.tokensEarned - a.tokensEarned ||
          b.fullDayStreak - a.fullDayStreak,
      );

    dbCache.set(cacheKey, {
      expiresAt: nowMs + LEADERBOARD_CACHE_TTL_MS,
      rankedPublic: publicEntries,
    });
  }

  const top100 = publicEntries.slice(0, 100).map((entry, idx) => ({
    rank: idx + 1,
    displayName: entry.displayName,
    tier: entry.tier,
    metal: entry.metal,
    metalName: entry.metalName,
    xp: entry.xp,
    tokensEarned: entry.tokensEarned,
    rankingScore: entry.rankingScore,
    league: entry.league,
    leagueId: entry.leagueId,
    fullDayStreak: entry.fullDayStreak,
    hasCrown: entry.hasCrown,
    isBoosted: entry.isBoosted,
    isSelf: entry.userId === currentUser.id,
  }));

  const selfPublicIdx = publicEntries.findIndex((e) => e.userId === currentUser.id);
  let selfAny: (typeof publicEntries)[number] | undefined =
    selfPublicIdx >= 0 ? publicEntries[selfPublicIdx] : undefined;

  if (!selfAny) {
    const [selfRow] = await db
      .select({
        id: users.id,
        subscriptionTier: users.subscriptionTier,
        leaderboardHandle: users.leaderboardHandle,
        xpTotal: users.xpTotal,
        weeklyXp: users.weeklyXp,
        weeklyXpWeek: users.weeklyXpWeek,
        fullDayStreak: users.fullDayStreak,
      })
      .from(users)
      .where(eq(users.id, currentUser.id))
      .limit(1);

    if (selfRow) {
      const [selfLedger] = await db
        .select({
          tokensEarned: sql<number>`coalesce(sum(case when ${tokenLedger.delta} > 0 then ${tokenLedger.delta} else 0 end), 0)`,
          powerEarned: sql<number>`coalesce(sum(case when ${tokenLedger.powerDelta} > 0 then ${tokenLedger.powerDelta} else 0 end), 0)`,
        })
        .from(tokenLedger)
        .where(eq(tokenLedger.userId, currentUser.id));

      const tier = normalizeTier(selfRow.subscriptionTier);
      const spec = getTokenSpecForTier(tier);
      const userWeeklyXp = selfRow.weeklyXpWeek === currentWeek ? selfRow.weeklyXp : 0;
      const xp = scope === 'weekly' ? userWeeklyXp : selfRow.xpTotal;
      const tokensEarned = Number(selfLedger?.tokensEarned ?? 0);
      const powerEarned = Number(selfLedger?.powerEarned ?? 0);
      const rankingScore = xp + powerEarned;
      const league = getLeagueForScore(rankingScore).current;

      selfAny = {
        userId: selfRow.id,
        displayName: selfRow.leaderboardHandle || buildDefaultHandle(selfRow.id),
        tier,
        metal: spec.metal,
        metalName: spec.name,
        xp,
        tokensEarned,
        powerEarned,
        boostScore: 0,
        rankingScore,
        league: league.name,
        leagueId: league.id,
        fullDayStreak: selfRow.fullDayStreak,
        hasCrown: false,
        isBoosted: false,
      };
    }
  }

  return {
    scope,
    leagues: WEEKLY_LEAGUES.map((l) => ({ ...l })),
    top100,
    totalRankedUsers: publicEntries.length,
    myEntry: selfAny
      ? {
          rank: selfPublicIdx >= 0 ? selfPublicIdx + 1 : null,
          displayName: selfAny.displayName,
          tier: selfAny.tier,
          metal: selfAny.metal,
          metalName: selfAny.metalName,
          xp: selfAny.xp,
          tokensEarned: selfAny.tokensEarned,
          rankingScore: selfAny.rankingScore,
          league: selfAny.league,
          leagueId: selfAny.leagueId,
          fullDayStreak: selfAny.fullDayStreak,
          hasCrown: selfAny.hasCrown,
          isBoosted: selfAny.isBoosted,
          visiblePublicly: selfPublicIdx >= 0,
        }
      : null,
  };
}
