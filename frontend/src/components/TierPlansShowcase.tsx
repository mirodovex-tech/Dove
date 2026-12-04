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
      '10 Dove messages/day (1× fast)',
      '20 Neural Voice clips/day + mic input',
      '2 Streak Freezes/month & .ics feed',
    ],
    ctaLabel: 'Continue with Free',
  },
  {
    id: 'plus',
    name: 'Plus',
    tagline: 'Most popular',
    featured: true,
    monthlyPrice: 9,
    annualPrice: 84,
    annualEquivalentMonthly: 7,
    annualSavingsLabel: 'Save 22% · $7/mo billed yearly',
    items: [
      'Unlimited habits, stacking & sprint bounds',
      '100 Dove messages/day (4× smart)',
      '150 Neural Voice clips/day + all accents',
      'Voicebox Studio & hands-free voice',
      'Unlimited Streak Freezes & Vacation Mode',
      'Unlimited 2-way .ics calendar sync',
    ],
    ctaLabel: 'Choose Plus',
  },
  {
    id: 'business',
    name: 'Business',
    tagline: '10× Flagship Dove',
    monthlyPrice: 29,
    annualPrice: 276,
    annualEquivalentMonthly: 23,
    annualSavingsLabel: 'Save 21% · $23/mo billed yearly',
    items: [
      'Everything in Plus',
      '250 Dove messages/day (10× flagship)',
      '500 Neural Voice clips/day',
      '100-Customer Market Test (10 runs/day)',
      'CSV catalog analysis & outreach drafts',
    ],
    ctaLabel: 'Choose Business',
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
  const [billing, setBilling] = useState<BillingCycle>('monthly');

  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col items-center">
      <h1 className="text-center text-[32px] font-semibold tracking-tight text-[#111] sm:text-[36px] dark:text-white">
        Pick your plan
      </h1>
      <p className="mt-2 mb-6 text-center text-[15px] text-[#777] sm:mb-8 dark:text-zinc-400">
        {subtitle ?? 'Start free or unlock full Dove & voice power. Switch monthly or annual anytime.'}
      </p>

      {/* Monochrome Monthly / Annual Toggle */}
      <div
        role="tablist"
        aria-label="Billing cycle"
        className="relative mb-10 inline-grid grid-cols-2 rounded-xl border border-[#e5e7eb] bg-[#f4f4f5] p-1 sm:mb-14 dark:border-white/15 dark:bg-white/[0.06]"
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
          Annual <span className="ml-1 text-[10px] font-medium text-[#777]">Save 22%</span>
        </button>
      </div>

      {/* Spotlight Elevated Cards: mobile featured first, tablet 2-col, desktop 3 flex items-end */}
      <div className="grid w-full grid-cols-1 gap-5 sm:grid-cols-2 lg:flex lg:items-end lg:gap-5">
        {DOVE_TIER_CARDS.map((tier, idx) => {
          const isFeatured = Boolean(tier.featured);
          const isCurrent = currentTier === tier.id;
          const isRecommended = recommendedTier === tier.id;
          const isBusy = busyTier === tier.id;
          const price = billing === 'monthly' ? tier.monthlyPrice : tier.annualPrice;
          const unit = billing === 'monthly' ? '/mo' : '/yr';

          return (
            <div
              key={tier.id}
              style={{ animationDelay: `${0.12 + idx * 0.08}s` }}
              className={cx(
                'spotlight-card-enter flex flex-1 flex-col justify-between bg-white text-[#111] dark:bg-[#0e0e13] dark:text-zinc-100',
                isFeatured
                  ? 'order-first rounded-2xl border border-[#e2e8f0] p-8 shadow-xl shadow-black/[0.06] sm:col-span-2 lg:order-none lg:-mt-4 dark:border-white/25 dark:shadow-[0_24px_60px_-16px_rgba(0,0,0,0.8)]'
                  : 'rounded-2xl border border-[#e5e7eb] p-7 shadow-sm dark:border-white/12',
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#111] dark:text-white">
                    {tier.name}
                  </h2>
                  {(isFeatured || isRecommended) && (
                    <span className="rounded-full border border-[#e5e7eb] bg-[#f4f4f5] px-2.5 py-1 text-[11px] font-semibold text-[#111] dark:border-white/15 dark:bg-white/10 dark:text-zinc-100">
                      {isRecommended ? 'Recommended' : tier.tagline}
                    </span>
                  )}
                </div>

                <div className="mt-4 flex items-baseline gap-1">
                  <span
                    className={cx(
                      'font-bold tracking-tight text-[#111] tabular-nums dark:text-white',
                      isFeatured ? 'text-[48px] leading-none' : 'text-[40px] leading-none',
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
                    ? tier.annualSavingsLabel
                    : tier.monthlyPrice === 0
                      ? 'Free forever'
                      : 'Billed monthly · cancel anytime'}
                </p>

                <ul className="mt-6 space-y-3">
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

              <button
                type="button"
                disabled={Boolean(busyTier)}
                onClick={() => onSelectTier(tier.id, billing)}
                className={cx(
                  'mt-7 flex h-11 w-full cursor-pointer items-center justify-center rounded-lg px-4 text-[13px] font-semibold transition-all duration-150 hover:scale-[1.015] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-55',
                  isCurrent
                    ? 'border border-[#18181b] bg-[#f4f4f5] text-[#111] hover:bg-[#e4e4e7] dark:border-white/40 dark:bg-white/15 dark:text-white'
                    : isFeatured
                      ? 'border border-[#d4d4d8] bg-[#f4f4f5] text-[#111] hover:bg-[#e4e4e7] dark:border-white/25 dark:bg-white/15 dark:text-white dark:hover:bg-white/20'
                      : 'border border-[#e2e8f0] bg-[#f8fafc] text-[#333] hover:bg-[#f1f5f9] dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-100 dark:hover:bg-white/[0.12]',
                )}
              >
                {isBusy ? 'Saving…' : isCurrent ? 'Current / Continue' : tier.ctaLabel}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
