import { describe, it, expect } from 'vitest';
import {
  whatsAppPlan,
  canConnectBusinessNumber,
  canUseWhatsAppAi,
} from '../src/integrations/whatsapp/entitlements.js';
import { SUBSCRIPTION_PLANS } from '../src/lib/subscriptions.js';
describe('approved WhatsApp allocation, no live connection', () => {
  it.each([
    ['free', 0, 0],
    ['mid', 1, 25],
    ['plus', 1, 75],
    ['ultra', 3, 250],
  ] as const)('%s has explicit limits within existing shared AI quota', (tier, numbers, daily) => {
    const plan = whatsAppPlan(tier);
    expect(plan.maxBusinessNumbers).toBe(numbers);
    expect(plan.dailyAiOperations).toBe(daily);
    expect(plan.dailyAiOperations).toBeLessThanOrEqual(
      SUBSCRIPTION_PLANS[tier].limits.aiDailyLimit,
    );
    expect(plan.sharedDoveAiBudget).toBe(true);
    expect(plan.metaFeesIncluded).toBe(false);
    expect(plan.personalAutomaticSend).toBe(false);
    expect(plan.personalInboxRead).toBe(false);
    expect(plan.personalDraftHandoff).toBe(false);
    expect(Object.isFrozen(plan)).toBe(true);
  });
  it('unknown or absent tier cannot obtain paid access', () => {
    for (const tier of [undefined, null, 'admin', '__proto__', 'ULTRA', '']) {
      expect(whatsAppPlan(tier).tier).toBe('free');
      expect(canConnectBusinessNumber(tier, 0, true)).toEqual({
        allowed: false,
        reason: 'upgrade_required',
      });
    }
  });
  it('provider setup is required even after payment', () => {
    expect(canConnectBusinessNumber('ultra', 0, false)).toEqual({
      allowed: false,
      reason: 'provider_not_ready',
    });
    expect(canUseWhatsAppAi('ultra', 0, true, false)).toEqual({
      allowed: false,
      reason: 'provider_not_ready',
    });
  });
  it('paid numbers cannot exceed the approved caps', () => {
    expect(canConnectBusinessNumber('mid', 0, true).allowed).toBe(true);
    expect(canConnectBusinessNumber('mid', 1, true)).toEqual({
      allowed: false,
      reason: 'number_limit',
    });
    expect(canConnectBusinessNumber('ultra', 2, true).allowed).toBe(true);
    expect(canConnectBusinessNumber('ultra', 3, true).allowed).toBe(false);
  });
  it('daily budget intersects the existing shared AI budget', () => {
    expect(canUseWhatsAppAi('mid', 24, true, true).allowed).toBe(true);
    expect(canUseWhatsAppAi('mid', 25, true, true)).toEqual({
      allowed: false,
      reason: 'daily_limit',
    });
    expect(canUseWhatsAppAi('plus', 0, false, true)).toEqual({
      allowed: false,
      reason: 'shared_ai_limit',
    });
  });
  it.each([-1, NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1])(
    'malformed server usage %s fails closed',
    (n) => {
      expect(canConnectBusinessNumber('ultra', n, true)).toEqual({
        allowed: false,
        reason: 'invalid_usage',
      });
      expect(canUseWhatsAppAi('ultra', n, true, true)).toEqual({
        allowed: false,
        reason: 'invalid_usage',
      });
    },
  );
});
