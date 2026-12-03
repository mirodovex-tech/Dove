import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Check, Crown, Feather, Layers } from 'lucide-react';
import { Alert, Button, ErrorAlert, PageHeader, Skeleton, cx } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import type { SubscriptionTierId } from '../lib/types';

const TIER_ICONS = {
  free: Feather,
  plus: Layers,
  business: BarChart3,
} as const;

export default function PlansPage() {
  const { user, updateUser } = useAuth();
  const { version, invalidate } = useData();
  const toast = useToast();
  const sub = useAsync((signal) => api.subscription(signal), [version]);
  const publicPlans = useAsync((signal) => api.subscriptionPlans(signal), []);

  const [switching, setSwitching] = useState<SubscriptionTierId | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const plans = sub.data?.plans ?? publicPlans.data?.plans ?? [];
  const currentTier = sub.data?.currentTier ?? user?.subscriptionTier ?? 'free';
  const currentPlan = sub.data?.plan ?? plans.find((p) => p.id === currentTier) ?? null;

  const selectPlan = async (tier: SubscriptionTierId) => {
    if (switching) return;
    setSwitching(tier);
    setError(null);
    try {
      const result = await api.selectSubscription(tier);
      updateUser(result.user);
      invalidate();
      toast.show(`Switched to Dove ${result.plan.name} (${result.plan.priceLabel})`, 'success');
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setSwitching(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dove Plans"
        subtitle="Choose the tier that matches your personal routine and business growth goals."
      />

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
        <div className="space-y-4">
          <Skeleton className="h-24" />
          <div className="grid gap-4 md:grid-cols-3">
            <Skeleton className="h-72" />
            <Skeleton className="h-72" />
            <Skeleton className="h-72" />
          </div>
        </div>
      ) : plans.length > 0 ? (
        <>
          <section className="card grid gap-4 p-4 sm:grid-cols-3 sm:p-5">
            <div>
              <p className="text-xs font-medium text-zinc-500 uppercase">Current tier</p>
              <p className="mt-1 flex items-center gap-2 text-lg font-semibold text-white">
                <Crown className="h-4 w-4 text-amber-400" aria-hidden />
                {currentPlan ? `${currentPlan.name} · ${currentPlan.priceLabel}` : currentTier}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-zinc-500 uppercase">Active habits</p>
              <p className="mt-1 text-lg font-semibold text-white">
                {sub.data ? (
                  <>
                    {sub.data.usage.activeHabits}
                    {sub.data.usage.maxActiveHabits !== null
                      ? ` / ${sub.data.usage.maxActiveHabits}`
                      : ' (Unlimited)'}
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
              <p className="text-xs font-medium text-zinc-500 uppercase">Daily Dove AI allowance</p>
              <p className="mt-1 text-lg font-semibold text-white">
                {sub.data
                  ? `${sub.data.usage.aiDailyLimit} chats / day${
                      sub.data.usage.customerTestDailyLimit > 0
                        ? ` · ${sub.data.usage.customerTestDailyLimit} tests / day`
                        : ''
                    }`
                  : currentPlan
                    ? `${currentPlan.limits.aiDailyLimit} chats / day${
                        currentPlan.limits.customerTestDailyLimit > 0
                          ? ` · ${currentPlan.limits.customerTestDailyLimit} tests / day`
                          : ''
                      }`
                    : '—'}
              </p>
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-3">
            {plans.map((plan) => {
              const isCurrent = plan.id === currentTier;
              const isPopular = plan.id === 'plus';
              const Icon = TIER_ICONS[plan.id];

              return (
                <article
                  key={plan.id}
                  className={cx(
                    'flex flex-col justify-between rounded-2xl border p-5 transition',
                    isCurrent
                      ? 'border-white/40 bg-[#101016] shadow-[0_16px_40px_-16px_rgba(0,0,0,0.9)] ring-1 ring-white/25'
                      : isPopular
                        ? 'border-sky-500/35 bg-gradient-to-b from-sky-500/[0.08] to-[#0c0c10]'
                        : 'border-white/[0.08] bg-[#0c0c10]',
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-zinc-200">
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      {isCurrent ? (
                        <span className="chip bg-white text-zinc-950">Current plan</span>
                      ) : isPopular ? (
                        <span className="chip border border-sky-500/30 bg-sky-500/15 text-sky-300">
                          Most popular
                        </span>
                      ) : (
                        <span className="chip border border-white/10 bg-white/[0.04] text-zinc-400">
                          {plan.tagline}
                        </span>
                      )}
                    </div>

                    <h2 className="mt-4 text-xl font-semibold text-white">{plan.name}</h2>
                    <p className="mt-1 flex items-baseline gap-1">
                      <span className="text-3xl font-bold tracking-tight text-white">
                        ${plan.priceMonthly}
                      </span>
                      <span className="text-sm text-zinc-400">/ month</span>
                    </p>
                    <p className="mt-2 text-sm text-zinc-400">{plan.description}</p>

                    <ul className="mt-5 space-y-2.5 border-t border-white/[0.08] pt-4 text-sm text-zinc-300">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex items-start gap-2">
                          <Check
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                            aria-hidden
                          />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6">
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
                          : `Choose ${plan.name}`}
                    </Button>
                  </div>
                </article>
              );
            })}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0c0c10] px-4 py-3 text-xs text-zinc-400">
            <span>
              Plan changes apply immediately to your Dove account limits (demo billing preview).
            </span>
            <Link to="/" className="font-medium text-white hover:underline">
              Back to Today
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}
