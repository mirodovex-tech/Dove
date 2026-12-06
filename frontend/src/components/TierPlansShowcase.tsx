import { useState } from 'react';
import { Check } from 'lucide-react';
import type { SubscriptionTierId } from '../lib/types';
import { cx } from './ui';

export type BillingCycle = 'monthly' | 'annual';

export type TierCardDef = {
  id: SubscriptionTierId;
  name: string;
  tagline: string;
  featured?: boolean;
  monthlyPrice: number;
  annualPrice: number;
  annualEquivalentMonthly: number;
  annualSavingsLabel: string | null;
  items: string[];
  ctaLabel: string;
};

export const DOVE_TIER_CARDS: TierCardDef[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'Starter',
    monthlyPrice: 0,
    annualPrice: 0,
    annualEquivalentMonthly: 0,
    annualSavingsLabel: null,
    items: [
      'Up to 5 active habits & focus timer',
      '10 Dove chats/day across 14 fast AI models',
      '20 Edge neural voice clips/day',
      '2 Streak Freezes/mo & 1 .ics sync/day',
    ],
    ctaLabel: 'Continue with Free',
  },
  {
    id: 'mid',
    name: 'Mid',
    tagline: 'Essential',
    monthlyPrice: 10,
    annualPrice: 96,
    annualEquivalentMonthly: 8,
    annualSavingsLabel: 'Save 20% · $8/mo billed yearly',
    items: [
      'Unlimited habits, freezes & Vacation Mode',
      '50 Dove chats/day across 23 smart coaching models',
      '80 voice clips/day across all accents',
      'Unlimited .ics sync · 5 Market Tests/mo',
    ],
    ctaLabel: 'Choose Mid',
  },
  {
    id: 'plus',
    name: 'Plus',
    tagline: 'Most popular',
    featured: true,
    monthlyPrice: 15,
    annualPrice: 144,
    annualEquivalentMonthly: 12,
    annualSavingsLabel: 'Save 20% · $12/mo billed yearly',
    items: [
      'Everything in Mid',
      '100 Dove chats/day across 31 specialized AI models',
      '150 voice clips/day + Voicebox Studio',
      'Hands-free Auto-send & Talk mode',
      '2 × 100-Customer Market Tests/day',
      'Skill video guides & checklists',
    ],
    ctaLabel: 'Choose Plus',
  },
  {
    id: 'ultra',
    name: 'Ultra',
    tagline: '20× Flagship',
    monthlyPrice: 39,
    annualPrice: 372,
    annualEquivalentMonthly: 31,
    annualSavingsLabel: 'Save 21% · $31/mo billed yearly',
    items: [
      'Everything in Plus',
      '500 Dove chats/day across all 38 flagship AI models',
      '600 neural voice clips/day',
      '15 × 100-Customer Market Tests/day',
      'CSV product catalog & outreach drafts',
    ],
    ctaLabel: 'Choose Ultra',
  },
];

export function TierPlansShowcase({
  currentTier,
  recommendedTier,
  busyTier,
  subtitle,
  onSelectTier,
}: {
  currentTier?: SubscriptionTierId;
  recommendedTier?: SubscriptionTierId;
  busyTier?: SubscriptionTierId | null;
  subtitle?: string;
  onSelectTier: (tier: SubscriptionTierId, billing: BillingCycle) => void;
}) {
  const [billing, setBilling] = useState<BillingCycle>('annual');

  return (
    <div className="mx-auto flex w-full max-w-[1140px] flex-col items-center">
      <h1 className="text-center text-[32px] font-semibold tracking-tight text-[#111] sm:text-[36px] dark:text-white">
        Pick your plan
      </h1>
      <p className="mt-2 mb-6 text-center text-[15px] text-[#777] sm:mb-8 dark:text-zinc-400">
        {subtitle ?? 'Replaces separate AI chat ($20), habit app ($10) & fitness coach ($19) — anchored from $0.40/day.'}
      </p>

      {/* Monochrome Monthly / Annual Toggle */}
      <div
        role="tablist"
        aria-label="Billing cycle"
        className="relative mb-10 inline-grid grid-cols-2 rounded-xl border border-[#e5e7eb] bg-[#f4f4f5] p-1 sm:mb-12 dark:border-white/15 dark:bg-white/[0.06]"
      >
        <div
          aria-hidden
          className={cx(
            'absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-xs transition-transform duration-200 ease-out dark:bg-white',
            billing === 'annual' && 'translate-x-full',
          )}
        />
        <button
          type="button"
          role="tab"
          aria-selected={billing === 'monthly'}
          onClick={() => setBilling('monthly')}
          className={cx(
            'relative z-10 cursor-pointer rounded-lg px-5 py-1.5 text-xs font-semibold transition-colors',
            billing === 'monthly'
              ? 'text-[#111]'
              : 'text-[#666] hover:text-[#111] dark:text-zinc-400 dark:hover:text-white',
          )}
        >
          Monthly
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={billing === 'annual'}
          onClick={() => setBilling('annual')}
          className={cx(
            'relative z-10 cursor-pointer rounded-lg px-5 py-1.5 text-xs font-semibold transition-colors',
            billing === 'annual'
              ? 'text-[#111]'
              : 'text-[#666] hover:text-[#111] dark:text-zinc-400 dark:hover:text-white',
          )}
        >
          Annual <span className="ml-1 text-[10px] font-medium text-[#777]">Save 20%+</span>
        </button>
      </div>

      {/* 4-Column Responsive Tier Grid */}
      <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 xl:items-end">
        {DOVE_TIER_CARDS.map((tier, idx) => {
          const isFeatured = Boolean(tier.featured);
          const isCurrent = currentTier === tier.id;
          const isRecommended = recommendedTier === tier.id;
          const isBusy = busyTier === tier.id;
          const price = billing === 'monthly' ? tier.monthlyPrice : tier.annualEquivalentMonthly;
          const unit = '/mo';
          const dailyAnchor =
            tier.monthlyPrice === 0
              ? '$0.00/day'
              : `$${(price / 30).toFixed(2)}/day`;

          return (
            <div
              key={tier.id}
              style={{ animationDelay: `${0.08 + idx * 0.06}s` }}
              className={cx(
                'spotlight-card-enter flex h-full flex-col justify-between bg-white text-[#111] dark:bg-[#0e0e13] dark:text-zinc-100',
                isFeatured
                  ? 'order-first rounded-2xl border border-[#e2e8f0] p-7 shadow-xl shadow-black/[0.06] sm:order-none xl:-mt-3 dark:border-white/25 dark:shadow-[0_24px_60px_-16px_rgba(0,0,0,0.8)]'
                  : 'rounded-2xl border border-[#e5e7eb] p-6 shadow-sm dark:border-white/12',
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#111] dark:text-white">
                    {tier.name}
                  </h2>
                  {(isFeatured || isRecommended || tier.id === 'ultra') && (
                    <span className="rounded-full border border-[#e5e7eb] bg-[#f4f4f5] px-2.5 py-1 text-[11px] font-semibold text-[#111] dark:border-white/15 dark:bg-white/10 dark:text-zinc-100">
                      {isRecommended ? 'Recommended' : tier.tagline}
                    </span>
                  )}
                </div>

                <div className="mt-4 flex items-baseline gap-1">
                  <span
                    className={cx(
                      'font-bold tracking-tight text-[#111] tabular-nums dark:text-white',
                      isFeatured ? 'text-[44px] leading-none' : 'text-[38px] leading-none',
                    )}
                  >
                    ${price}
                  </span>
                  <span className="text-sm font-medium text-[#777] dark:text-zinc-400">
                    {unit}
                  </span>
                </div>

                <p className="mt-1.5 min-h-[18px] text-[12px] font-medium text-[#777] dark:text-zinc-400">
                  {billing === 'annual' && tier.annualSavingsLabel
                    ? `${dailyAnchor} · ${tier.annualSavingsLabel}`
                    : tier.monthlyPrice === 0
                      ? 'Free forever · Start with zero risk'
                      : `${dailyAnchor} · Billed monthly · cancel anytime`}
                </p>

                <ul className="mt-5 space-y-2.5">
                  {tier.items.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#111] dark:text-zinc-200"
                        strokeWidth={2.5}
                        aria-hidden
                      />
                      <span className="text-[13px] leading-snug text-[#555] dark:text-zinc-300">
                        {item}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7 space-y-2">
                {!isCurrent && tier.monthlyPrice > 0 && (
                  <p className="text-center text-[11px] leading-snug text-[#666] dark:text-zinc-400">
                    Auto-renews at{' '}
                    <strong className="text-[#111] dark:text-white">
                      {billing === 'annual' ? `$${tier.annualPrice}/yr` : `$${tier.monthlyPrice}/mo`}
                    </strong>{' '}
                    until cancelled · Cancel in 1 click anytime.
                  </p>
                )}
                <button
                  type="button"
                  disabled={isCurrent || Boolean(busyTier)}
                  onClick={() => onSelectTier(tier.id, billing)}
                  className={cx(
                    'w-full cursor-pointer rounded-xl px-4 py-2.5 text-[13px] font-semibold transition active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-55',
                    isFeatured
                      ? 'bg-[#111] text-white shadow-sm hover:bg-[#222] dark:bg-white dark:text-[#111] dark:hover:bg-zinc-200'
                      : 'border border-[#e2e8f0] bg-white text-[#111] hover:bg-[#f4f4f5] dark:border-white/15 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.1]',
                  )}
                >
                  {isBusy ? 'Processing…' : isCurrent ? 'Current plan' : tier.ctaLabel}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
