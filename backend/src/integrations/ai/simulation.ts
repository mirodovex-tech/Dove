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

export type CustomerTestOutput = Omit<ModelDoveReply, 'cards'> & {
  cards: EnrichedDoveCard[];
  stats: CustomerTestStats;
  topPositiveFeedback: string[];
  topReasonsNotToBuy: string[];
  personas: PersonaResult[];
};

export type MarketSimulationResult = {
  stats: CustomerTestStats;
  topPositiveFeedback: string[];
  topReasonsNotToBuy: string[];
  personas: PersonaResult[];
};

const FIRST_NAMES = [
  'Liam', 'Emma', 'Noah', 'Olivia', 'Mateo', 'Sofia', 'Kenji', 'Mei', 'Arjun', 'Priya',
  'Lucas', 'Clara', 'Daniel', 'Hannah', 'Benjamin', 'Lydia', 'Patrick', 'Faith', 'Samuel', 'Miriam',
  'Amina', 'Kofi', 'Zainab', 'Tunde', 'Wanjiku', 'Brian', 'Elena', 'Marcus', 'Chloe', 'Ethan',
  'Tariq', 'Nadia', 'Hassan', 'Rachel', 'Isaac', 'Fatima', 'Yusuf', 'Zoe', 'Victor', 'Grace',
  'Gabriel', 'Camila', 'Hugo', 'Amara', 'Soren', 'Freya', 'Rohan', 'Ananya', 'Diego', 'Lucia',
];

const LAST_NAMES = [
  'Miller', 'Brooks', 'Garcia', 'Silva', 'Tanaka', 'Kim', 'Patel', 'Sharma', 'Chen', 'Lim',
  'Rossi', 'Weber', 'Dubois', 'Bennett', 'Hughes', 'Novak', 'Kowalski', 'Santos', 'Al-Mansoor', 'Khoury',
  'Okafor', 'Mensah', 'Kamau', 'Ndlovu', 'Adeyemi', 'Diallo', 'Haddad', 'Farouk', 'Nakamura', 'Park',
  'Lindqvist', 'Jensen', 'Moreau', 'Costa', 'Fernandez', 'Wright', 'Campbell', 'Murphy', 'Nguyen', 'Tran',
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
      const key = p.liked.trim().toLowerCase().replace(/[.!]+$/, '');
      const existing = positiveMap.get(key);
      if (existing) existing.count += 1;
      else positiveMap.set(key, { text: p.liked.trim(), count: 1 });
    }
    if (p.wouldBuy !== 'yes' && p.objection.trim() && !/^none\.?$/i.test(p.objection.trim())) {
      const key = p.objection.trim().toLowerCase().replace(/[.!]+$/, '');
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

export async function simulateMarketPersonas(options: {
  ai: AiClient;
  pitch: string;
  catalog?: string;
  tier?: SubscriptionTierId;
  userId?: string;
  cache?: AiCache;
  costTracker?: CostTracker;
}): Promise<MarketSimulationResult> {
  const { ai, pitch, catalog, tier = 'ultra', userId, cache, costTracker } = options;

  const trimmedPitch = pitch.trim();
  const trimmedCatalog = catalog?.trim().slice(0, MAX_CATALOG_CHARS) || undefined;
  const normalizedTier = normalizeTier(tier);
  // Hybrid Market Test routing: run 10 persona batches on medium (low on Free trial)
  // to cut per-test API cost by ~85% while keeping executive synthesis sharp.
  const batchComplexity = normalizedTier === 'free' ? 'low' : 'medium';
  const cacheKey = JSON.stringify({
    pitch: trimmedPitch.toLowerCase(),
    catalog: trimmedCatalog?.toLowerCase() ?? '',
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

  const batches: PersonaProfile[][] = [];
  for (let start = 0; start < PERSONAS.length; start += BATCH_SIZE) {
    batches.push(PERSONAS.slice(start, start + BATCH_SIZE));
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
    const curr = output.currency.trim().toUpperCase() || 'USD';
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
  const result: MarketSimulationResult = {
    stats,
    topPositiveFeedback,
    topReasonsNotToBuy,
    personas,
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
    videoLookup,
    tier = 'ultra',
    userId,
    cache,
    costTracker,
  } = options;

  const normalizedTier = normalizeTier(tier);
  const trimmedPitch = pitch.trim();
  const trimmedCatalog = catalog?.trim().slice(0, MAX_CATALOG_CHARS) || undefined;
  const cacheKey = JSON.stringify({
    pitch: trimmedPitch.toLowerCase(),
    catalog: trimmedCatalog?.toLowerCase() ?? '',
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
    tier,
    userId,
    cache,
    costTracker,
  });
  const { stats, topPositiveFeedback, topReasonsNotToBuy, personas } = simulation;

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
  };

  if (cache) {
    await cache.set('customer_test', cacheKey, output, CUSTOMER_TEST_CACHE_TTL_MS);
  }

  return output;
}
