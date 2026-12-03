import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_PATH: z.string().min(1).default('./data/app.db'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters').optional(),
  ACCESS_TOKEN_TTL: z
    .string()
    .regex(/^\d+[smhd]$/, 'ACCESS_TOKEN_TTL must look like 30s, 15m, 2h or 7d')
    .default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  CORS_ORIGINS: z.string().default('*'),

  // AI provider. Any service that speaks OpenAI's chat-completions API works.
  AI_API_KEY: z.string().min(1).optional(),
  AI_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  AI_MODEL: z.string().min(1).default('gpt-6-luna'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(30_000),
  // Budgets that keep a runaway client from spending the whole AI bill.
  AI_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(1000).default(20),
  AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(100_000).default(200),
  // A customer test makes a dozen AI calls, so it has its own, smaller budget.
  AI_SIMULATION_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(5),

  // Optional. With a key, video cards show a real YouTube video; without one
  // they link to a YouTube search for the same query.
  YOUTUBE_API_KEY: z.string().min(1).optional(),
});

export type Config = {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  port: number;
  host: string;
  databasePath: string;
  jwtSecret: string;
  accessTokenTtl: string;
  refreshTokenTtlDays: number;
  /** `'*'` or a list of allowed browser origins. */
  corsOrigins: string | string[];
  ai: {
    /** Absent when no key is configured; the AI endpoints then return 503. */
    apiKey?: string;
    baseUrl: string;
    model: string;
    timeoutMs: number;
    rateLimitPerMinute: number;
    dailyLimit: number;
    simulationDailyLimit: number;
  };
  videos: {
    /** Absent when no YouTube key is configured. */
    youtubeApiKey?: string;
  };
};

/**
 * Reads and validates configuration from environment variables.
 * Throws with a readable list of problems if anything is invalid, so a bad
 * deployment fails immediately instead of at the first request.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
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
    if (data.NODE_ENV === 'production') {
      throw new Error(
        'JWT_SECRET must be set in production (generate one with: openssl rand -hex 32)',
      );
    }
    // Local development should work with zero setup. The downside is that
    // restarting the server invalidates every access token already issued.
    jwtSecret = randomBytes(48).toString('hex');
    if (data.NODE_ENV !== 'test') {
      console.warn(
        '[config] JWT_SECRET is not set; using a temporary secret. Access tokens will stop working when the server restarts.',
      );
    }
  }

  const origins = data.CORS_ORIGINS.trim();

  return {
    nodeEnv: data.NODE_ENV,
    isProduction: data.NODE_ENV === 'production',
    port: data.PORT,
    host: data.HOST,
    databasePath: data.DATABASE_PATH,
    jwtSecret,
    accessTokenTtl: data.ACCESS_TOKEN_TTL,
    refreshTokenTtlDays: data.REFRESH_TOKEN_TTL_DAYS,
    corsOrigins:
      origins === '' || origins === '*'
        ? '*'
        : origins
            .split(',')
            .map((origin) => origin.trim())
            .filter(Boolean),
    ai: {
      apiKey: data.AI_API_KEY,
      baseUrl: data.AI_BASE_URL.replace(/\/+$/, ''),
      model: data.AI_MODEL,
      timeoutMs: data.AI_TIMEOUT_MS,
      rateLimitPerMinute: data.AI_RATE_LIMIT_PER_MINUTE,
      dailyLimit: data.AI_DAILY_LIMIT,
      simulationDailyLimit: data.AI_SIMULATION_DAILY_LIMIT,
    },
    videos: {
      youtubeApiKey: data.YOUTUBE_API_KEY,
    },
  };
}

export const config = loadConfig();
