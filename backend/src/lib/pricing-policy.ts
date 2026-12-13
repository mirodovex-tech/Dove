/** Approved catalogue, not permission to start a launch or reprice a subscription. */
export const PRICING_POLICY = {
  version: 'founding-v1', currency: 'USD', checkoutEnabled: false,
  launch: {
    status: 'not_started', startsAt: null, enrollmentDays: 30,
    monthlyDiscountMonths: 12, annualDiscountYears: 1, renewalNoticeDays: 30,
    couponStacking: false,
  },
  terms: 'Founding offer: enroll during the first 30 days of the paid launch. Monthly founding rates last 12 months from signup while the qualifying subscription stays active. Annual founding rates cover the first year paid upfront. Afterwards renew at the disclosed standard rate, with at least 30 days notice. No additional coupons stack. Applicable taxes must be shown at checkout. Cancel to stop future renewals; access continues through the paid period. Existing paid commitments are not repriced by this catalogue.',
} as const;

export const APPROVED_PRICES = {
  free: { monthlyCents: 0, annualCents: 0, launchMonthlyCents: 0, launchAnnualCents: 0 },
  mid: { monthlyCents: 1999, annualCents: 19990, launchMonthlyCents: 1399, launchAnnualCents: 13990 },
  plus: { monthlyCents: 2999, annualCents: 29990, launchMonthlyCents: 1999, launchAnnualCents: 19990 },
  ultra: { monthlyCents: 5999, annualCents: 59990, launchMonthlyCents: 4399, launchAnnualCents: 43990 },
} as const;
