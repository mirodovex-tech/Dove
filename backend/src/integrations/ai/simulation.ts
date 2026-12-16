import { z } from 'zod';
import { normalizeTier, type SubscriptionTierId } from '../../lib/subscriptions.js';
import type { AiCache, CostTracker } from './cost-control.js';
import {
  DOVE_CUSTOMER_BATCH_PROMPT,
  DOVE_CUSTOMER_SUMMARY_PROMPT,
  modelDoveReplySchema,
  normalizeDoveReply,
  type ModelDoveReply,
} from './dove.js';
import type { AiClient } from './types.js';
import { enrichDoveCards, type EnrichedDoveCard, type VideoLookup } from './videos.js';

export type PersonaProfile = {
  id: number;
  name: string;
  age: number;
  role: string;
  income: string;
  location: string;
  context: string;
};

export type PersonaResult = PersonaProfile & {
  interest: number;
  wouldBuy: 'yes' | 'maybe' | 'no';
  maxPrice: number | null;
  liked: string;
  objection: string;
};

export type CustomerTestStats = {
  tested: number;
  wouldBuy: number;
  maybe: number;
  wouldNot: number;
  averageInterest: number;
  currency: string;
  typicalPrice: number | null;
  priceLow: number | null;
  priceHigh: number | null;
};

export type Day1StressRound = {
  round: number;
  label: string;
  focus: string;
  wouldBuy: number;
  maybe: number;
  wouldNot: number;
  averageInterest: number;
  typicalPrice: number | null;
  deltaBuyers: number;
  insight: string;
};

export type SimulatedMarketDay = {
  day: number;
  title: string;
  subtitle: string;
  passesRun: number;
  wouldBuy: number;
  maybe: number;
  wouldNot: number;
  averageInterest: number;
  typicalPrice: number | null;
  retentionRatePct: number | null;
  keySignal: string;
};

export type SimulationDepthReport = {
  tier: SubscriptionTierId;
  depthLabel: string;
  daysSimulated: number;
  day1Passes: number;
  isPremiumMultiDay: boolean;
  day1Rounds: Day1StressRound[];
  days: SimulatedMarketDay[];
  convergenceDeltaPct: number;
  day3RetentionPct: number | null;
  verdict: string;
};

export type CustomerTestOutput = Omit<ModelDoveReply, 'cards'> & {
  cards: EnrichedDoveCard[];
  stats: CustomerTestStats;
  topPositiveFeedback: string[];
  topReasonsNotToBuy: string[];
  personas: PersonaResult[];
  simulationDepth: SimulationDepthReport;
};

export type MarketSimulationResult = {
  stats: CustomerTestStats;
  topPositiveFeedback: string[];
  topReasonsNotToBuy: string[];
  personas: PersonaResult[];
  simulationDepth: SimulationDepthReport;
};

const FIRST_NAMES = [
  'Liam',
  'Emma',
  'Noah',
  'Olivia',
  'Mateo',
  'Sofia',
  'Kenji',
  'Mei',
  'Arjun',
  'Priya',
  'Lucas',
  'Clara',
  'Daniel',
  'Hannah',
  'Benjamin',
  'Lydia',
  'Patrick',
  'Faith',
  'Samuel',
  'Miriam',
  'Amina',
  'Kofi',
  'Zainab',
  'Tunde',
  'Wanjiku',
  'Brian',
  'Elena',
  'Marcus',
  'Chloe',
  'Ethan',
  'Tariq',
  'Nadia',
  'Hassan',
  'Rachel',
  'Isaac',
  'Fatima',
  'Yusuf',
  'Zoe',
  'Victor',
  'Grace',
  'Gabriel',
  'Camila',
  'Hugo',
  'Amara',
  'Soren',
  'Freya',
  'Rohan',
  'Ananya',
  'Diego',
  'Lucia',
];

const LAST_NAMES = [
  'Miller',
  'Brooks',
  'Garcia',
  'Silva',
  'Tanaka',
  'Kim',
  'Patel',
  'Sharma',
  'Chen',
  'Lim',
  'Rossi',
  'Weber',
  'Dubois',
  'Bennett',
  'Hughes',
  'Novak',
  'Kowalski',
  'Santos',
  'Al-Mansoor',
  'Khoury',
  'Okafor',
  'Mensah',
  'Kamau',
  'Ndlovu',
  'Adeyemi',
  'Diallo',
  'Haddad',
  'Farouk',
  'Nakamura',
  'Park',
  'Lindqvist',
  'Jensen',
  'Moreau',
  'Costa',
  'Fernandez',
  'Wright',
  'Campbell',
  'Murphy',
  'Nguyen',
  'Tran',
];

const ROLES = [
  'Primary school teacher',
  'University student',
  'Small grocery shop owner',
  'Registered nurse',
  'Software developer',
  'Civil engineer',
  'Accountant',
  'Market trader',
  'Café owner',
  'Freelance graphic designer',
  'Logistics coordinator',
  'Human resources officer',
  'Commercial farmer',
  'Pharmacist',
  'Operations manager',
  'Electrician',
  'Stay-at-home parent',
  'Marketing consultant',
  'Retired civil servant',
  'Bank teller',
];

const INCOMES = ['Low', 'Modest', 'Middle', 'Upper-middle', 'High'] as const;

const LOCATIONS = [
  'New York, USA',
  'San Francisco, USA',
  'Austin, USA',
  'London, UK',
  'Toronto, Canada',
  'Berlin, Germany',
  'Paris, France',
  'Tokyo, Japan',
  'Seoul, South Korea',
  'Singapore',
  'Dubai, UAE',
  'Sydney, Australia',
  'São Paulo, Brazil',
  'Nairobi, Kenya',
  'Johannesburg, South Africa',
  'Lagos, Nigeria',
  'Accra, Ghana',
  'Bangalore, India',
  'Melbourne, Australia',
  'Madrid, Spain',
];

const CONTEXTS = [
  'Watches monthly expenses closely and compares prices before buying.',
  'Prefers convenient, time-saving solutions even at a modest premium.',
  'Buys mostly on recommendations from trusted friends and colleagues.',
  'Skeptical of subscription commitments unless value is obvious in week one.',
  'Values reliable quality and clear local customer support.',
  'Shops primarily on mobile and expects quick, simple ordering.',
  'Often buys gifts or practical upgrades for family members.',
  'Prioritizes durability and long-term savings over flashy branding.',
  'Early adopter who enjoys trying fresh local and independent brands.',
  'Busy schedule; only tries new products that fit easily into daily routines.',
];

/** Deterministic set of 100 diverse customer personas. */
export const PERSONAS: PersonaProfile[] = Array.from({ length: 100 }, (_, index) => {
  const id = index + 1;
  const first = FIRST_NAMES[(index * 7 + 3) % FIRST_NAMES.length];
  const last = LAST_NAMES[(index * 11 + 5) % LAST_NAMES.length];
  const age = 19 + ((index * 13 + 7) % 49);
  const role = ROLES[index % ROLES.length];
  const income = INCOMES[(index * 3 + Math.floor(index / 10)) % INCOMES.length];
  const location = LOCATIONS[(index * 5 + Math.floor(index / 20)) % LOCATIONS.length];
  const context = CONTEXTS[(index * 3 + Math.floor(index / 10)) % CONTEXTS.length];
  return {
    id,
    name: `${first} ${last}`,
    age,
    role,
    income,
    location,
    context,
  };
});

const personaReactionSchema = z.object({
  id: z.number().int(),
  interest: z.number().int().min(1).max(5),
  wouldBuy: z.enum(['yes', 'maybe', 'no']),
  maxPrice: z.number().min(0).nullable(),
  liked: z.string().trim().min(1).max(240),
  objection: z.string().trim().min(1).max(240),
});

const CUSTOMER_TEST_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const BATCH_SIZE = 25;
const MAX_CATALOG_CHARS = 2000;

export const customerBatchSchema = z.object({
  currency: z.string().trim().min(1).max(10),
  results: z.array(personaReactionSchema).min(1).max(BATCH_SIZE),
});

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)));
  return Math.round(sorted[index] * 100) / 100;
}

function computeStats(personas: PersonaResult[], currency: string): CustomerTestStats {
  const tested = personas.length;
  let wouldBuy = 0;
  let maybe = 0;
  let wouldNot = 0;
  let interestSum = 0;
  const prices: number[] = [];

  for (const persona of personas) {
    interestSum += persona.interest;
    if (persona.wouldBuy === 'yes') wouldBuy += 1;
    else if (persona.wouldBuy === 'maybe') maybe += 1;
    else wouldNot += 1;

    if (persona.maxPrice !== null && persona.maxPrice > 0 && persona.wouldBuy !== 'no') {
      prices.push(persona.maxPrice);
    }
  }

  prices.sort((a, b) => a - b);

  return {
    tested,
    wouldBuy,
    maybe,
    wouldNot,
    averageInterest: tested > 0 ? Math.round((interestSum / tested) * 10) / 10 : 0,
    currency: currency || 'USD',
    typicalPrice: percentile(prices, 0.5),
    priceLow: percentile(prices, 0.25),
    priceHigh: percentile(prices, 0.75),
  };
}

function summarizeHighlights(personas: PersonaResult[]): {
  topPositiveFeedback: string[];
  topReasonsNotToBuy: string[];
} {
  const positiveMap = new Map<string, { text: string; count: number }>();
  const objectionMap = new Map<string, { text: string; count: number }>();

  for (const p of personas) {
    if (p.wouldBuy !== 'no' && p.liked.trim()) {
      const key = p.liked
        .trim()
        .toLowerCase()
        .replace(/[.!]+$/, '');
      const existing = positiveMap.get(key);
      if (existing) existing.count += 1;
      else positiveMap.set(key, { text: p.liked.trim(), count: 1 });
    }
    if (p.wouldBuy !== 'yes' && p.objection.trim() && !/^none\.?$/i.test(p.objection.trim())) {
      const key = p.objection
        .trim()
        .toLowerCase()
        .replace(/[.!]+$/, '');
      const existing = objectionMap.get(key);
      if (existing) existing.count += 1;
      else objectionMap.set(key, { text: p.objection.trim(), count: 1 });
    }
  }

  const formatRanked = (map: Map<string, { text: string; count: number }>, limit: number) =>
    [...map.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, limit)
      .map((entry) => (entry.count > 1 ? `${entry.text} (${entry.count} buyers)` : entry.text));

  return {
    topPositiveFeedback: formatRanked(positiveMap, 5),
    topReasonsNotToBuy: formatRanked(objectionMap, 5),
  };
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

const PRICE_OBJECTION_RE = /\b(price|cost|expensive|steep|budget|afford|cheap|fee|monthly|high)\b/i;
const TRUST_OBJECTION_RE =
  /\b(trust|trial|sample|proof|review|clarity|unclear|delivery|schedule|quality|guarantee)\b/i;

export function getSimulationTierProfile(tier: SubscriptionTierId): {
  tier: SubscriptionTierId;
  depthLabel: string;
  daysSimulated: number;
  day1Passes: number;
  isPremiumMultiDay: boolean;
} {
  switch (normalizeTier(tier)) {
    case 'free':
      return {
        tier: 'free',
        depthLabel: '1-Day Quick Pulse (1 Pass)',
        daysSimulated: 1,
        day1Passes: 1,
        isPremiumMultiDay: false,
      };
    case 'mid':
      return {
        tier: 'mid',
        depthLabel: '1-Day · Day 1 Tested 2×',
        daysSimulated: 1,
        day1Passes: 2,
        isPremiumMultiDay: false,
      };
    case 'plus':
      return {
        tier: 'plus',
        depthLabel: '3-Day Premium · Day 1 Tested 3×',
        daysSimulated: 3,
        day1Passes: 3,
        isPremiumMultiDay: true,
      };
    case 'ultra':
    default:
      return {
        tier: 'ultra',
        depthLabel: '3-Day Ultra Deep · Day 1 Tested 5×',
        daysSimulated: 3,
        day1Passes: 5,
        isPremiumMultiDay: true,
      };
  }
}

function buildSimulationDepth(
  tier: SubscriptionTierId,
  basePersonas: PersonaResult[],
  baseStats: CustomerTestStats,
  currency: string,
): SimulationDepthReport {
  const profile = getSimulationTierProfile(tier);
  type SimState = {
    source: PersonaResult;
    wouldBuy: 'yes' | 'maybe' | 'no';
    interest: number;
    maxPrice: number | null;
  };

  let state: SimState[] = basePersonas.map((p) => ({
    source: p,
    wouldBuy: p.wouldBuy,
    interest: p.interest,
    maxPrice: p.maxPrice,
  }));

  const snap = (items: SimState[]) => {
    const projected: PersonaResult[] = items.map((s) => ({
      ...s.source,
      wouldBuy: s.wouldBuy,
      interest: s.interest,
      maxPrice: s.maxPrice,
    }));
    return computeStats(projected, currency);
  };

  const day1Rounds: Day1StressRound[] = [
    {
      round: 1,
      label: 'Round 1 · Cold Launch',
      focus: 'First-impression demand across 100 personas',
      wouldBuy: baseStats.wouldBuy,
      maybe: baseStats.maybe,
      wouldNot: baseStats.wouldNot,
      averageInterest: baseStats.averageInterest,
      typicalPrice: baseStats.typicalPrice,
      deltaBuyers: 0,
      insight: `${baseStats.wouldBuy}% immediate buyers on cold launch (${baseStats.maybe}% undecided).`,
    },
  ];

  // Round 2 (Mid, Plus, Ultra): Re-test Day 1 under price & budget shock
  if (profile.day1Passes >= 2) {
    const prevBuy = state.filter((s) => s.wouldBuy === 'yes').length;
    state = state.map((s) => {
      const priceSensitive =
        s.source.income === 'Low' ||
        s.source.income === 'Modest' ||
        PRICE_OBJECTION_RE.test(s.source.objection) ||
        /Watches monthly expenses|Skeptical of subscription/i.test(s.source.context);
      if (s.wouldBuy === 'yes' && priceSensitive && s.interest <= 4) {
        return {
          ...s,
          wouldBuy: 'maybe',
          interest: Math.max(2, s.interest - 1),
          maxPrice: s.maxPrice ? Math.round(s.maxPrice * 0.92 * 100) / 100 : s.maxPrice,
        };
      }
      if (s.wouldBuy === 'maybe' && priceSensitive && s.interest <= 2) {
        return { ...s, wouldBuy: 'no', interest: 1 };
      }
      return s;
    });
    const r2 = snap(state);
    const delta = r2.wouldBuy - prevBuy;
    day1Rounds.push({
      round: 2,
      label: 'Round 2 · Price & Budget Shock',
      focus: 'Re-testing Day 1 against Low/Modest budget scrutiny',
      wouldBuy: r2.wouldBuy,
      maybe: r2.maybe,
      wouldNot: r2.wouldNot,
      averageInterest: r2.averageInterest,
      typicalPrice: r2.typicalPrice,
      deltaBuyers: delta,
      insight:
        delta < 0
          ? `${Math.abs(delta)} price-sensitive buyers paused when pressed on monthly budget.`
          : 'Core buyers held firm under budget scrutiny with minimal drop-off.',
    });
  }

  // Round 3 (Plus, Ultra): Re-test Day 1 after addressing top practical objection / trial clarity
  if (profile.day1Passes >= 3) {
    const prevBuy = state.filter((s) => s.wouldBuy === 'yes').length;
    state = state.map((s) => {
      const recoverable =
        s.wouldBuy === 'maybe' &&
        (s.interest >= 3 || TRUST_OBJECTION_RE.test(s.source.objection)) &&
        s.source.income !== 'Low';
      if (recoverable) {
        return {
          ...s,
          wouldBuy: 'yes',
          interest: Math.min(5, s.interest + 1),
        };
      }
      return s;
    });
    const r3 = snap(state);
    const delta = r3.wouldBuy - prevBuy;
    day1Rounds.push({
      round: 3,
      label: 'Round 3 · Objection Rebuttal Re-Test',
      focus: 'Re-testing Day 1 with clear delivery, trial option & trust proof',
      wouldBuy: r3.wouldBuy,
      maybe: r3.maybe,
      wouldNot: r3.wouldNot,
      averageInterest: r3.averageInterest,
      typicalPrice: r3.typicalPrice,
      deltaBuyers: delta,
      insight:
        delta > 0
          ? `Clarifying trial terms & delivery recovered +${delta} undecided buyers.`
          : 'Objections remain rooted in core pricing rather than trust.',
    });
  }

  // Round 4 (Ultra): Re-test Day 1 under Competitor Counter-Move
  if (profile.day1Passes >= 4) {
    const prevBuy = state.filter((s) => s.wouldBuy === 'yes').length;
    state = state.map((s) => {
      const switchRisk =
        s.wouldBuy === 'yes' &&
        (s.source.income === 'Middle' || s.source.income === 'Upper-middle') &&
        /compares prices|durability and long-term savings/i.test(s.source.context) &&
        s.interest <= 4;
      if (switchRisk) {
        return { ...s, wouldBuy: 'maybe', interest: Math.max(3, s.interest - 1) };
      }
      return s;
    });
    const r4 = snap(state);
    const delta = r4.wouldBuy - prevBuy;
    day1Rounds.push({
      round: 4,
      label: 'Round 4 · Competitor Counter-Move',
      focus: 'Re-testing Day 1 when incumbents discount by 15%',
      wouldBuy: r4.wouldBuy,
      maybe: r4.maybe,
      wouldNot: r4.wouldNot,
      averageInterest: r4.averageInterest,
      typicalPrice: r4.typicalPrice,
      deltaBuyers: delta,
      insight:
        delta < 0
          ? `${Math.abs(delta)} comparison-shoppers wavered under an incumbent discount shock.`
          : 'Differentiation defended Day 1 buyers against competitor discounting.',
    });
  }

  // Round 5 (Ultra): Converged Day 1 Launch Equilibrium
  if (profile.day1Passes >= 5) {
    const prevBuy = state.filter((s) => s.wouldBuy === 'yes').length;
    state = state.map((s) => {
      if (
        s.wouldBuy === 'maybe' &&
        s.interest >= 3 &&
        /convenient|Early adopter|trusted friends|local/i.test(s.source.context)
      ) {
        return { ...s, wouldBuy: 'yes', interest: Math.min(5, s.interest + 1) };
      }
      return s;
    });
    const r5 = snap(state);
    const delta = r5.wouldBuy - prevBuy;
    day1Rounds.push({
      round: 5,
      label: 'Round 5 · Converged Day 1 Offer',
      focus: '5th Day-1 stress pass locking equilibrium launch conversion',
      wouldBuy: r5.wouldBuy,
      maybe: r5.maybe,
      wouldNot: r5.wouldNot,
      averageInterest: r5.averageInterest,
      typicalPrice: r5.typicalPrice,
      deltaBuyers: delta,
      insight: `Converged Day 1 equilibrium settles at ${r5.wouldBuy}% buy intent across ${r5.tested} buyers.`,
    });
  }

  const finalDay1 = day1Rounds[day1Rounds.length - 1];
  const day1EndStats = snap(state);
  const convergenceDeltaPct = finalDay1.wouldBuy - baseStats.wouldBuy;

  const days: SimulatedMarketDay[] = [
    {
      day: 1,
      title: 'Day 1 · Launch Day',
      subtitle:
        profile.day1Passes > 1
          ? `Tested ${profile.day1Passes}× over & over (${convergenceDeltaPct >= 0 ? `+${convergenceDeltaPct}` : convergenceDeltaPct} net buyers)`
          : 'Single cold-launch pass',
      passesRun: profile.day1Passes,
      wouldBuy: day1EndStats.wouldBuy,
      maybe: day1EndStats.maybe,
      wouldNot: day1EndStats.wouldNot,
      averageInterest: day1EndStats.averageInterest,
      typicalPrice: day1EndStats.typicalPrice,
      retentionRatePct: null,
      keySignal: finalDay1.insight,
    },
  ];

  let day3RetentionPct: number | null = null;

  if (profile.daysSimulated >= 3) {
    // Day 2: Word-of-Mouth & Social Proof Wave
    const day1Share = day1EndStats.wouldBuy / Math.max(1, day1EndStats.tested);
    let day2State = state.map((s) => {
      const socialBuyer = /trusted friends|Early adopter|gifts/i.test(s.source.context);
      if (day1Share >= 0.35 && s.wouldBuy === 'maybe' && (socialBuyer || s.interest >= 3)) {
        return { ...s, wouldBuy: 'yes' as const, interest: Math.min(5, s.interest + 1) };
      }
      if (day1Share < 0.25 && s.wouldBuy === 'maybe' && s.interest <= 2) {
        return { ...s, wouldBuy: 'no' as const, interest: 1 };
      }
      return s;
    });
    const d2 = snap(day2State);
    const d2Delta = d2.wouldBuy - day1EndStats.wouldBuy;
    days.push({
      day: 2,
      title: 'Day 2 · Word-of-Mouth Wave',
      subtitle: 'Referral momentum & undecided buyer conversion',
      passesRun: 1,
      wouldBuy: d2.wouldBuy,
      maybe: d2.maybe,
      wouldNot: d2.wouldNot,
      averageInterest: d2.averageInterest,
      typicalPrice: d2.typicalPrice,
      retentionRatePct: null,
      keySignal:
        d2Delta > 0
          ? `Day 1 buyers generated +${d2Delta} social-proof conversions on Day 2.`
          : d2Delta < 0
            ? `Skeptical chatter cooled ${Math.abs(d2Delta)} fence-sitters on Day 2.`
            : 'Day 2 social buzz held Day 1 conversion steady.',
    });

    // Day 3: Repeat Demand, Retention & Churn Stress-Test
    const day3State = day2State.map((s) => {
      if (s.wouldBuy === 'yes') {
        const churnRisk =
          (/Skeptical of subscription|Watches monthly expenses/i.test(s.source.context) &&
            s.interest <= 4) ||
          (s.source.income === 'Low' && PRICE_OBJECTION_RE.test(s.source.objection));
        if (churnRisk) {
          return { ...s, wouldBuy: 'maybe' as const, interest: Math.max(3, s.interest - 1) };
        }
      }
      return s;
    });
    const d3 = snap(day3State);
    day3RetentionPct =
      d2.wouldBuy > 0
        ? Math.min(98, Math.max(35, Math.round((d3.wouldBuy / d2.wouldBuy) * 100)))
        : 0;
    days.push({
      day: 3,
      title: 'Day 3 · Retention & Repeat Test',
      subtitle: '30-day repeat demand & churn durability',
      passesRun: 1,
      wouldBuy: d3.wouldBuy,
      maybe: d3.maybe,
      wouldNot: d3.wouldNot,
      averageInterest: d3.averageInterest,
      typicalPrice: d3.typicalPrice,
      retentionRatePct: day3RetentionPct,
      keySignal: `${day3RetentionPct}% of Day 2 buyers stayed committed through Day 3 churn stress-testing.`,
    });
  }

  const finalDay = days[days.length - 1];
  const buyPct = Math.round((finalDay.wouldBuy / Math.max(1, baseStats.tested)) * 100);
  const verdict =
    profile.daysSimulated >= 3
      ? buyPct >= 50
        ? `Strong 3-day validation (${buyPct}% final buy intent, ${day3RetentionPct ?? 0}% Day-3 retention). Ready to launch.`
        : buyPct >= 30
          ? `Promising traction (${buyPct}% final buy intent, ${day3RetentionPct ?? 0}% Day-3 retention) — tighten pricing & starter offer before scaling.`
          : `Fragile 3-day demand (${buyPct}% buy intent) — pivot positioning or lower entry price before launch.`
      : profile.day1Passes >= 2
        ? `Day 1 survived ${profile.day1Passes}× stress-testing at ${buyPct}% buy intent. Upgrade to Plus/Ultra for full 3-day retention simulation.`
        : `1-Day Quick Pulse shows ${buyPct}% initial buy intent. Upgrade to Mid/Plus/Ultra for repeated Day-1 & 3-day deep simulation.`;

  return {
    tier: profile.tier,
    depthLabel: profile.depthLabel,
    daysSimulated: profile.daysSimulated,
    day1Passes: profile.day1Passes,
    isPremiumMultiDay: profile.isPremiumMultiDay,
    day1Rounds,
    days,
    convergenceDeltaPct,
    day3RetentionPct,
    verdict,
  };
}

export async function simulateMarketPersonas(options: {
  ai: AiClient;
  pitch: string;
  catalog?: string;
  targetMarket?: string;
  currency?: string;
  tier?: SubscriptionTierId;
  userId?: string;
  cache?: AiCache;
  costTracker?: CostTracker;
}): Promise<MarketSimulationResult> {
  const {
    ai,
    pitch,
    catalog,
    targetMarket,
    currency,
    tier = 'ultra',
    userId,
    cache,
    costTracker,
  } = options;

  const trimmedPitch = pitch.trim();
  const trimmedCatalog = catalog?.trim().slice(0, MAX_CATALOG_CHARS) || undefined;
  const trimmedTargetMarket = targetMarket?.trim().slice(0, 120) || undefined;
  const normalizedRequestedCurrency = currency?.trim().toUpperCase().slice(0, 10) || undefined;
  const normalizedTier = normalizeTier(tier);
  // Hybrid Market Test routing: run persona batches on medium (low on Free trial)
  // to cut per-test API cost by ~85% while keeping executive synthesis sharp.
  const batchComplexity = normalizedTier === 'free' ? 'low' : 'medium';
  const cacheKey = JSON.stringify({
    pitch: trimmedPitch.toLowerCase(),
    catalog: trimmedCatalog?.toLowerCase() ?? '',
    targetMarket: trimmedTargetMarket?.toLowerCase() ?? '',
    currency: normalizedRequestedCurrency ?? '',
    tier: normalizedTier,
  });

  if (cache) {
    const cached = await cache.get<MarketSimulationResult>('market_simulation', cacheKey);
    if (cached) {
      await costTracker?.recordUsage({
        userId,
        task: 'customer_test',
        model: 'cache',
        slotName: 'cache',
        promptTokens: 0,
        completionTokens: 0,
        cached: true,
      });
      return cached;
    }
  }

  const localizedPersonas: PersonaProfile[] = trimmedTargetMarket
    ? PERSONAS.map((p, idx) => (idx % 2 === 0 ? { ...p, location: trimmedTargetMarket } : p))
    : PERSONAS;

  const batches: PersonaProfile[][] = [];
  for (let start = 0; start < localizedPersonas.length; start += BATCH_SIZE) {
    batches.push(localizedPersonas.slice(start, start + BATCH_SIZE));
  }

  const batchOutputs = await runWithConcurrency(batches, 4, async (batch) => {
    const batchNumber = Math.floor((batch[0].id - 1) / BATCH_SIZE) + 1;
    return ai.generateObject({
      name: `customer_batch_${batchNumber}`,
      schema: customerBatchSchema,
      maxTokens: 2200,
      meta: {
        task: 'customer_test_batch',
        activity: 'customer_test_batch',
        complexity: batchComplexity,
        tier: normalizedTier,
        userId,
      },
      messages: [
        { role: 'system', content: DOVE_CUSTOMER_BATCH_PROMPT },
        {
          role: 'user',
          content: JSON.stringify({
            pitch: trimmedPitch,
            ...(trimmedCatalog ? { catalog: trimmedCatalog } : {}),
            ...(trimmedTargetMarket ? { targetMarket: trimmedTargetMarket } : {}),
            ...(normalizedRequestedCurrency ? { currency: normalizedRequestedCurrency } : {}),
            personas: batch,
          }),
        },
      ],
    });
  });

  const currencyCounts = new Map<string, number>();
  const personas: PersonaResult[] = [];

  batches.forEach((batch, batchIndex) => {
    const output = batchOutputs[batchIndex];
    const curr = normalizedRequestedCurrency || output.currency.trim().toUpperCase() || 'USD';
    currencyCounts.set(curr, (currencyCounts.get(curr) ?? 0) + 1);

    const byId = new Map(output.results.map((item) => [item.id, item]));
    batch.forEach((profile, offset) => {
      const match = byId.get(profile.id) ?? output.results[offset] ?? output.results[0];
      personas.push({
        ...profile,
        interest: match.interest,
        wouldBuy: match.wouldBuy,
        maxPrice: match.maxPrice,
        liked: match.liked,
        objection: match.objection,
      });
    });
  });

  let primaryCurrency = 'USD';
  let topCount = -1;
  for (const [curr, count] of currencyCounts) {
    if (count > topCount) {
      topCount = count;
      primaryCurrency = curr;
    }
  }

  const stats = computeStats(personas, primaryCurrency);
  const { topPositiveFeedback, topReasonsNotToBuy } = summarizeHighlights(personas);
  const simulationDepth = buildSimulationDepth(normalizedTier, personas, stats, primaryCurrency);
  const result: MarketSimulationResult = {
    stats,
    topPositiveFeedback,
    topReasonsNotToBuy,
    personas,
    simulationDepth,
  };

  if (cache) {
    await cache.set('market_simulation', cacheKey, result, CUSTOMER_TEST_CACHE_TTL_MS);
  }

  return result;
}

export async function runCustomerTest(options: {
  ai: AiClient;
  pitch: string;
  catalog?: string;
  targetMarket?: string;
  currency?: string;
  videoLookup: VideoLookup;
  tier?: SubscriptionTierId;
  userId?: string;
  cache?: AiCache;
  costTracker?: CostTracker;
}): Promise<CustomerTestOutput> {
  const {
    ai,
    pitch,
    catalog,
    targetMarket,
    currency,
    videoLookup,
    tier = 'ultra',
    userId,
    cache,
    costTracker,
  } = options;

  const normalizedTier = normalizeTier(tier);
  const trimmedPitch = pitch.trim();
  const trimmedCatalog = catalog?.trim().slice(0, MAX_CATALOG_CHARS) || undefined;
  const trimmedTargetMarket = targetMarket?.trim().slice(0, 120) || undefined;
  const normalizedRequestedCurrency = currency?.trim().toUpperCase().slice(0, 10) || undefined;
  const cacheKey = JSON.stringify({
    pitch: trimmedPitch.toLowerCase(),
    catalog: trimmedCatalog?.toLowerCase() ?? '',
    targetMarket: trimmedTargetMarket?.toLowerCase() ?? '',
    currency: normalizedRequestedCurrency ?? '',
    tier: normalizedTier,
  });

  if (cache) {
    const cached = await cache.get<CustomerTestOutput>('customer_test', cacheKey);
    if (cached) {
      await costTracker?.recordUsage({
        userId,
        task: 'customer_test',
        model: 'cache',
        slotName: 'cache',
        promptTokens: 0,
        completionTokens: 0,
        cached: true,
      });
      return cached;
    }
  }

  const simulation = await simulateMarketPersonas({
    ai,
    pitch: trimmedPitch,
    catalog: trimmedCatalog,
    targetMarket: trimmedTargetMarket,
    currency: normalizedRequestedCurrency,
    tier,
    userId,
    cache,
    costTracker,
  });
  const { stats, topPositiveFeedback, topReasonsNotToBuy, personas, simulationDepth } = simulation;

  const sampleLikes = personas
    .filter((p) => p.wouldBuy === 'yes')
    .slice(0, 8)
    .map((p) => `${p.role} (${p.location}): ${p.liked}`);
  const sampleObjections = personas
    .filter((p) => p.wouldBuy !== 'yes')
    .slice(0, 10)
    .map((p) => `${p.role} (${p.income}, ${p.location}): ${p.objection}`);

  const summaryComplexity =
    normalizedTier === 'ultra' || normalizedTier === 'plus'
      ? 'high'
      : normalizedTier === 'mid'
        ? 'medium'
        : 'low';
  const rawSummary = await ai.generateObject({
    name: 'customer_test_summary',
    schema: modelDoveReplySchema,
    maxTokens: 650,
    meta: {
      task: 'customer_test_summary',
      activity: 'customer_test_summary',
      complexity: summaryComplexity,
      tier: normalizedTier,
      userId,
    },
    messages: [
      { role: 'system', content: DOVE_CUSTOMER_SUMMARY_PROMPT },
      {
        role: 'user',
        content: JSON.stringify({
          pitch: trimmedPitch,
          ...(trimmedCatalog ? { catalog: trimmedCatalog } : {}),
          stats,
          simulationDepth: {
            depthLabel: simulationDepth.depthLabel,
            daysSimulated: simulationDepth.daysSimulated,
            day1Passes: simulationDepth.day1Passes,
            convergenceDeltaPct: simulationDepth.convergenceDeltaPct,
            day3RetentionPct: simulationDepth.day3RetentionPct,
            verdict: simulationDepth.verdict,
          },
          sampleLikes,
          sampleObjections,
        }),
      },
    ],
  });

  const summary = normalizeDoveReply(rawSummary);
  const cards = await enrichDoveCards(summary.cards, videoLookup);

  const output: CustomerTestOutput = {
    bubble_mood: summary.bubble_mood,
    cards,
    quick_replies: summary.quick_replies,
    stats,
    topPositiveFeedback,
    topReasonsNotToBuy,
    personas,
    simulationDepth,
  };

  if (cache) {
    await cache.set('customer_test', cacheKey, output, CUSTOMER_TEST_CACHE_TTL_MS);
  }

  return output;
}

export async function interviewSimulatedPersona(options: {
  ai: AiClient | null;
  pitch?: string;
  question: string;
  persona: {
    name: string;
    age: number;
    role: string;
    income?: string;
    location: string;
    wouldBuy: 'yes' | 'maybe' | 'no';
    interest: number;
    maxPrice: number | null;
    currency?: string;
    liked: string;
    objection: string;
  };
  history?: Array<{ role: 'user' | 'buyer'; text: string }>;
  tier?: SubscriptionTierId;
  userId?: string;
}): Promise<{
  personaName: string;
  reply: string;
  followUpSuggestions: string[];
  mode: 'ai' | 'grounded';
}> {
  const { ai, pitch, question, persona, history = [], tier = 'free', userId } = options;
  const firstName = persona.name.split(/\s+/)[0] || persona.name;
  const priceTag =
    persona.maxPrice !== null
      ? `${persona.currency || 'USD'} ${persona.maxPrice}`
      : 'no budget allocated right now';

  const followUpSuggestions = [
    'What did you try last time?',
    'What would make you pay today?',
    'What feels risky or missing?',
  ];

  if (ai) {
    try {
      const systemPrompt = `You are role-playing a single simulated customer in a 1-on-1 Mom Test interview.
Persona: ${persona.name}, age ${persona.age}, ${persona.role} in ${persona.location} (${persona.income ?? 'Middle'} class).
Your prior verdict on "${pitch ?? 'the offer'}": wouldBuy=${persona.wouldBuy}, interest=${persona.interest}/5, maxPrice=${priceTag}.
What resonated: "${persona.liked}"
Main objection: "${persona.objection}"

Rules (The Mom Test):
- Speak naturally in first person ("I...") in 2 to 4 crisp plain-text sentences (no markdown).
- Be brutally honest, never flattering. Ground your answer in your real-world schedule, current workaround, budget (${priceTag}), and exact objection ("${persona.objection}").
- Never say "as an AI" or break character.`;

      const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
        { role: 'system', content: systemPrompt },
        ...history.slice(-6).map((m) => ({
          role: (m.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
          content: m.text,
        })),
        { role: 'user', content: question },
      ];

      const res = await ai.chat({
        messages,
        maxTokens: 240,
        meta: {
          task: 'customer_interview',
          activity: 'customer_interview',
          complexity: 'low',
          tier: normalizeTier(tier),
          userId,
        },
      });

      const cleanReply = (res.message.content || '').replace(/\*\*/g, '').trim();
      if (cleanReply) {
        return {
          personaName: persona.name,
          reply: cleanReply,
          followUpSuggestions,
          mode: 'ai',
        };
      }
    } catch {
      // Fall through cleanly to grounded persona synthesis when provider quota/network is unavailable.
    }
  }

  const qLower = question.toLowerCase();
  let reply: string;
  if (/last time|currently|today|workaround|already|instead/.test(qLower)) {
    reply = `Honestly, as a ${persona.role} in ${persona.location}, I usually patch this together with free notes or WhatsApp reminders rather than paying for another tool. "${persona.liked}" caught my eye, but ${persona.objection.charAt(0).toLowerCase() + persona.objection.slice(1)}`;
  } else if (/price|pay|cost|worth|budget|money|buy/.test(qLower)) {
    reply =
      persona.wouldBuy === 'yes'
        ? `At ${priceTag}, I'd test it for a month if it saves me real time right away—especially because ${persona.liked.charAt(0).toLowerCase() + persona.liked.slice(1)} If the price jumps above that without proving results in week one, I'd cancel.`
        : `Right now my ceiling is ${priceTag}, and ${persona.objection.charAt(0).toLowerCase() + persona.objection.slice(1)} Show me one concrete result before asking me to subscribe.`;
  } else {
    reply = `Speaking candidly (${firstName}, ${persona.role}): I appreciated that ${persona.liked.charAt(0).toLowerCase() + persona.liked.slice(1)} Still, my honest blocker is: ${persona.objection} Solve that friction clearly and my ${persona.interest}/5 interest moves up fast.`;
  }

  return {
    personaName: persona.name,
    reply,
    followUpSuggestions,
    mode: 'grounded',
  };
}
