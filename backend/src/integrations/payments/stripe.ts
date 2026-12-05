import { createHmac, timingSafeEqual } from 'node:crypto';
import type { BillingCycle, PaidSubscriptionTierId } from '../../lib/subscriptions.js';

export function verifyStripeWebhookSignature(
  payload: string,
  sigHeader: string,
  secret: string,
  toleranceSeconds = 300,
): boolean {
  const parts = Object.fromEntries(
    sigHeader.split(',').map((part) => {
      const [k, v] = part.split('=');
      return [k?.trim(), v?.trim()];
    }),
  ) as { t?: string; v1?: string };
  if (!parts.t || !parts.v1) return false;
  const timestamp = Number.parseInt(parts.t, 10);
  if (!Number.isFinite(timestamp)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - timestamp) > toleranceSeconds) return false;
  const expected = createHmac('sha256', secret).update(`${parts.t}.${payload}`).digest('hex');
  try {
    return timingSafeEqual(Buffer.from(parts.v1, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

export async function createStripeCheckoutSession(
  args: {
    secretKey: string;
    priceId?: string;
    tier: PaidSubscriptionTierId;
    billingCycle: BillingCycle;
    amountCents: number;
    customerEmail: string;
    userId: string;
    txRef: string;
    successUrl: string;
    cancelUrl: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<{ sessionId: string; checkoutUrl: string }> {
  const params = new URLSearchParams({
    mode: 'subscription',
    customer_email: args.customerEmail,
    client_reference_id: args.txRef,
    success_url: args.successUrl,
    cancel_url: args.cancelUrl,
    'metadata[userId]': args.userId,
    'metadata[tier]': args.tier,
    'metadata[billingCycle]': args.billingCycle,
    'metadata[txRef]': args.txRef,
    'subscription_data[metadata][userId]': args.userId,
    'subscription_data[metadata][tier]': args.tier,
    'subscription_data[metadata][billingCycle]': args.billingCycle,
  });

  if (args.priceId) {
    params.set('line_items[0][price]', args.priceId);
    params.set('line_items[0][quantity]', '1');
  } else {
    params.set('line_items[0][price_data][currency]', 'usd');
    const tierLabel = args.tier === 'mid' ? 'Mid' : args.tier === 'plus' ? 'Plus' : 'Ultra';
    params.set(
      'line_items[0][price_data][product_data][name]',
      `Dove ${tierLabel} (${args.billingCycle})`,
    );
    params.set('line_items[0][price_data][unit_amount]', String(args.amountCents));
    params.set(
      'line_items[0][price_data][recurring][interval]',
      args.billingCycle === 'annual' ? 'year' : 'month',
    );
    params.set('line_items[0][quantity]', '1');
  }

  const res = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${args.secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    error?: { message?: string };
  };
  if (!res.ok || !data.url || !data.id) {
    throw new Error(data.error?.message || 'Could not create Stripe Checkout session.');
  }
  return { sessionId: data.id, checkoutUrl: data.url };
}

export async function retrieveStripeCheckoutSession(
  secretKey: string,
  sessionId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  id: string;
  paymentStatus: string;
  status: string;
  customerId: string | null;
  subscriptionId: string | null;
  amountTotal: number | null;
  currency: string | null;
  metadata: { userId?: string; tier?: string; billingCycle?: string; txRef?: string };
}> {
  const res = await fetchImpl(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
    {
      headers: { Authorization: `Bearer ${secretKey}` },
    },
  );
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    payment_status?: string;
    status?: string;
    customer?: string;
    subscription?: string;
    amount_total?: number;
    currency?: string;
    metadata?: { userId?: string; tier?: string; billingCycle?: string; txRef?: string };
    error?: { message?: string };
  };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || 'Unable to verify Stripe Checkout session.');
  }
  return {
    id: data.id,
    paymentStatus: data.payment_status ?? 'unpaid',
    status: data.status ?? 'open',
    customerId: data.customer ?? null,
    subscriptionId: data.subscription ?? null,
    amountTotal: typeof data.amount_total === 'number' ? data.amount_total : null,
    currency: data.currency ? data.currency.toUpperCase() : null,
    metadata: data.metadata ?? {},
  };
}

export async function retrieveStripeSubscription(
  secretKey: string,
  subscriptionId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  id: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEndIso: string | null;
}> {
  const res = await fetchImpl(
    `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
    { headers: { Authorization: `Bearer ${secretKey}` } },
  );
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    status?: string;
    cancel_at_period_end?: boolean;
    current_period_end?: number;
    error?: { message?: string };
  };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || 'Unable to retrieve Stripe subscription.');
  }
  return {
    id: data.id,
    status: data.status ?? 'active',
    cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
    currentPeriodEndIso:
      typeof data.current_period_end === 'number'
        ? new Date(data.current_period_end * 1000).toISOString()
        : null,
  };
}

export async function updateStripeSubscriptionCancelAtPeriodEnd(
  secretKey: string,
  subscriptionId: string,
  cancelAtPeriodEnd: boolean,
  fetchImpl: typeof fetch = fetch,
): Promise<{ currentPeriodEndIso: string | null; cancelAtPeriodEnd: boolean }> {
  const params = new URLSearchParams({
    cancel_at_period_end: cancelAtPeriodEnd ? 'true' : 'false',
  });
  const res = await fetchImpl(
    `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    },
  );
  const data = (await res.json().catch(() => ({}))) as {
    cancel_at_period_end?: boolean;
    current_period_end?: number;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(data.error?.message || 'Unable to update Stripe subscription renewal state.');
  }
  return {
    cancelAtPeriodEnd: Boolean(data.cancel_at_period_end ?? cancelAtPeriodEnd),
    currentPeriodEndIso:
      typeof data.current_period_end === 'number'
        ? new Date(data.current_period_end * 1000).toISOString()
        : null,
  };
}

export async function createStripePortalSession(
  secretKey: string,
  customerId: string,
  returnUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const params = new URLSearchParams({
    customer: customerId,
    return_url: returnUrl,
  });
  const res = await fetchImpl('https://api.stripe.com/v1/billing_portal/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as { url?: string };
  return res.ok && data.url ? data.url : null;
}
