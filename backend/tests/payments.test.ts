import { createHmac } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { config } from '../src/config.js';
import { users } from '../src/db/schema.js';
import { createTestApp, registerTestUser, request } from './helpers.js';

// Exercise legacy provider lifecycle in isolation with a mocked future rollout decision.
// This is NOT acceptance of the founding recurring offer. Production stays closed.
vi.mock('../src/lib/pricing-policy.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/lib/pricing-policy.js')>();
  return { ...actual, PRICING_POLICY: { ...actual.PRICING_POLICY, checkoutEnabled: true } };
});

const origStripe = { ...config.stripe };
const origFlw = { ...config.flutterwave };

afterEach(() => {
  config.stripe = { ...origStripe };
  config.flutterwave = { ...origFlw };
});

function signStripe(payload: string, secret: string): string {
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  return `t=${t},v1=${sig}`;
}

describe('Dual-Gateway Real Payment System (Stripe + Flutterwave)', () => {
  it('reports gateway configuration and blocks unpaid self-upgrades in strict production mode', async () => {
    config.stripe.secretKey = undefined;
    config.flutterwave.secretKey = undefined;

    const { app } = await createTestApp({
      subscriptionOptions: { isProduction: true },
    });

    const gw = await request(app, '/api/v1/subscriptions/gateways');
    expect(gw.status).toBe(200);
    expect(gw.body).toEqual({
      stripe: false,
      flutterwave: false,
      sandboxAllowed: false,
      strictProduction: true,
    });

    const session = await registerTestUser(app, { email: 'strict-prod@example.com' });

    const selfUpgrade = await request(app, '/api/v1/subscriptions/select', {
      method: 'POST',
      token: session.token,
      body: { tier: 'plus' },
    });
    expect(selfUpgrade.status).toBe(402);
    expect(selfUpgrade.body.error.code).toBe('PAYMENT_REQUIRED');

    const unconfiguredCheckout = await request(app, '/api/v1/subscriptions/checkout', {
      method: 'POST',
      token: session.token,
      body: { tier: 'plus', billingCycle: 'monthly', provider: 'stripe' },
    });
    expect(unconfiguredCheckout.status).toBe(402);
    expect(unconfiguredCheckout.body.error.code).toBe('PAYMENT_GATEWAY_UNCONFIGURED');
  });

  it('completes a Stripe Checkout -> verify -> invoices -> cancel-at-period-end -> resume -> expiry lifecycle', async () => {
    config.stripe.secretKey = 'sk_test_mock_123';
    config.stripe.webhookSecret = 'whsec_test_123';

    let capturedUserId = '';
    let capturedTxRef = '';

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://api.stripe.com/v1/checkout/sessions' && init?.method === 'POST') {
        const params = new URLSearchParams(String(init.body));
        capturedUserId = params.get('metadata[userId]') ?? '';
        capturedTxRef = params.get('metadata[txRef]') ?? '';
        return new Response(
          JSON.stringify({
            id: 'cs_test_001',
            url: 'https://checkout.stripe.com/c/pay/cs_test_001',
          }),
          { status: 200 },
        );
      }
      if (url === 'https://api.stripe.com/v1/checkout/sessions/cs_test_001') {
        return new Response(
          JSON.stringify({
            id: 'cs_test_001',
            payment_status: 'paid',
            status: 'complete',
            customer: 'cus_test_001',
            subscription: 'sub_test_001',
            amount_total: 29990,
            currency: 'usd',
            metadata: {
              userId: capturedUserId,
              tier: 'plus',
              billingCycle: 'annual',
              txRef: capturedTxRef,
            },
          }),
          { status: 200 },
        );
      }
      if (url === 'https://api.stripe.com/v1/subscriptions/sub_test_001') {
        if (init?.method === 'POST') {
          const params = new URLSearchParams(String(init.body));
          return new Response(
            JSON.stringify({
              id: 'sub_test_001',
              cancel_at_period_end: params.get('cancel_at_period_end') === 'true',
              current_period_end: Math.floor(Date.now() / 1000) + 86_400 * 365,
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            id: 'sub_test_001',
            status: 'active',
            cancel_at_period_end: false,
            current_period_end: Math.floor(Date.now() / 1000) + 86_400 * 365,
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ error: { message: 'Unexpected call' } }), { status: 404 });
    };

    const { app, db } = await createTestApp({
      subscriptionOptions: { fetchImpl: mockFetch, isProduction: true },
    });
    const session = await registerTestUser(app, { email: 'stripe-flow@example.com' });

    const checkout = await request(app, '/api/v1/subscriptions/checkout', {
      method: 'POST',
      token: session.token,
      body: { tier: 'plus', billingCycle: 'annual', provider: 'stripe' },
    });
    expect(checkout.status).toBe(200);
    expect(checkout.body.mode).toBe('stripe');
    expect(checkout.body.checkoutUrl).toBe('https://checkout.stripe.com/c/pay/cs_test_001');

    const verify = await request(app, '/api/v1/subscriptions/verify', {
      method: 'POST',
      token: session.token,
      body: { provider: 'stripe', sessionId: 'cs_test_001' },
    });
    expect(verify.status).toBe(200);
    expect(verify.body.currentTier).toBe('plus');
    expect(verify.body.user.paymentProvider).toBe('stripe');
    expect(verify.body.user.billingCycle).toBe('annual');
    expect(verify.body.alreadyProcessed).toBe(false);

    // Idempotent second verify does not create duplicate charges
    const verify2 = await request(app, '/api/v1/subscriptions/verify', {
      method: 'POST',
      token: session.token,
      body: { provider: 'stripe', sessionId: 'cs_test_001' },
    });
    expect(verify2.status).toBe(200);
    expect(verify2.body.alreadyProcessed).toBe(true);

    const invoices = await request(app, '/api/v1/subscriptions/invoices', {
      token: session.token,
    });
    expect(invoices.status).toBe(200);
    expect(invoices.body.invoices).toHaveLength(1);
    expect(invoices.body.invoices[0].amountCents).toBe(29990);
    expect(invoices.body.invoices[0].status).toBe('paid');

    // Cancel at period end keeps Plus access active
    const cancel = await request(app, '/api/v1/subscriptions/cancel', {
      method: 'POST',
      token: session.token,
    });
    expect(cancel.status).toBe(200);
    expect(cancel.body.currentTier).toBe('plus');
    expect(cancel.body.user.subscriptionCancelAtPeriodEnd).toBe(true);

    // Resume restores auto-renewal
    const resume = await request(app, '/api/v1/subscriptions/resume', {
      method: 'POST',
      token: session.token,
    });
    expect(resume.status).toBe(200);
    expect(resume.body.user.subscriptionCancelAtPeriodEnd).toBe(false);

    // Simulate cancel-at-period-end whose period end has already passed -> auto-downgrade on /auth/me
    await db
      .update(users)
      .set({
        subscriptionCancelAtPeriodEnd: true,
        subscriptionCurrentPeriodEnd: '2020-01-01T00:00:00.000Z',
      })
      .where(eq(users.id, session.user.id));

    const meAfterExpiry = await request(app, '/api/v1/auth/me', { token: session.token });
    expect(meAfterExpiry.status).toBe(200);
    expect(meAfterExpiry.body.user.subscriptionTier).toBe('free');
    expect(meAfterExpiry.body.user.subscriptionCancelAtPeriodEnd).toBe(false);

    // Webhook idempotency check
    const whPayload = JSON.stringify({
      id: 'evt_test_dedupe_1',
      type: 'invoice.payment_failed',
      data: { object: { subscription: 'sub_test_001' } },
    });
    const wh1 = await app.request('/api/v1/subscriptions/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': signStripe(whPayload, 'whsec_test_123'),
      },
      body: whPayload,
    });
    expect(wh1.status).toBe(200);

    const wh2 = await app.request('/api/v1/subscriptions/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': signStripe(whPayload, 'whsec_test_123'),
      },
      body: whPayload,
    });
    expect(wh2.status).toBe(200);
    expect(await wh2.json()).toEqual({ received: true, deduplicated: true });
  });

  it('completes a Flutterwave Checkout & webhook verification (Cards + Mobile Money)', async () => {
    config.flutterwave.secretKey = 'FLWSECK_TEST_mock';
    config.flutterwave.webhookHash = 'flw_secret_hash_999';

    let capturedUserId = '';
    let capturedTxRef = '';

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://api.flutterwave.com/v3/payments' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as {
          tx_ref: string;
          meta: { userId: string };
          payment_options: string;
        };
        expect(body.payment_options).toContain('mobilemoneyzambia');
        capturedUserId = body.meta.userId;
        capturedTxRef = body.tx_ref;
        return new Response(
          JSON.stringify({
            status: 'success',
            data: { link: 'https://checkout.flutterwave.com/v3/hosted/pay/mock123' },
          }),
          { status: 200 },
        );
      }
      if (url === 'https://api.flutterwave.com/v3/transactions/987654/verify') {
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              id: 987654,
              tx_ref: capturedTxRef,
              flw_ref: 'FLW-MOCK-REF',
              amount: 59.99,
              currency: 'USD',
              status: 'successful',
              customer: { id: 4411 },
              meta: {
                userId: capturedUserId,
                tier: 'ultra',
                billingCycle: 'monthly',
                txRef: capturedTxRef,
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ status: 'error' }), { status: 404 });
    };

    const { app } = await createTestApp({
      subscriptionOptions: { fetchImpl: mockFetch, isProduction: true },
    });
    const session = await registerTestUser(app, { email: 'flw-flow@example.com' });

    const checkout = await request(app, '/api/v1/subscriptions/checkout', {
      method: 'POST',
      token: session.token,
      body: { tier: 'ultra', billingCycle: 'monthly', provider: 'flutterwave' },
    });
    expect(checkout.status).toBe(200);
    expect(checkout.body.mode).toBe('flutterwave');
    expect(checkout.body.checkoutUrl).toBe(
      'https://checkout.flutterwave.com/v3/hosted/pay/mock123',
    );

    // Verify via webhook with valid verif-hash
    const wh = await app.request('/api/v1/subscriptions/webhook/flutterwave', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'verif-hash': 'flw_secret_hash_999',
      },
      body: JSON.stringify({
        event: 'charge.completed',
        data: { id: 987654, tx_ref: capturedTxRef, status: 'successful' },
      }),
    });
    expect(wh.status).toBe(200);

    const sub = await request(app, '/api/v1/subscriptions', { token: session.token });
    expect(sub.status).toBe(200);
    expect(sub.body.currentTier).toBe('ultra');

    // Verify invalid webhook hash is rejected
    const badWh = await app.request('/api/v1/subscriptions/webhook/flutterwave', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'verif-hash': 'wrong_hash',
      },
      body: JSON.stringify({ event: 'charge.completed', data: { id: 987654 } }),
    });
    expect(badWh.status).toBe(400);
  });
});
