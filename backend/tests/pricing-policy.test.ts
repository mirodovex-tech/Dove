import { describe, expect, it, vi } from 'vitest';
import { APPROVED_PRICES, PRICING_POLICY } from '../src/lib/pricing-policy.js';
import { getTierAmountCents, SUBSCRIPTION_PLANS } from '../src/lib/subscriptions.js';
import { plansListResponseSchema } from '../src/schemas/subscriptions.js';
import { createStagingBoundary } from '../src/staging-policy.js';
import { createTestApp, registerTestUser, request } from './helpers.js';

describe('approved pricing catalogue and rollout boundaries', () => {
  it.each([['mid', 1999, 19990, 1399, 13990], ['plus', 2999, 29990, 1999, 19990], ['ultra', 5999, 59990, 4399, 43990]] as const)('keeps %s exact in cents with ten-payment annual totals', (tier, monthly, annual, launchMonthly, launchAnnual) => {
    expect(APPROVED_PRICES[tier]).toEqual({ monthlyCents: monthly, annualCents: annual, launchMonthlyCents: launchMonthly, launchAnnualCents: launchAnnual });
    expect(getTierAmountCents(tier, 'monthly')).toBe(monthly);
    expect(getTierAmountCents(tier, 'annual')).toBe(annual);
    expect(annual).toBe(monthly * 10); expect(launchAnnual).toBe(launchMonthly * 10);
    expect(SUBSCRIPTION_PLANS[tier].priceMonthly).toBe(monthly / 100);
  });
  it('publishes decimal prices and approved terms without starting a launch', async () => {
    const { app } = await createTestApp();
    const response = await request(app, '/api/v1/subscriptions/plans');
    expect(response.status).toBe(200);
    const parsed = plansListResponseSchema.parse(response.body);
    expect(parsed.plans[1].name).toBe('Essential');
    expect(parsed.plans[2].launchPriceAnnual).toBe(199.90);
    expect(parsed.pricingPolicy).toEqual(PRICING_POLICY);
    expect(parsed.pricingPolicy.checkoutEnabled).toBe(false);
    expect(parsed.pricingPolicy.launch.startsAt).toBeNull();
  });
  it('blocks new production purchases before contacting any provider', async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const { app } = await createTestApp({ subscriptionOptions: { isProduction: true, fetchImpl } });
    const user = await registerTestUser(app);
    const response = await request(app, '/api/v1/subscriptions/checkout', { token: user.token, method: 'POST', body: { tier: 'plus', billingCycle: 'monthly', provider: 'stripe' } });
    expect(response.status).toBe(503); expect(response.body.error.code).toBe('PRICING_ROLLOUT_PENDING');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('allows only the exact GET catalogue through the staging billing boundary', async () => {
    const app = createStagingBoundary('synthetic-gate-'.repeat(4));
    app.get('/api/v1/subscriptions/plans', c => c.json({ catalogue: true }));
    const login = await app.request('/__staging', { method: 'POST', body: new URLSearchParams({ password: 'synthetic-gate-'.repeat(4) }) });
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    expect((await app.request('/api/v1/subscriptions/plans')).status).toBe(401);
    expect((await app.request('/api/v1/subscriptions/plans', { headers: { cookie } })).status).toBe(200);
    for (const path of ['/api/v1/subscriptions', '/api/v1/subscriptions/checkout', '/api/v1/subscriptions/plans/extra']) expect((await app.request(path, { headers: { cookie } })).status).toBe(503);
    expect((await app.request('/api/v1/subscriptions/plans', { method: 'POST', headers: { cookie } })).status).toBe(503);
  });
});
