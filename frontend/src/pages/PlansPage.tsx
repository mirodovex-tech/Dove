import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Check, Crown, Feather, Layers, Minus } from 'lucide-react';
import { Alert, Badge, Button, ErrorAlert, PageHeader, Skeleton, TierBadge, cx } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { getTierEntitlements } from '../lib/subscriptions';
import type { SubscriptionTierId } from '../lib/types';

const TIER_ICONS = {
  free: Feather,
  plus: Layers,
  business: BarChart3,
} as const;

type MatrixCell = string | true | false;

const MATRIX_GROUPS: Array<{
  category: string;
  rows: Array<{
    feature: string;
    free: MatrixCell;
    plus: MatrixCell;
    business: MatrixCell;
  }>;
}> = [
  {
    category: 'Habits & Scheduling',
    rows: [
      { feature: 'Active habits & focus timer', free: 'Up to 5', plus: 'Unlimited', business: 'Unlimited' },
      { feature: 'Streak Freezes', free: '2 / month', plus: 'Unlimited', business: 'Unlimited' },
      { feature: 'Missed-habit auto-reschedule', free: '2 / week', plus: 'Unlimited', business: 'Unlimited' },
      { feature: 'Vacation / Away Mode protection', free: false, plus: true, business: true },
      {
        feature: 'Calendar sync (.ics) & busy blocks',
        free: 'Export + 1 sync/day · 5 blocks',
        plus: 'Unlimited',
        business: 'Unlimited',
      },
    ],
  },
  {
    category: 'Dove & Voice',
    rows: [
      {
        feature: 'Dove chats & model tier',
        free: '10 / day · Starter',
        plus: '100 / day · Smart + Flagship',
        business: '250 / day · Priority Flagship',
      },
      {
        feature: 'Neural Voice clips (Ava & Andrew)',
        free: '20 / day + Instant',
        plus: '150 / day + Instant',
        business: '500 / day + Instant',
      },
      { feature: 'Female (Ava) / Male (Andrew) voice toggle', free: true, plus: true, business: true },
      { feature: 'All 7+ regional Neural accents & Voicebox Studio', free: false, plus: true, business: true },
      {
        feature: 'Voice input & hands-free Auto-send',
        free: 'Tap-to-dictate',
        plus: 'Hands-free Auto-send',
        business: 'Hands-free Auto-send',
      },
    ],
  },
  {
    category: 'Growth & Market Validation',
    rows: [
      { feature: 'Skill video guides & checklist imports', free: 'Starter', plus: true, business: true },
      {
        feature: 'Dove Thinking Power',
        free: 'Standard Fast (1x)',
        plus: 'Enhanced Smart (4x)',
        business: 'Maximum Flagship (10x)',
      },
      {
        feature: '100 Dove Personas Market Test',
        free: 'Always on in Business mode',
        plus: 'Always on in Business mode',
        business: 'Always on + 10 API runs/day',
      },
    ],
  },
];

function MatrixValue({ value }: { value: MatrixCell }) {
  if (value === true) {
    return (
      <span className="inline-flex items-center gap-1.5 text-emerald-300">
        <Check className="h-3.5 w-3.5" aria-hidden />
        <span>Included</span>
      </span>
    );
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
  const sub = useAsync((signal) => api.subscription(signal), [version]);
  const publicPlans = useAsync((signal) => api.subscriptionPlans(signal), []);

  const [switching, setSwitching] = useState<SubscriptionTierId | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const plans = sub.data?.plans ?? publicPlans.data?.plans ?? [];
  const currentTier = sub.data?.currentTier ?? user?.subscriptionTier ?? 'free';
  const currentPlan = sub.data?.plan ?? plans.find((p) => p.id === currentTier) ?? null;
  const fallbackEntitlements = getTierEntitlements(currentTier, user?.primaryMode);
  const allowances = sub.data?.allowances;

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
        title="Plans & Allowances"
        subtitle="Compare capabilities and quotas across Starter, Personal, and Business workspaces."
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
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
          </div>
        </div>
      ) : plans.length > 0 ? (
        <>
          <section className="card-tactile grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
                Current plan
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-400" aria-hidden />
                <span className="text-base font-semibold text-white tabular-nums">
                  {currentPlan ? currentPlan.priceLabel : currentTier}
                </span>
                <TierBadge tier={currentTier} />
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
                Active habits
              </p>
              <p className="mt-1.5 text-base font-semibold text-white tabular-nums">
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
              <p className="mt-1.5 text-base font-semibold text-white tabular-nums">
                {sub.data
                  ? `${sub.data.usage.aiDailyLimit} chats · ${allowances?.voiceDailyLimit ?? fallbackEntitlements.limits.voiceDailyLimit} voice clips`
                  : `${currentPlan?.limits.aiDailyLimit ?? fallbackEntitlements.limits.aiDailyLimit} chats · ${currentPlan?.limits.voiceDailyLimit ?? fallbackEntitlements.limits.voiceDailyLimit} voice clips`}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
                Protection &amp; Moves
              </p>
              <p className="mt-1.5 text-base font-semibold text-white tabular-nums">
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
                      ? 'border-white/35 bg-[#101016] shadow-[0_16px_40px_-16px_rgba(0,0,0,0.9)] ring-1 ring-white/20'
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
                        <Badge tone="sky">Recommended</Badge>
                      ) : (
                        <Badge tone="neutral">{plan.tagline}</Badge>
                      )}
                    </div>

                    <h2 className="mt-4 text-xl font-semibold text-white">{plan.name}</h2>
                    <p className="mt-1 flex items-baseline gap-1 tabular-nums">
                      <span className="text-3xl font-bold tracking-tight text-white">
                        ${plan.priceMonthly}
                      </span>
                      <span className="text-sm text-zinc-400">/ month</span>
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">{plan.description}</p>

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
                          : `Upgrade to ${plan.name}`}
                    </Button>
                  </div>
                </article>
              );
            })}
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-white/[0.08] px-4 py-3.5 sm:px-5">
              <h2 className="text-sm font-semibold text-white">Detailed feature allocation</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Side-by-side quotas and capabilities across every Dove tier.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-white/[0.025] text-zinc-400">
                    <th className="px-4 py-3 font-semibold sm:px-5">Capability</th>
                    <th className="px-4 py-3 font-semibold">Free ($0)</th>
                    <th className="bg-sky-500/[0.05] px-4 py-3 font-semibold text-sky-300">
                      Plus ($9)
                    </th>
                    <th className="px-4 py-3 font-semibold text-emerald-300">Business ($29)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-zinc-300">
                  {MATRIX_GROUPS.map((group) => (
                    <Fragment key={group.category}>
                      <tr className="bg-white/[0.02]">
                        <td
                          colSpan={4}
                          className="px-4 py-2 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase sm:px-5"
                        >
                          {group.category}
                        </td>
                      </tr>
                      {group.rows.map((row) => (
                        <tr key={row.feature} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-medium text-white sm:px-5">
                            {row.feature}
                          </td>
                          <td className="px-4 py-3 text-zinc-400">
                            <MatrixValue value={row.free} />
                          </td>
                          <td className="bg-sky-500/[0.03] px-4 py-3">
                            <MatrixValue value={row.plus} />
                          </td>
                          <td className="px-4 py-3">
                            <MatrixValue value={row.business} />
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0c0c10] px-4 py-3 text-xs text-zinc-400">
            <span>Plan changes take effect immediately across your Dove workspace.</span>
            <Link to="/" className="font-medium text-white hover:underline">
              Back to Today
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}
