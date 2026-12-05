import { timingSafeEqual } from 'node:crypto';
import type { BillingCycle, PaidSubscriptionTierId } from '../../lib/subscriptions.js';

export function verifyFlutterwaveWebhookHash(
  headerHash: string | undefined,
  configuredHash: string | undefined,
): boolean {
  if (!headerHash || !configuredHash) return false;
  const a = Buffer.from(headerHash.trim(), 'utf8');
  const b = Buffer.from(configuredHash.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function createFlutterwavePaymentLink(
  args: {
    secretKey: string;
    planId?: string;
    tier: PaidSubscriptionTierId;
    billingCycle: BillingCycle;
    amountDollars: number;
    customerEmail: string;
    customerName: string;
    userId: string;
    txRef: string;
    redirectUrl: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<{ checkoutUrl: string }> {
    const tierLabel = args.tier === 'mid' ? 'Mid' : args.tier === 'plus' ? 'Plus' : 'Ultra';
    const payload: Record<string, unknown> = {
    tx_ref: args.txRef,
    amount: args.amountDollars,
    currency: 'USD',
    redirect_url: args.redirectUrl,
    payment_options: 'card,mobilemoneyzambia,mobilemoneyghana,mobilemoneyuganda,mpesa,ussd',
    customer: {
      email: args.customerEmail,
      name: args.customerName,
    },
    meta: {
      userId: args.userId,
      tier: args.tier,
      billingCycle: args.billingCycle,
      txRef: args.txRef,
    },
    customizations: {
      title: `Dove ${tierLabel}`,
      description: `${args.billingCycle === 'annual' ? 'Annual' : 'Monthly'} recurring subscription`,
    },
  };
  if (args.planId) {
    payload.payment_plan = args.planId;
  }

  const res = await fetchImpl('https://api.flutterwave.com/v3/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${args.secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: { link?: string };
  };
  if (!res.ok || data.status !== 'success' || !data.data?.link) {
    throw new Error(data.message || 'Could not create Flutterwave payment link.');
  }
  return { checkoutUrl: data.data.link };
}

export async function verifyFlutterwaveTransaction(
  secretKey: string,
  transactionId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  verified: boolean;
  status: string;
  amount: number;
  currency: string;
  txRef: string;
  flwRef: string | null;
  customerId: string | null;
  meta: { userId?: string; tier?: string; billingCycle?: string; txRef?: string };
}> {
  const res = await fetchImpl(
    `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`,
    {
      headers: { Authorization: `Bearer ${secretKey}` },
    },
  );
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: {
      id?: number | string;
      tx_ref?: string;
      flw_ref?: string;
      amount?: number;
      currency?: string;
      status?: string;
      customer?: { id?: number | string };
      meta?: { userId?: string; tier?: string; billingCycle?: string; txRef?: string };
    };
  };
  if (!res.ok || body.status !== 'success' || !body.data) {
    throw new Error(body.message || 'Unable to verify Flutterwave transaction.');
  }

  const d = body.data;
  const txStatus = (d.status ?? '').toLowerCase();
  return {
    verified: txStatus === 'successful',
    status: txStatus,
    amount: Number(d.amount ?? 0),
    currency: (d.currency ?? 'USD').toUpperCase(),
    txRef: d.tx_ref ?? '',
    flwRef: d.flw_ref ?? null,
    customerId: d.customer?.id != null ? String(d.customer.id) : null,
    meta: d.meta ?? {},
  };
}

export async function cancelFlutterwaveSubscription(
  secretKey: string,
  subscriptionId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  await fetchImpl(
    `https://api.flutterwave.com/v3/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${secretKey}` },
    },
  ).catch(() => {});
}
