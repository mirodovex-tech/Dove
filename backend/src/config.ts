import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { expandXkiroFleetSlots, isXkiroEndpoint } from './integrations/ai/fleet.js';
import type { SubscriptionTierId } from './lib/subscriptions.js';

export type AiSlotConfig = {
  slot: number;
  name: string;
  provider: 'openai' | 'anthropic';
  apiKey: string;
  baseUrl: string;
  model: string;
  complexity: 'low' | 'medium' | 'high';
  timeoutMs: number;
  minTier?: SubscriptionTierId;
  activities?: string[];
  supportsTools?: boolean;
  supportsJson?: boolean;
  reasoningHeavy?: boolean;
  priority?: number;
};

const SLOT_PRESETS: Array<Omit<AiSlotConfig, 'apiKey' | 'timeoutMs'>> = [
  {
    slot: 1,
    name: 'groq-fast',
    provider: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.1-8b-instant',
    complexity: 'low',
  },
  {
    slot: 2,
    name: 'gemini-flash-lite',
    provider: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash-lite',
    complexity: 'low',
  },
  {
    slot: 3,
    name: 'openai-mini',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    complexity: 'low',
  },
  {
    slot: 4,
    name: 'openrouter-fast',
    provider: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct',
    complexity: 'low',
  },
  {
    slot: 5,
    name: 'groq-balanced',
    provider: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    complexity: 'medium',
  },
  {
    slot: 6,
    name: 'gemini-flash',
    provider: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    complexity: 'medium',
  },
  {
    slot: 7,
    name: 'deepseek-chat',
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    complexity: 'medium',
  },
  {
    slot: 8,
    name: 'openai-flagship',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4.1',
    complexity: 'high',
  },
  {
    slot: 9,
    name: 'anthropic-claude',
    provider: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-20250514',
    complexity: 'high',
  },
  {
    slot: 10,
    name: 'openrouter-flagship',
    provider: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'anthropic/claude-sonnet-4',
    complexity: 'high',
  },
];

const slotInputSchema = z.object({
  name: z.string().trim().min(1),
  provider: z.enum(['openai', 'anthropic']),
  apiKey: z.string().trim().min(1),
  baseUrl: z.string().url(),
  model: z.string().trim().min(1),
  complexity: z.enum(['low', 'medium', 'high']),
  timeoutMs: z.coerce.number().int().min(1000).max(120_000),
});

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_PATH: z.string().min(1).default('./data/pglite'),
  DATABASE_URL: z.string().trim().min(1).optional(),
  DB_URL: z.string().trim().min(1).optional(),
  STATIC_DIR: z.string().trim().min(1).optional(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters').optional(),
  DATA_ENCRYPTION_KEY: z
    .string()
    .min(32, 'DATA_ENCRYPTION_KEY must be at least 32 characters')
    .optional(),
  ACCESS_TOKEN_TTL: z
    .string()
    .regex(/^\d+[smhd]$/, 'ACCESS_TOKEN_TTL must look like 30s, 15m, 2h or 7d')
    .default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  CORS_ORIGINS: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().trim().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().min(1).optional(),
  GOOGLE_REDIRECT_URI: z.string().url().optional(),
  GOOGLE_CONNECTOR_REDIRECT_URI: z.string().url().optional(),
  GOOGLE_CONNECTOR_SERVICES: z.string().default(''),
  CLERK_SECRET_KEY: z.string().trim().min(1).optional(),
  CLERK_PUBLISHABLE_KEY: z.string().trim().min(1).optional(),
  RESEND_API_KEY: z.string().trim().min(1).optional(),
  RESEND_FROM_EMAIL: z.string().trim().min(1).default('Dove <onboarding@resend.dev>'),
  CLOUDFLARE_R2_PUBLIC_URL: z.string().trim().min(1).optional(),

  // Default / fallback AI provider. Any OpenAI-compatible service works.
  AI_API_KEY: z.string().min(1).optional(),
  AI_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  AI_MODEL: z.string().min(1).default('gpt-4o-mini'),
  AI_ENABLE_FREE_FLEET: z.enum(['true', 'false']).optional(),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(30_000),
  // Budgets that keep a runaway client from spending the whole AI bill.
  AI_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(1000).default(20),
  AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(100_000).default(200),
  // A customer test makes a dozen AI calls, so it has its own, smaller budget.
  AI_SIMULATION_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(5),
  // Global monthly USD spend cap; when reached, router auto-downgrades to cheap/template mode.
  AI_MONTHLY_BUDGET_USD: z.coerce.number().min(0).max(100_000).default(25),
  // Per-user daily token budget (Free 20K, Mid 65K, Plus 100K, Ultra 400K).
  AI_USER_DAILY_TOKEN_LIMIT: z.coerce.number().int().min(1000).max(10_000_000).default(20_000),
  // Response cache TTL in hours for parsing, goal suggestions, and simulations.
  AI_CACHE_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),

  // Optional. With a key, video cards show a real YouTube video; without one
  // they link to a YouTube search for the same query.
  YOUTUBE_API_KEY: z.string().min(1).optional(),

  // Optional Neural Text-to-Speech (Dove Voice).
  // Defaults to built-in free Dove Neural voices ('edge') when no API key is set.
  // Set TTS_PROVIDER=browser to force browser-only speech, or paste a key below.
  TTS_PROVIDER: z
    .enum([
      'auto',
      'edge',
      'browser',
      'voicebox',
      'groq',
      'gemini',
      'openai',
      'elevenlabs',
      'cartesia',
      'speechma',
    ])
    .default('auto'),
  TTS_API_KEY: z.string().min(1).optional(),
  TTS_VOICE: z.string().min(1).optional(),
  TTS_MODEL: z.string().min(1).optional(),
  VOICEBOX_URL: z.string().url().optional(),
  VOICEBOX_API_KEY: z.string().min(1).optional(),
  GROQ_TTS_API_KEY: z.string().min(1).optional(),
  GEMINI_TTS_API_KEY: z.string().min(1).optional(),
  OPENAI_TTS_API_KEY: z.string().min(1).optional(),
  OPENAI_MALE_TTS_API_KEY: z.string().min(1).optional(),
  OPENAI_MALE_TTS_VOICE: z.string().min(1).default('onyx'),
  ELEVENLABS_API_KEY: z.string().min(1).optional(),
  CARTESIA_API_KEY: z.string().min(1).optional(),
  SPEECHMA_API_KEY: z.string().min(1).optional(),

  // AWS project connection (Agent Toolkit / STS identity verification)
  AWS_PROFILE: z.string().trim().min(1).optional(),
  AWS_REGION: z.string().trim().min(1).default('eu-north-1'),

  // PCI-compliant Stripe billing (server-side secret only, never exposed to frontend)
  STRIPE_SECRET_KEY: z.string().trim().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().trim().min(1).optional(),
  STRIPE_PRICE_MID_MONTHLY: z.string().trim().min(1).optional(),
  STRIPE_PRICE_MID_ANNUAL: z.string().trim().min(1).optional(),
  STRIPE_PRICE_PLUS_MONTHLY: z.string().trim().min(1).optional(),
  STRIPE_PRICE_PLUS_ANNUAL: z.string().trim().min(1).optional(),
  STRIPE_PRICE_ULTRA_MONTHLY: z.string().trim().min(1).optional(),
  STRIPE_PRICE_ULTRA_ANNUAL: z.string().trim().min(1).optional(),
  STRIPE_PRICE_BUSINESS_MONTHLY: z.string().trim().min(1).optional(),
  STRIPE_PRICE_BUSINESS_ANNUAL: z.string().trim().min(1).optional(),
  FLUTTERWAVE_SECRET_KEY: z.string().trim().min(1).optional(),
  FLUTTERWAVE_PUBLIC_KEY: z.string().trim().min(1).optional(),
  FLUTTERWAVE_WEBHOOK_HASH: z.string().trim().min(1).optional(),
  FLUTTERWAVE_PLAN_MID_MONTHLY: z.string().trim().min(1).optional(),
  FLUTTERWAVE_PLAN_MID_ANNUAL: z.string().trim().min(1).optional(),
  FLUTTERWAVE_PLAN_PLUS_MONTHLY: z.string().trim().min(1).optional(),
  FLUTTERWAVE_PLAN_PLUS_ANNUAL: z.string().trim().min(1).optional(),
  FLUTTERWAVE_PLAN_ULTRA_MONTHLY: z.string().trim().min(1).optional(),
  FLUTTERWAVE_PLAN_ULTRA_ANNUAL: z.string().trim().min(1).optional(),
  FLUTTERWAVE_PLAN_BUSINESS_MONTHLY: z.string().trim().min(1).optional(),
  FLUTTERWAVE_PLAN_BUSINESS_ANNUAL: z.string().trim().min(1).optional(),
  APP_PUBLIC_URL: z.string().url().optional(),
  ENFORCE_HTTPS: z.enum(['true', 'false']).optional(),
});

export type Config = {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  port: number;
  host: string;
  databasePath: string;
  databaseUrl?: string;
  staticDir?: string;
  jwtSecret: string;
  dataEncryptionKey?: string;
  accessTokenTtl: string;
  refreshTokenTtlDays: number;
  /** `'*'` or a list of allowed browser origins. */
  corsOrigins: string | string[];
  google: { clientId?: string; clientSecret?: string; redirectUri?: string };
  googleConnectors: { redirectUri?: string; services: string[] };
  clerk: {
    secretKey?: string;
    publishableKey?: string;
  };
  resend: {
    apiKey?: string;
    fromEmail: string;
  };
  r2: {
    publicUrl?: string;
  };
  ai: {
    /** Absent when no key is configured; the AI endpoints then return 503. */
    apiKey?: string;
    baseUrl: string;
    model: string;
    timeoutMs: number;
    rateLimitPerMinute: number;
    dailyLimit: number;
    simulationDailyLimit: number;
    monthlyBudgetUsd: number;
    userDailyTokenLimit: number;
    cacheTtlHours: number;
    /** Up to 10 configured AI API slots (+ optional legacy fallback slot). */
    slots: AiSlotConfig[];
  };
  videos: {
    /** Absent when no YouTube key is configured. */
    youtubeApiKey?: string;
  };
  tts: {
    provider:
      | 'edge'
      | 'voicebox'
      | 'groq'
      | 'gemini'
      | 'openai'
      | 'elevenlabs'
      | 'cartesia'
      | 'speechma'
      | null;
    apiKey?: string;
    baseUrl?: string;
    voice?: string;
    model?: string;
    maleOverride?: {
      provider: 'openai';
      apiKey: string;
      voice?: string;
      model?: string;
    };
  };
  aws: {
    profile?: string;
    region: string;
  };
  stripe: {
    secretKey?: string;
    webhookSecret?: string;
    priceIds: {
      midMonthly?: string;
      midAnnual?: string;
      plusMonthly?: string;
      plusAnnual?: string;
      ultraMonthly?: string;
      ultraAnnual?: string;
    };
  };
  flutterwave: {
    secretKey?: string;
    publicKey?: string;
    webhookHash?: string;
    planIds: {
      midMonthly?: string;
      midAnnual?: string;
      plusMonthly?: string;
      plusAnnual?: string;
      ultraMonthly?: string;
      ultraAnnual?: string;
    };
  };
  appPublicUrl?: string;
  enforceHttps: boolean;
};

function loadAiSlots(
  env: Record<string, string | undefined>,
  defaultTimeoutMs: number,
): AiSlotConfig[] {
  const slots: AiSlotConfig[] = [];
  for (const preset of SLOT_PRESETS) {
    const prefix = `AI_SLOT_${preset.slot}_`;
    const apiKey = env[`${prefix}API_KEY`]?.trim();
    if (!apiKey) continue;

    const parsed = slotInputSchema.safeParse({
      name: env[`${prefix}NAME`] || preset.name,
      provider: env[`${prefix}PROVIDER`] || preset.provider,
      apiKey,
      baseUrl: env[`${prefix}BASE_URL`] || preset.baseUrl,
      model: env[`${prefix}MODEL`] || preset.model,
      complexity: env[`${prefix}COMPLEXITY`] || preset.complexity,
      timeoutMs: env[`${prefix}TIMEOUT_MS`] || defaultTimeoutMs,
    });

    if (!parsed.success) {
      const problems = parsed.error.issues.map(
        (issue) => `  - ${prefix}${issue.path.join('.')}: ${issue.message}`,
      );
      throw new Error(`Invalid AI slot #${preset.slot} configuration:\n${problems.join('\n')}`);
    }

    slots.push({
      slot: preset.slot,
      ...parsed.data,
      baseUrl: parsed.data.baseUrl.replace(/\/+$/, ''),
    });
  }
  return slots;
}

/**
 * Reads and validates configuration from environment variables.
 * Throws with a readable list of problems if anything is invalid, so a bad
 * deployment fails immediately instead of at the first request.
 */
export function loadConfig(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {},
): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.') || 'environment'}: ${issue.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
  }

  const data = result.data;

  let jwtSecret = data.JWT_SECRET;
  if (!jwtSecret) {
    jwtSecret = randomBytes(48).toString('hex');
    if (data.NODE_ENV !== 'test' && Object.keys(env).length > 0) {
      console.warn(
        '[config] JWT_SECRET is not set; using an ephemeral secret (Clerk JWT verification works independently).',
      );
    }
  }

  const dataEncryptionKey = data.DATA_ENCRYPTION_KEY;
  if (!dataEncryptionKey && data.NODE_ENV === 'production') {
    console.warn(
      '[config] DATA_ENCRYPTION_KEY is not set; deriving at-rest field encryption key via HKDF from JWT_SECRET.',
    );
  }

  const origins = (data.CORS_ORIGINS ?? '').trim();
  const baseUrl = data.AI_BASE_URL.replace(/\/+$/, '');
  const slots = loadAiSlots(env, data.AI_TIMEOUT_MS);

  const resolveTts = (): Config['tts'] => {
    const candidates: Array<{
      provider: Exclude<NonNullable<Config['tts']['provider']>, 'voicebox' | 'edge'>;
      key?: string;
    }> = [
      { provider: 'groq', key: data.GROQ_TTS_API_KEY },
      { provider: 'gemini', key: data.GEMINI_TTS_API_KEY },
      { provider: 'cartesia', key: data.CARTESIA_API_KEY },
      { provider: 'elevenlabs', key: data.ELEVENLABS_API_KEY },
      { provider: 'openai', key: data.OPENAI_TTS_API_KEY },
      { provider: 'speechma', key: data.SPEECHMA_API_KEY },
    ];

    const voiceboxBaseUrl = (data.VOICEBOX_URL || 'http://127.0.0.1:17493').replace(/\/+$/, '');

    if (data.TTS_PROVIDER === 'browser') {
      return { provider: null, voice: data.TTS_VOICE, model: data.TTS_MODEL };
    }

    if (data.TTS_PROVIDER === 'edge') {
      return {
        provider: 'edge',
        voice: data.TTS_VOICE,
        model: data.TTS_MODEL,
      };
    }

    if (data.TTS_PROVIDER === 'voicebox') {
      return {
        provider: 'voicebox',
        baseUrl: voiceboxBaseUrl,
        apiKey: data.VOICEBOX_API_KEY ?? data.TTS_API_KEY,
        voice: data.TTS_VOICE,
        model: data.TTS_MODEL,
      };
    }

    if (data.TTS_PROVIDER !== 'auto') {
      const matched = candidates.find((c) => c.provider === data.TTS_PROVIDER)?.key;
      const apiKey = data.TTS_API_KEY ?? matched;
      return {
        provider: apiKey ? data.TTS_PROVIDER : null,
        apiKey,
        voice: data.TTS_VOICE,
        model: data.TTS_MODEL,
      };
    }

    if (data.VOICEBOX_URL) {
      return {
        provider: 'voicebox',
        baseUrl: voiceboxBaseUrl,
        apiKey: data.VOICEBOX_API_KEY ?? data.TTS_API_KEY,
        voice: data.TTS_VOICE,
        model: data.TTS_MODEL,
      };
    }

    const first = candidates.find((c) => Boolean(c.key));
    if (first?.key) {
      return {
        provider: first.provider,
        apiKey: first.key,
        voice: data.TTS_VOICE,
        model: data.TTS_MODEL,
      };
    }

    if (data.TTS_API_KEY) {
      const key = data.TTS_API_KEY;
      const inferred: Exclude<
        NonNullable<Config['tts']['provider']>,
        'voicebox' | 'edge'
      > = key.startsWith('gsk_')
        ? 'groq'
        : key.startsWith('AIza')
          ? 'gemini'
          : key.startsWith('sm_')
            ? 'speechma'
            : key.startsWith('sk-')
              ? 'openai'
              : 'elevenlabs';
      return {
        provider: inferred,
        apiKey: key,
        voice: data.TTS_VOICE,
        model: data.TTS_MODEL,
      };
    }

    // Default free zero-key built-in neural voices
    return { provider: 'edge', voice: data.TTS_VOICE, model: data.TTS_MODEL };
  };

  const baseTts = resolveTts();
  const maleOverride = data.OPENAI_MALE_TTS_API_KEY
    ? {
        provider: 'openai' as const,
        apiKey: data.OPENAI_MALE_TTS_API_KEY,
        voice: data.OPENAI_MALE_TTS_VOICE,
        model: data.TTS_MODEL || 'gpt-4o-mini-tts',
      }
    : undefined;
  const tts: Config['tts'] = maleOverride ? { ...baseTts, maleOverride } : baseTts;

  // Keep legacy single-key configuration working cleanly alongside slots.
  const effectiveBaseUrl =
    data.AI_API_KEY?.startsWith('sk-xt-') && !env.AI_BASE_URL
      ? 'https://api.xkiro.com/v1'
      : baseUrl;
  const effectiveModel =
    isXkiroEndpoint(data.AI_API_KEY, effectiveBaseUrl) && !env.AI_MODEL
      ? 'qwen/qwen3.7-flash:free'
      : data.AI_MODEL;

  if (data.AI_API_KEY) {
    slots.push({
      slot: slots.length === 0 ? 1 : 99,
      name: 'default',
      provider: 'openai',
      apiKey: data.AI_API_KEY,
      baseUrl: effectiveBaseUrl,
      model: effectiveModel,
      complexity: isXkiroEndpoint(data.AI_API_KEY, effectiveBaseUrl) ? 'low' : 'medium',
      timeoutMs: data.AI_TIMEOUT_MS,
    });
  }

  // Auto-expand all 38 free models across tiers & activities when an xKiro key is present.
  const xkiroSlot = slots.find((s) => isXkiroEndpoint(s.apiKey, s.baseUrl));
  const finalSlots =
    xkiroSlot && data.AI_ENABLE_FREE_FLEET !== 'false'
      ? expandXkiroFleetSlots({
          apiKey: xkiroSlot.apiKey,
          baseUrl: xkiroSlot.baseUrl,
          timeoutMs: data.AI_TIMEOUT_MS,
          existingSlots: slots,
        })
      : slots;

  return {
    nodeEnv: data.NODE_ENV,
    isProduction: data.NODE_ENV === 'production',
    port: data.PORT,
    host: data.HOST,
    databasePath: data.DATABASE_PATH,
    databaseUrl: data.DATABASE_URL ?? data.DB_URL,
    staticDir: data.STATIC_DIR,
    jwtSecret,
    dataEncryptionKey,
    accessTokenTtl: data.ACCESS_TOKEN_TTL,
    refreshTokenTtlDays: data.REFRESH_TOKEN_TTL_DAYS,
    corsOrigins:
      origins === '*' || (origins === '' && data.NODE_ENV !== 'production')
        ? '*'
        : Array.from(
            new Set([
              ...(origins
                ? origins
                    .split(',')
                    .map((origin) => origin.trim())
                    .filter(Boolean)
                : [
                    ...(data.APP_PUBLIC_URL ? [data.APP_PUBLIC_URL.replace(/\/+$/, '')] : []),
                    'https://dove-vqpqz.sevalla.app',
                    'https://dove-waitlist-79zsy.sevalla.app',
                  ]),
              'https://localhost',
              'http://localhost',
              'capacitor://localhost',
            ]),
          ),
    googleConnectors: {
      redirectUri: data.GOOGLE_CONNECTOR_REDIRECT_URI,
      services: data.GOOGLE_CONNECTOR_SERVICES.split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
    google: {
      clientId: data.GOOGLE_CLIENT_ID,
      clientSecret: data.GOOGLE_CLIENT_SECRET,
      redirectUri: data.GOOGLE_REDIRECT_URI,
    },
    clerk: {
      secretKey: data.CLERK_SECRET_KEY,
      publishableKey: data.CLERK_PUBLISHABLE_KEY,
    },
    resend: {
      apiKey: data.RESEND_API_KEY,
      fromEmail: data.RESEND_FROM_EMAIL,
    },
    r2: {
      publicUrl: data.CLOUDFLARE_R2_PUBLIC_URL?.replace(/\/+$/, ''),
    },
    ai: {
      apiKey: data.AI_API_KEY,
      baseUrl: effectiveBaseUrl,
      model: effectiveModel,
      timeoutMs: data.AI_TIMEOUT_MS,
      rateLimitPerMinute: data.AI_RATE_LIMIT_PER_MINUTE,
      dailyLimit: data.AI_DAILY_LIMIT,
      simulationDailyLimit: data.AI_SIMULATION_DAILY_LIMIT,
      monthlyBudgetUsd: data.AI_MONTHLY_BUDGET_USD,
      userDailyTokenLimit: data.AI_USER_DAILY_TOKEN_LIMIT,
      cacheTtlHours: data.AI_CACHE_TTL_HOURS,
      slots: finalSlots,
    },
    videos: {
      youtubeApiKey: data.YOUTUBE_API_KEY,
    },
    tts,
    aws: {
      profile: data.AWS_PROFILE,
      region: data.AWS_REGION,
    },
    stripe: {
      secretKey: data.STRIPE_SECRET_KEY,
      webhookSecret: data.STRIPE_WEBHOOK_SECRET,
      priceIds: {
        midMonthly: data.STRIPE_PRICE_MID_MONTHLY,
        midAnnual: data.STRIPE_PRICE_MID_ANNUAL,
        plusMonthly: data.STRIPE_PRICE_PLUS_MONTHLY,
        plusAnnual: data.STRIPE_PRICE_PLUS_ANNUAL,
        ultraMonthly: data.STRIPE_PRICE_ULTRA_MONTHLY ?? data.STRIPE_PRICE_BUSINESS_MONTHLY,
        ultraAnnual: data.STRIPE_PRICE_ULTRA_ANNUAL ?? data.STRIPE_PRICE_BUSINESS_ANNUAL,
      },
    },
    flutterwave: {
      secretKey: data.FLUTTERWAVE_SECRET_KEY,
      publicKey: data.FLUTTERWAVE_PUBLIC_KEY,
      webhookHash: data.FLUTTERWAVE_WEBHOOK_HASH,
      planIds: {
        midMonthly: data.FLUTTERWAVE_PLAN_MID_MONTHLY,
        midAnnual: data.FLUTTERWAVE_PLAN_MID_ANNUAL,
        plusMonthly: data.FLUTTERWAVE_PLAN_PLUS_MONTHLY,
        plusAnnual: data.FLUTTERWAVE_PLAN_PLUS_ANNUAL,
        ultraMonthly: data.FLUTTERWAVE_PLAN_ULTRA_MONTHLY ?? data.FLUTTERWAVE_PLAN_BUSINESS_MONTHLY,
        ultraAnnual: data.FLUTTERWAVE_PLAN_ULTRA_ANNUAL ?? data.FLUTTERWAVE_PLAN_BUSINESS_ANNUAL,
      },
    },
    appPublicUrl: data.APP_PUBLIC_URL?.replace(/\/+$/, ''),
    enforceHttps:
      data.ENFORCE_HTTPS !== undefined
        ? data.ENFORCE_HTTPS === 'true'
        : data.NODE_ENV === 'production',
  };
}

export const config = loadConfig();

/**
 * Updates the shared runtime config from Cloudflare Worker `env` bindings
 * (keeping string secrets in sync per isolate).
 */
export function syncRuntimeConfig(env: Record<string, unknown>): Config {
  const stringEnv: Record<string, string | undefined> = {};
  if (typeof process !== 'undefined' && process.env) {
    Object.assign(stringEnv, process.env);
  }
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === 'string') {
      stringEnv[k] = v;
    }
  }
  const next = loadConfig(stringEnv);
  Object.assign(config, next);
  return config;
}
