import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { paymentTransactions } from '../src/db/schema.js';
import { addDays, todayInTimezone } from '../src/lib/dates.js';
import { createTestApp, createTestHabit, registerTestUser, request, type TestApp } from './helpers.js';
import type { AppDatabase } from '../src/db/client.js';

const today = todayInTimezone('UTC');

describe('Dove Tokens, Tier Metals, Store Unlocks & XP Leaderboard', () => {
  let app: TestApp;
  let db: AppDatabase;

  beforeEach(async () => {
    ({ app, db } = await createTestApp());
  });

  it('assigns Wood (free), Bronze (mid), Silver (plus), and Gold (ultra) metals with 1x/2x/3x/5x power', async () => {
    const freeUser = await registerTestUser(app, { email: 'wood@example.com' });
    const midUser = await registerTestUser(app, { email: 'bronze@example.com' });
    const plusUser = await registerTestUser(app, { email: 'silver@example.com' });
    const ultraUser = await registerTestUser(app, { email: 'gold@example.com' });

    await request(app, '/api/v1/subscriptions/select', { method: 'POST', token: midUser.token, body: { tier: 'mid' } });
    await request(app, '/api/v1/subscriptions/select', { method: 'POST', token: plusUser.token, body: { tier: 'plus' } });
    await request(app, '/api/v1/subscriptions/select', { method: 'POST', token: ultraUser.token, body: { tier: 'ultra' } });

    const wFree = await request(app, '/api/v1/tokens/wallet', { token: freeUser.token });
    const wMid = await request(app, '/api/v1/tokens/wallet', { token: midUser.token });
    const wPlus = await request(app, '/api/v1/tokens/wallet', { token: plusUser.token });
    const wUltra = await request(app, '/api/v1/tokens/wallet', { token: ultraUser.token });

    expect(wFree.body.currentMetal).toMatchObject({ metal: 'wood', multiplier: 1 });
    expect(wMid.body.currentMetal).toMatchObject({ metal: 'bronze', multiplier: 2 });
    expect(wPlus.body.currentMetal).toMatchObject({ metal: 'silver', multiplier: 3 });
    expect(wUltra.body.currentMetal).toMatchObject({ metal: 'gold', multiplier: 5 });

    // Both Free and Ultra earn same 3 tokens for 1 task + 2 full-day bonus, but Power is 3 vs 15
    const hFree = await createTestHabit(app, freeUser.token, { name: 'Read 10 pages' });
    const hUltra = await createTestHabit(app, ultraUser.token, { name: 'Read 10 pages' });

    const cFree = await request(app, `/api/v1/habits/${hFree.id}/checkins/${today}`, {
      method: 'PUT',
      token: freeUser.token,
      body: {},
    });
    const cUltra = await request(app, `/api/v1/habits/${hUltra.id}/checkins/${today}`, {
      method: 'PUT',
      token: ultraUser.token,
      body: {},
    });

    expect(cFree.body.tokenReward.tokensAwarded).toBe(3); // 1 task + 2 full day
    expect(cFree.body.tokenReward.metal).toBe('wood');
    expect(cUltra.body.tokenReward.tokensAwarded).toBe(3); // 1 task + 2 full day
    expect(cUltra.body.tokenReward.metal).toBe('gold');

    const afterFree = await request(app, '/api/v1/tokens/wallet', { token: freeUser.token });
    const afterUltra = await request(app, '/api/v1/tokens/wallet', { token: ultraUser.token });
    expect(afterFree.body.balances.totalTokensEarned).toBe(3);
    expect(afterFree.body.balances.powerBalance).toBe(3);
    expect(afterUltra.body.balances.totalTokensEarned).toBe(3);
    expect(afterUltra.body.balances.powerBalance).toBe(15);
  });

  it('prevents anti-farm double minting on repeat check-in and awards escalating streak milestones', async () => {
    const { token } = await registerTestUser(app, { email: 'streak@example.com' });
    const h = await createTestHabit(app, token, { name: 'Morning Run' });

    // Day -2, Day -1, Day 0 -> triggers 3-day full streak milestone (+5 tokens)
    const d2 = addDays(today, -2);
    const d1 = addDays(today, -1);

    await request(app, `/api/v1/habits/${h.id}/checkins/${d2}`, { method: 'PUT', token, body: {} });
    await request(app, `/api/v1/habits/${h.id}/checkins/${d1}`, { method: 'PUT', token, body: {} });
    const day0 = await request(app, `/api/v1/habits/${h.id}/checkins/${today}`, {
      method: 'PUT',
      token,
      body: {},
    });

    // Day 0 earns 1 (task) + 2 (full day) + 5 (3-day streak) = 8 tokens
    expect(day0.body.tokenReward.tokensAwarded).toBe(8);

    // Repeating check-in on today grants 0 additional tokens (anti-farming)
    const repeat = await request(app, `/api/v1/habits/${h.id}/checkins/${today}`, {
      method: 'PUT',
      token,
      body: { note: 'Trying to farm' },
    });
    expect(repeat.body.tokenReward.tokensAwarded).toBe(0);

    const wallet = await request(app, '/api/v1/tokens/wallet', { token });
    expect(wallet.body.balances.totalTokensEarned).toBe(3 + 3 + 8); // 14 tokens
    expect(wallet.body.xp.fullDayStreak).toBe(3);
  });

  it('redeems a 24h Mid Trial Pass to unlock unlimited habits and applies a 10% discount coupon at checkout', async () => {
    // Use Ultra referrer + referral + completions so Free user accumulates enough power quickly
    const referrer = await registerTestUser(app, { email: 'ref@example.com' });
    const user = await registerTestUser(app, { email: 'buyer@example.com' });

    const refWallet = await request(app, '/api/v1/tokens/wallet', { token: referrer.token });
    await request(app, '/api/v1/tokens/referral/claim', {
      method: 'POST',
      token: user.token,
      body: { code: refWallet.body.profile.referralCode },
    });

    // Build habits up to Free limit (5) and complete across days to earn >= 47 power
    const habits: Array<{ id: string }> = [];
    for (let i = 0; i < 5; i++) {
      habits.push(await createTestHabit(app, user.token, { name: `Habit ${i}` }));
    }
    for (let dayOffset = -6; dayOffset <= 0; dayOffset++) {
      const date = addDays(today, dayOffset);
      for (const h of habits) {
        await request(app, `/api/v1/habits/${h.id}/checkins/${date}`, {
          method: 'PUT',
          token: user.token,
          body: {},
        });
      }
    }

    // 6th habit currently blocked on Free tier
    const blocked = await request(app, '/api/v1/habits', {
      method: 'POST',
      token: user.token,
      body: { name: 'Sixth habit', schedule: { type: 'daily' } },
    });
    expect(blocked.status).toBe(403);

    // Redeem 24h Mid Trial Pass (cost: 12 power)
    const redeemPass = await request(app, '/api/v1/tokens/redeem', {
      method: 'POST',
      token: user.token,
      body: { itemId: 'try_mid_24h' },
    });
    expect(redeemPass.status).toBe(200);
    expect(redeemPass.body.wallet.effectiveTier).toBe('mid');

    // Now 6th habit succeeds!
    const unlocked = await request(app, '/api/v1/habits', {
      method: 'POST',
      token: user.token,
      body: { name: 'Sixth habit', schedule: { type: 'daily' } },
    });
    expect(unlocked.status).toBe(201);

    // Redeem 10% Discount Coupon (cost: 35 power) and run sandbox checkout on Plus ($15 -> $13.50 = 1350 cents)
    const redeemCoupon = await request(app, '/api/v1/tokens/redeem', {
      method: 'POST',
      token: user.token,
      body: { itemId: 'discount_10' },
    });
    expect(redeemCoupon.status).toBe(200);
    expect(redeemCoupon.body.wallet.profile.activeDiscountPercent).toBe(10);

    const checkout = await request(app, '/api/v1/subscriptions/checkout', {
      method: 'POST',
      token: user.token,
      body: { tier: 'plus', billingCycle: 'monthly', provider: 'stripe' },
    });
    expect(checkout.status).toBe(200);

    const [tx] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.txRef, checkout.body.txRef))
      .limit(1);
    expect(tx.amountCents).toBe(2699); // 10% off the standard $29.99 in the non-production sandbox; no launch offer is active.

    // Coupon is now consumed
    const walletAfter = await request(app, '/api/v1/tokens/wallet', { token: user.token });
    expect(walletAfter.body.profile.activeDiscountPercent).toBeNull();
  });

  it('supports leaderboard ranking boosts, crowns, handle updates, and referral anti-abuse', async () => {
    const a = await registerTestUser(app, { email: 'alpha@example.com' });
    const b = await registerTestUser(app, { email: 'beta@example.com' });

    // Upgrade A to Ultra so referral awards Gold tokens (5x power)
    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token: a.token,
      body: { tier: 'ultra' },
    });

    const walletA = await request(app, '/api/v1/tokens/wallet', { token: a.token });
    const claim = await request(app, '/api/v1/tokens/referral/claim', {
      method: 'POST',
      token: b.token,
      body: { code: walletA.body.profile.referralCode },
    });
    expect(claim.status).toBe(200);
    expect(claim.body.tokensAwarded).toBe(10);

    // Double claim fails
    const secondClaim = await request(app, '/api/v1/tokens/referral/claim', {
      method: 'POST',
      token: b.token,
      body: { code: walletA.body.profile.referralCode },
    });
    expect(secondClaim.status).toBe(409);

    // A got 10 Gold tokens = 50 power! Buy Rank Boost (+250 score, cost 15) & Golden Crown (cost 25)
    await request(app, '/api/v1/tokens/redeem', {
      method: 'POST',
      token: a.token,
      body: { itemId: 'rank_boost_250' },
    });
    await request(app, '/api/v1/tokens/redeem', {
      method: 'POST',
      token: a.token,
      body: { itemId: 'crown_spotlight' },
    });

    await request(app, '/api/v1/tokens/profile', {
      method: 'PATCH',
      token: a.token,
      body: { leaderboardHandle: 'SovereignDove', showOnLeaderboard: true },
    });

    const board = await request(app, '/api/v1/tokens/leaderboard?scope=weekly', { token: a.token });
    expect(board.status).toBe(200);
    expect(board.body.top100[0]).toMatchObject({
      rank: 1,
      displayName: 'SovereignDove',
      metal: 'gold',
      hasCrown: true,
      isBoosted: true,
    });
    expect(board.body.myEntry.rank).toBe(1);
  });

  it('prevents concurrent double-spend race conditions on POST /api/v1/tokens/redeem', async () => {
    const referrer = await registerTestUser(app, { email: 'race-ref@example.com' });
    const buyer = await registerTestUser(app, { email: 'race-buyer@example.com' });

    // Upgrade referrer to Ultra (5x) so referral claim awards 50 power to referrer? No, buyer gets Wood (1x).
    // Give buyer exactly 15 power via Ultra tier + 1 habit completion (3 tokens * 5 = 15 power).
    await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token: buyer.token,
      body: { tier: 'ultra' },
    });
    const h = await createTestHabit(app, buyer.token, { name: 'Race Test Habit' });
    await request(app, `/api/v1/habits/${h.id}/checkins/${today}`, {
      method: 'PUT',
      token: buyer.token,
      body: {},
    });

    const beforeWallet = await request(app, '/api/v1/tokens/wallet', { token: buyer.token });
    expect(beforeWallet.body.balances.powerBalance).toBe(15);

    // Fire 5 parallel redemptions for rank_boost_250 (cost 15 Power): only 1 may succeed!
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app, '/api/v1/tokens/redeem', {
          method: 'POST',
          token: buyer.token,
          body: { itemId: 'rank_boost_250' },
        }),
      ),
    );

    const successes = responses.filter((r) => r.status === 200);
    const failures = responses.filter((r) => r.status === 400);
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(4);

    const afterWallet = await request(app, '/api/v1/tokens/wallet', { token: buyer.token });
    expect(afterWallet.body.balances.powerBalance).toBe(0);
    void referrer;
  });
});
