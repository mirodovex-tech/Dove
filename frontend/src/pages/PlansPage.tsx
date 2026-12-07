import { Fragment, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  Check,
  CreditCard,
  Crown,
  ExternalLink,
  Feather,
  Layers,
  Minus,
  Receipt,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { Alert, Badge, Button, ErrorAlert, PageHeader, Skeleton, TierBadge, cx } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api } from '../lib/api';
import { useAsync, useDelayedLoading } from '../lib/hooks';
import { getTierEntitlements } from '../lib/subscriptions';
import type { BillingCycle, PaymentGatewayProvider, SubscriptionTierId } from '../lib/types';

const TIER_ICONS = {
  free: Feather,
  mid: Layers,
  plus: Crown,
  ultra: BarChart3,
} as const;

type MatrixCell = string | true | false;

const MATRIX_GROUPS: Array<{
  category: string;
  rows: Array<{
    feature: string;
    free: MatrixCell;
    mid: MatrixCell;
    plus: MatrixCell;
    ultra: MatrixCell;
  }>;
}> = [
  {
    category: 'Habits & Tracking',
    rows: [
      { feature: 'Active habits', free: 'Up to 5', mid: 'Unlimited', plus: 'Unlimited', ultra: 'Unlimited' },
      { feature: 'Habit stacking & sprint bounds', free: false, mid: true, plus: true, ultra: true },
      { feature: 'Streak Freezes', free: '2 / month', mid: 'Unlimited', plus: 'Unlimited', ultra: 'Unlimited' },
      { feature: 'Vacation / away mode', free: false, mid: true, plus: true, ultra: true },
      { feature: 'Focus timer & XP progress', free: true, mid: true, plus: true, ultra: true },
    ],
  },
  {
    category: 'Dove AI & Intelligence',
    rows: [
      { feature: 'Daily Dove chats', free: '10 / day', mid: '50 / day', plus: '100 / day', ultra: '500 / day' },
      { feature: 'Specialized AI model pool', free: '14 fast models', mid: '23 smart models', plus: '31 specialist models', ultra: 'All 38 flagship models' },
      { feature: 'Daily token allowance', free: '20K / day', mid: '65K / day', plus: '100K / day', ultra: '400K / day' },
      {
        feature: 'Deep flagship turns / day',
        free: 'Locked (fast lane)',
        mid: '5 / day + smart',
        plus: '15 / day + smart',
        ultra: '100 / day (priority)',
      },
      { feature: 'Skill video guides & checklists', free: false, mid: false, plus: true, ultra: true },
      {
        feature: '100-Customer Market Test',
        free: '1 trial / mo (Biz mode)',
        mid: '5 / mo (Biz mode)',
        plus: '2 runs / day',
        ultra: '15 runs / day',
      },
      {
        feature: 'Market Simulation depth',
        free: '1-Day (1× pass)',
        mid: '1-Day (Day 1 tested 2×)',
        plus: '3-Day Premium (Day 1 ×3)',
        ultra: '3-Day Ultra Deep (Day 1 ×5)',
      },
      { feature: 'CSV catalog & outreach drafts', free: false, mid: false, plus: false, ultra: true },
    ],
  },
  {
    category: 'Voice & Hands-Free',
    rows: [
      { feature: 'Daily Neural Voice clips', free: '20 / day', mid: '80 / day', plus: '150 / day', ultra: '600 / day' },
      {
        feature: 'Available neural voices',
        free: 'Ava & Andrew',
        mid: 'All 7+ accents',
        plus: 'All accents & Voicebox',
        ultra: 'All accents & Voicebox',
      },
      { feature: 'Tap-to-speak mic dictation', free: true, mid: true, plus: true, ultra: true },
      { feature: 'Hands-free Auto-send & Talk mode', free: false, mid: false, plus: true, ultra: true },
    ],
  },
  {
    category: 'Scheduling & Calendar',
    rows: [
      { feature: 'Missed-habit auto-reschedules', free: '2 / week', mid: 'Unlimited', plus: 'Unlimited', ultra: 'Unlimited' },
      { feature: 'Manual busy blocks', free: 'Up to 5', mid: 'Unlimited', plus: 'Unlimited', ultra: 'Unlimited' },
      { feature: 'External .ics calendar syncs', free: '1 / day', mid: 'Unlimited', plus: 'Unlimited', ultra: 'Unlimited' },
      { feature: 'Personal .ics export feed', free: true, mid: true, plus: true, ultra: true },
    ],
  },
];

function MatrixValue({ value }: { value: MatrixCell }) {
  if (value === true) {
    return <Check className="h-4 w-4 text-zinc-900 dark:text-white" aria-label="Included" />;
  }
  if (value === false) {
    return <Minus className="h-3.5 w-3.5 text-zinc-600" aria-label="Not included" />;
  }
  return <span>{value}</span>;
}

export default function PlansPage() {
  const { user, updateUser } = useAuth();
  const { version, invalidate } = useData();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const sub = useAsync((signal) => api.subscription(signal), [version]);
  const publicPlans = useAsync((signal) => api.subscriptionPlans(signal), []);
  const gatewaysQuery = useAsync((signal) => api.paymentGateways(signal), []);
  const invoicesQuery = useAsync((signal) => api.listInvoices(signal), [version]);
  const walletQuery = useAsync((signal) => api.tokenWallet(signal), [version]);
  const wallet = walletQuery.data;
  const showPlansSkeleton = useDelayedLoading(sub.loading && !(sub.data?.plans?.length || publicPlans.data?.plans?.length), 350);

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('annual');
  const [provider, setProvider] = useState<PaymentGatewayProvider>('stripe');
  const [arlAccepted, setArlAccepted] = useState(false);
  const [switching, setSwitching] = useState<SubscriptionTierId | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [verifyingReturn, setVerifyingReturn] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const plans = sub.data?.plans ?? publicPlans.data?.plans ?? [];
  const currentTier = sub.data?.currentTier ?? user?.subscriptionTier ?? 'free';
  const currentPlan = sub.data?.plan ?? plans.find((p) => p.id === currentTier) ?? null;
  const fallbackEntitlements = getTierEntitlements(currentTier, user?.primaryMode);
  const allowances = sub.data?.allowances;
  const gateways = gatewaysQuery.data;

  // Verify redirect back from Stripe Checkout or Flutterwave Hosted Checkout
  useEffect(() => {
    const checkoutState = searchParams.get('checkout');
    if (!checkoutState) return;

    if (checkoutState === 'cancelled') {
      toast.show('Checkout was cancelled — your plan was not changed.', 'info');
      setSearchParams({}, { replace: true });
      return;
    }

    if (checkoutState === 'success') {
      const returnProvider =
        searchParams.get('provider') === 'flutterwave' ? 'flutterwave' : 'stripe';
      const sessionId = searchParams.get('session_id') ?? undefined;
      const transactionId = searchParams.get('transaction_id') ?? undefined;
      const txRef = searchParams.get('tx_ref') ?? undefined;

      if ((returnProvider === 'stripe' && sessionId) || (returnProvider === 'flutterwave' && transactionId)) {
        setVerifyingReturn(true);
        void api
          .verifyCheckout({
            provider: returnProvider,
            sessionId,
            transactionId,
            txRef,
          })
          .then((result) => {
            updateUser(result.user);
            invalidate();
            toast.show(
              `Payment verified! Welcome to Dove ${result.plan.name}.`,
              'success',
            );
          })
          .catch((caught) => {
            setError(caught as ApiError);
          })
          .finally(() => {
            setVerifyingReturn(false);
            setSearchParams({}, { replace: true });
          });
      }
    }
  }, [searchParams, setSearchParams, invalidate, toast, updateUser]);

  const selectPlan = async (tier: SubscriptionTierId) => {
    if (switching) return;
    if (tier !== 'free' && !arlAccepted) {
      toast.show('Please check the auto-renewal terms box above before subscribing.', 'error');
      return;
    }
    setSwitching(tier);
    setError(null);
    try {
      if (tier === 'free') {
        if (currentTier !== 'free') {
          const cancelled = await api.cancelSubscription();
          updateUser(cancelled.user);
          invalidate();
          toast.show(cancelled.message, 'info');
        }
      } else {
        const checkout = await api.checkoutSubscription(tier, billingCycle, provider);
        if (checkout.checkoutUrl) {
          window.location.href = checkout.checkoutUrl;
          return;
        }
        if (checkout.user) updateUser(checkout.user);
        invalidate();
        toast.show(checkout.message, 'success');
      }
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setSwitching(null);
    }
  };

  const cancelPaidSubscription = async () => {
    if (cancelling || currentTier === 'free') return;
    setCancelling(true);
    setError(null);
    try {
      const result = await api.cancelSubscription();
      updateUser(result.user);
      invalidate();
      toast.show(result.message, 'info');
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setCancelling(false);
    }
  };

  const resumePaidSubscription = async () => {
    if (resuming || currentTier === 'free') return;
    setResuming(true);
    setError(null);
    try {
      const result = await api.resumeSubscription();
      updateUser(result.user);
      invalidate();
      toast.show(result.message, 'success');
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setResuming(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plans Built Around Real Outcomes"
        subtitle="Pay for finished routines, rescued workweeks, and validated customer demand—not empty software seats. Annual plans save up to 2 months, backed by Stripe & Flutterwave."
      />

      {verifyingReturn && (
        <Alert tone="info" title="Verifying your payment…">
          <p>Confirming transaction with the payment gateway and activating your plan.</p>
        </Alert>
      )}

      {user?.subscriptionCancelAtPeriodEnd && currentTier !== 'free' && (
        <Alert tone="warning" title="Cancellation Scheduled at Period End">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs">
              Your <strong>{currentPlan?.name}</strong> subscription will remain active until{' '}
              <strong>
                {user.subscriptionCurrentPeriodEnd
                  ? user.subscriptionCurrentPeriodEnd.slice(0, 10)
                  : 'the end of your billing cycle'}
              </strong>
              , then automatically return to Free.
            </p>
            <Button
              type="button"
              size="sm"
              loading={resuming}
              onClick={() => void resumePaidSubscription()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              Resume Subscription
            </Button>
          </div>
        </Alert>
      )}

      {wallet?.profile.activeDiscountPercent && (
        <Alert tone="info" title={`${wallet.profile.activeDiscountPercent}% Token Discount Coupon Active`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              Your redeemed <strong>{wallet.profile.activeDiscountPercent}% off</strong> Dove Token coupon will be applied automatically when you check out for Mid, Plus, or Ultra.
            </span>
            <Link to="/tokens" className="font-semibold underline">
              View Dove Tokens
            </Link>
          </div>
        </Alert>
      )}

      {wallet && wallet.effectiveTier !== wallet.tier && (
        <Alert tone="info" title={`24h ${wallet.effectiveTier.toUpperCase()} Trial Pass Active`}>
          <p className="text-xs">
            You currently have temporary {wallet.effectiveTier.toUpperCase()} capabilities unlocked from Dove Tokens. Upgrade below to make it permanent and upgrade your token metal!
          </p>
        </Alert>
      )}

      <ErrorAlert error={error} />

      {sub.error && !plans.length && (
        <Alert tone="error" title="Could not load subscription details">
          <p>{sub.error.message}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={sub.refresh}>
            Try again
          </Button>
        </Alert>
      )}

      {sub.loading && !plans.length ? (
        showPlansSkeleton ? (
          <div className="space-y-4">
            <Skeleton className="h-24" />
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <Skeleton className="h-80" />
              <Skeleton className="h-80" />
              <Skeleton className="h-80" />
              <Skeleton className="h-80" />
            </div>
          </div>
        ) : null
      ) : plans.length > 0 ? (
        <>
          <section className="card-tactile grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
                Current plan
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <Crown className="h-4 w-4 text-zinc-900 dark:text-white" aria-hidden />
                <span className="text-base font-semibold text-zinc-950 tabular-nums dark:text-white">
                  {currentPlan ? currentPlan.priceLabel : currentTier}
                </span>
                <TierBadge tier={currentTier} />
              </div>
              {user?.paymentProvider && currentTier !== 'free' && (
                <p className="mt-1 text-[11px] text-zinc-500 capitalize dark:text-zinc-400">
                  {user.paymentProvider} · {user.billingCycle ?? 'monthly'}
                  {user.subscriptionCurrentPeriodEnd
                    ? ` · ${user.subscriptionCancelAtPeriodEnd ? 'Ends' : 'Renews'} ${user.subscriptionCurrentPeriodEnd.slice(0, 10)}`
                    : ''}
                </p>
              )}
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
                Active habits
              </p>
              <p className="mt-1.5 text-base font-semibold text-zinc-950 tabular-nums dark:text-white">
                {sub.data ? (
                  <>
                    {sub.data.usage.activeHabits}
                    {sub.data.usage.maxActiveHabits !== null
                      ? ` / ${sub.data.usage.maxActiveHabits}`
                      : ' · Unlimited'}
                  </>
                ) : currentPlan?.limits.maxActiveHabits !== null &&
                  currentPlan?.limits.maxActiveHabits !== undefined ? (
                  `Up to ${currentPlan.limits.maxActiveHabits}`
                ) : (
                  'Unlimited'
                )}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
                Daily Dove &amp; Voice
              </p>
              <p className="mt-1.5 text-base font-semibold text-zinc-950 tabular-nums dark:text-white">
                {sub.data
                  ? `${sub.data.usage.aiDailyLimit} chats · ${allowances?.voiceDailyLimit ?? fallbackEntitlements.limits.voiceDailyLimit} voice clips`
                  : `${currentPlan?.limits.aiDailyLimit ?? fallbackEntitlements.limits.aiDailyLimit} chats · ${currentPlan?.limits.voiceDailyLimit ?? fallbackEntitlements.limits.voiceDailyLimit} voice clips`}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
                Protection &amp; Moves
              </p>
              <p className="mt-1.5 text-base font-semibold text-zinc-950 tabular-nums dark:text-white">
                {allowances ? (
                  allowances.streakFreezesPerMonth === null ? (
                    'Unlimited freezes & moves'
                  ) : (
                    `${allowances.streakFreezesUsedThisMonth}/${allowances.streakFreezesPerMonth} freezes · ${allowances.autoReschedulesUsedThisWeek}/${allowances.autoReschedulesPerWeek} moves`
                  )
                ) : fallbackEntitlements.limits.streakFreezesPerMonth === null ? (
                  'Unlimited freezes & moves'
                ) : (
                  `${fallbackEntitlements.limits.streakFreezesPerMonth}/mo freezes`
                )}
              </p>
            </div>
          </section>

          {/* Billing Cycle + Dual Payment Gateway Controls */}
          <section className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-zinc-950 dark:text-white">Billing Cycle &amp; Payment Method</p>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                Choose monthly or annual billing, then pick Stripe or Flutterwave (Cards + Mobile Money).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div
                role="group"
                aria-label="Billing cycle"
                className="inline-flex rounded-2xl border-[1.5px] border-zinc-200 bg-zinc-100 p-1.5 text-sm dark:border-white/18 dark:bg-white/[0.04]"
              >
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={cx(
                    'min-h-[42px] rounded-xl px-4 py-2 font-semibold transition',
                    billingCycle === 'monthly'
                      ? 'bg-[#151717] text-white dark:bg-white dark:text-zinc-950'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white',
                  )}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('annual')}
                  className={cx(
                    'min-h-[42px] rounded-xl px-4 py-2 font-semibold transition',
                    billingCycle === 'annual'
                      ? 'bg-[#151717] text-white dark:bg-white dark:text-zinc-950'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white',
                  )}
                >
                  Annual (Save 22%)
                </button>
              </div>

              <div
                role="group"
                aria-label="Payment gateway"
                className="inline-flex rounded-2xl border-[1.5px] border-zinc-200 bg-zinc-100 p-1.5 text-sm dark:border-white/18 dark:bg-white/[0.04]"
              >
                <button
                  type="button"
                  onClick={() => setProvider('stripe')}
                  className={cx(
                    'inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 font-semibold transition',
                    provider === 'stripe'
                      ? 'bg-[#151717] text-white dark:bg-white dark:text-zinc-950'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white',
                  )}
                >
                  <CreditCard className="h-4 w-4" aria-hidden />
                  Stripe
                  {gateways && !gateways.stripe && !gateways.sandboxAllowed && (
                    <span className="text-xs opacity-75">(Off)</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setProvider('flutterwave')}
                  className={cx(
                    'inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 font-semibold transition',
                    provider === 'flutterwave'
                      ? 'bg-[#151717] text-white dark:bg-white dark:text-zinc-950'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white',
                  )}
                >
                  <Smartphone className="h-4 w-4" aria-hidden />
                  Flutterwave (Mobile Money)
                </button>
              </div>
            </div>
          </section>

          {/* California ARL / Conspicuous Auto-Renewal Consent Right Beside Plan CTAs */}
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] border-zinc-300 bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-700 dark:border-white/20 dark:bg-white/[0.04] dark:text-zinc-200">
            <input
              type="checkbox"
              checked={arlAccepted}
              onChange={(e) => setArlAccepted(e.target.checked)}
              className="mt-0.5 h-4.5 w-4.5 shrink-0 rounded accent-[#151717] dark:accent-white"
            />
            <span>
              <strong className="text-zinc-950 dark:text-white">Automatic Renewal &amp; Cancellation Terms:</strong> Paid
              plans charge automatically on your chosen{' '}
              <strong>{billingCycle === 'annual' ? 'annual' : 'monthly'}</strong> cycle at the
              exact price shown above each Subscribe button until cancelled. Cancel anytime in 1
              click from <strong>Plans &amp; Billing</strong> or <strong>Settings</strong> before
              your next renewal date with zero cancellation fees.
            </span>
          </label>

          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {plans.map((plan) => {
              const isCurrent = plan.id === currentTier;
              const isPopular = plan.id === 'plus';
              const Icon = TIER_ICONS[plan.id];
              const displayPrice =
                billingCycle === 'annual' && typeof plan.priceAnnual === 'number'
                  ? Math.round((plan.priceAnnual / 12) * 100) / 100
                  : plan.priceMonthly;
              const displayUnit = '/ month';
              const dailyAnchor =
                plan.priceMonthly === 0
                  ? '$0.00/day · Free forever'
                  : `$${(displayPrice / 30).toFixed(2)}/day · ${
                      billingCycle === 'annual' && typeof plan.priceAnnual === 'number'
                        ? `$${plan.priceAnnual}/yr billed annually (save 22%)`
                        : 'replaces $49+ standalone AI & habit apps'
                    }`;

              return (
                <article
                  key={plan.id}
                  className={cx(
                    'flex flex-col justify-between rounded-3xl border-[1.5px] p-5 transition',
                    isCurrent
                      ? 'border-zinc-900 bg-zinc-50 shadow-sm ring-1 ring-zinc-900/15 dark:border-white/40 dark:bg-[#101014] dark:shadow-[0_16px_40px_-16px_rgba(0,0,0,0.9)] dark:ring-white/25'
                      : isPopular
                        ? 'border-zinc-400 bg-white dark:border-white/25 dark:bg-gradient-to-b dark:from-white/[0.06] dark:to-[#0c0c10]'
                        : 'border-zinc-200 bg-white dark:border-white/[0.12] dark:bg-[#0c0c10]',
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-100 text-zinc-900 dark:border-white/15 dark:bg-white/[0.06] dark:text-white">
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      {isCurrent ? (
                        <span className="chip bg-[#151717] text-white dark:bg-white dark:text-zinc-950">Current plan</span>
                      ) : isPopular ? (
                        <Badge tone="neutral">Recommended</Badge>
                      ) : (
                        <Badge tone="neutral">{plan.tagline}</Badge>
                      )}
                    </div>

                    <h2 className="mt-4 text-xl font-semibold text-zinc-950 dark:text-white">{plan.name}</h2>
                    <p className="mt-1 flex items-baseline gap-1 tabular-nums">
                      <span className="text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
                        ${displayPrice}
                      </span>
                      <span className="text-sm text-zinc-500 dark:text-zinc-400">{displayUnit}</span>
                    </p>
                    <p className="mt-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">{dailyAnchor}</p>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{plan.description}</p>

                    <ul className="mt-5 space-y-2.5 border-t border-zinc-200 pt-4 text-sm text-zinc-700 dark:border-white/[0.08] dark:text-zinc-300">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex items-start gap-2">
                          <Check
                            className="mt-0.5 h-4 w-4 shrink-0 text-zinc-900 dark:text-white"
                            aria-hidden
                          />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 space-y-2.5">
                    {!isCurrent && plan.priceMonthly > 0 && (
                      <p className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] leading-snug text-zinc-700 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-300">
                        Renews automatically at{' '}
                        <strong className="text-zinc-950 dark:text-white">
                          {billingCycle === 'annual' && typeof plan.priceAnnual === 'number'
                            ? `$${plan.priceAnnual}/yr`
                            : `$${plan.priceMonthly}/mo`}
                        </strong>{' '}
                        until cancelled · Cancel anytime in 1 click.
                      </p>
                    )}
                    <Button
                      type="button"
                      variant={isCurrent ? 'secondary' : 'primary'}
                      className="w-full"
                      disabled={isCurrent || switching !== null}
                      loading={switching === plan.id}
                      onClick={() => void selectPlan(plan.id)}
                    >
                      {isCurrent
                        ? 'Active plan'
                        : plan.priceMonthly === 0
                          ? `Switch to ${plan.name}`
                          : `Subscribe via ${provider === 'flutterwave' ? 'Flutterwave' : 'Stripe'}`}
                    </Button>
                  </div>
                </article>
              );
            })}
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-zinc-200 px-4 py-3.5 sm:px-5 dark:border-white/[0.08]">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">Detailed feature allocation</h2>
              <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                Side-by-side quotas and capabilities across every Dove tier.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/[0.08] dark:bg-white/[0.025] dark:text-zinc-400">
                    <th className="px-4 py-3 font-semibold sm:px-5">Capability</th>
                    <th className="px-4 py-3 font-semibold">Free ($0)</th>
                    <th className="px-4 py-3 font-semibold text-zinc-800 dark:text-zinc-200">Mid ($10/mo)</th>
                    <th className="bg-zinc-100 px-4 py-3 font-semibold text-zinc-950 dark:bg-white/[0.05] dark:text-white">
                      Plus ($15/mo)
                    </th>
                    <th className="px-4 py-3 font-semibold text-zinc-950 dark:text-white">Ultra ($39/mo)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-zinc-700 dark:divide-white/[0.06] dark:text-zinc-300">
                  {MATRIX_GROUPS.map((group) => (
                    <Fragment key={group.category}>
                      <tr className="bg-zinc-50/70 dark:bg-white/[0.02]">
                        <td
                          colSpan={5}
                          className="px-4 py-2 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase sm:px-5"
                        >
                          {group.category}
                        </td>
                      </tr>
                      {group.rows.map((row) => (
                        <tr key={row.feature} className="hover:bg-zinc-50 dark:hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-medium text-zinc-950 sm:px-5 dark:text-white">
                            {row.feature}
                          </td>
                          <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400">
                            <MatrixValue value={row.free} />
                          </td>
                          <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                            <MatrixValue value={row.mid} />
                          </td>
                          <td className="bg-zinc-50 px-4 py-3 dark:bg-white/[0.03]">
                            <MatrixValue value={row.plus} />
                          </td>
                          <td className="px-4 py-3">
                            <MatrixValue value={row.ultra} />
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Payment History */}
          {invoicesQuery.data?.invoices && invoicesQuery.data.invoices.length > 0 && (
            <section className="card overflow-hidden">
              <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-3.5 sm:px-5 dark:border-white/[0.08]">
                <Receipt className="h-4 w-4 text-zinc-700 dark:text-zinc-300" aria-hidden />
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">Payment History &amp; Receipts</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/[0.08] dark:bg-white/[0.02] dark:text-zinc-400">
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Plan</th>
                      <th className="px-4 py-2.5">Gateway</th>
                      <th className="px-4 py-2.5">Amount</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 text-zinc-800 dark:divide-white/[0.06] dark:text-zinc-200">
                    {invoicesQuery.data.invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="px-4 py-2.5 tabular-nums">
                          {(inv.paidAt ?? inv.createdAt).slice(0, 10)}
                        </td>
                        <td className="px-4 py-2.5 capitalize">
                          {inv.tier} ({inv.billingCycle})
                        </td>
                        <td className="px-4 py-2.5 capitalize">{inv.provider}</td>
                        <td className="px-4 py-2.5 tabular-nums">
                          ${(inv.amountCents / 100).toFixed(2)} {inv.currency}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex items-center gap-1.5">
                            <Badge tone={inv.status === 'paid' ? 'emerald' : 'neutral'}>
                              {inv.status}
                            </Badge>
                            {inv.receiptUrl && (
                              <a
                                href={inv.receiptUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-zinc-800 underline hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white"
                              >
                                Receipt <ExternalLink className="h-3 w-3" aria-hidden />
                              </a>
                            )}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-700 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-200">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-semibold text-zinc-950 dark:text-white">
                  Recurring Billing &amp; PCI-Compliant Checkout (Stripe &amp; Flutterwave)
                </p>
                <p className="leading-relaxed text-zinc-600 dark:text-zinc-300">
                  Paid subscriptions renew automatically each monthly or annual cycle until
                  cancelled. All card and mobile money payments are processed exclusively through
                  PCI-DSS compliant gateways (Stripe &amp; Flutterwave)—card numbers never touch
                  Dove servers. Cancelling keeps your paid access active through the end of your
                  current billing period.
                </p>
              </div>
              {currentTier !== 'free' && !user?.subscriptionCancelAtPeriodEnd && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  loading={cancelling}
                  onClick={() => void cancelPaidSubscription()}
                >
                  Pause Protection &amp; Cancel Plan
                </Button>
              )}
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-xs text-zinc-600 dark:border-white/[0.08] dark:bg-[#0c0c10] dark:text-zinc-400">
            <span>Plan changes take effect immediately once payment is verified.</span>
            <Link to="/" className="font-medium text-zinc-950 hover:underline dark:text-white">
              Back to workspace →
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}
