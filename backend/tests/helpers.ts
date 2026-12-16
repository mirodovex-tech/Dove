import { sql } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase, type AppDatabase } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import type { AiClient } from '../src/integrations/ai/types.js';
import type { VideoLookup } from '../src/integrations/ai/videos.js';
import type { EdgeSynthesizeFn, TtsConfig, TtsFetch } from '../src/integrations/voice/tts.js';

export type TestApp = ReturnType<typeof createApp>;

let sharedDbPromise: Promise<AppDatabase> | null = null;

async function getSharedTestDb(): Promise<AppDatabase> {
  if (!sharedDbPromise) {
    sharedDbPromise = (async () => {
      const db = createDatabase(':memory:');
      await runMigrations(db);
      return db;
    })();
  }
  const db = await sharedDbPromise;
  await db.execute(
    sql`TRUNCATE TABLE payment_webhook_events, payment_transactions, audit_email_log, dmca_notices, blocked_users, content_reports, workout_logs, workout_plans, ai_cache, ai_usage_logs, calendar_busy_blocks, habit_overrides, checkins, habits, oauth_accounts, refresh_tokens, users CASCADE`,
  );
  return db;
}

/**
 * A fresh API backed by an isolated in-memory database. AI is off unless a
 * stand-in client is passed, so no test can ever call a real AI service.
 */
export async function createTestApp(
  options: {
    whatsAppTestOptions?: import('../src/integrations/whatsapp/test-provider.js').WhatsAppTestOptions;
    connectorOptions?: import('../src/routes/google-auth.js').GoogleAuthOptions;
    googleAuthOptions?: import('../src/routes/google-auth.js').GoogleAuthOptions;
    ai?: AiClient | null;
    aiLimits?: { perMinute?: number; perDay?: number; simulationPerDay?: number };
    videoLookup?: VideoLookup;
    ttsConfig?: TtsConfig;
    ttsFetch?: TtsFetch;
    edgeSynthesizer?: EdgeSynthesizeFn;
    subscriptionOptions?: { fetchImpl?: typeof fetch; isProduction?: boolean };
  } = {},
): Promise<{
  app: TestApp;
  db: AppDatabase;
}> {
  const db = await getSharedTestDb();
  return {
    app: createApp({
      db,
      whatsAppTestOptions: options.whatsAppTestOptions,
      googleAuthOptions: options.googleAuthOptions,
      connectorOptions: options.connectorOptions,
      ai: options.ai ?? null,
      aiLimits: options.aiLimits,
      videoLookup: options.videoLookup,
      ttsConfig: options.ttsConfig ?? { provider: null },
      ttsFetch: options.ttsFetch,
      edgeSynthesizer: options.edgeSynthesizer,
      subscriptionOptions: options.subscriptionOptions,
    }),
    db,
  };
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  token?: string;
  headers?: Record<string, string>;
};

/** Calls the API the way a client would and parses the JSON response. */
export async function request(app: TestApp, path: string, options: RequestOptions = {}) {
  const headers: Record<string, string> = { ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const response = await app.request(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  const text = await response.text();
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
    headers: response.headers,
  };
}

export type TestSession = {
  token: string;
  refreshToken: string;
  user: { id: string; email: string; name: string };
};

/** Registers a user and returns their tokens. Each call needs a distinct email. */
export async function registerTestUser(
  app: TestApp,
  overrides: Record<string, unknown> = {},
): Promise<TestSession> {
  const result = await request(app, '/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'alice@example.com',
      password: 'Password123!',
      name: 'Alice',
      isAtLeast13: true,
      acceptedTerms: true,
      ...overrides,
    },
  });
  if (result.status !== 201) {
    throw new Error(`Test registration failed: ${JSON.stringify(result.body)}`);
  }
  return {
    token: result.body.accessToken,
    refreshToken: result.body.refreshToken,
    user: result.body.user,
  };
}

/** Creates a habit and returns it. */
export async function createTestHabit(
  app: TestApp,
  token: string,
  body: Record<string, unknown> = {},
) {
  const result = await request(app, '/api/v1/habits', {
    method: 'POST',
    token,
    body: { name: 'Read', schedule: { type: 'daily' }, ...body },
  });
  if (result.status !== 201) {
    throw new Error(`Test habit creation failed: ${JSON.stringify(result.body)}`);
  }
  return result.body;
}
