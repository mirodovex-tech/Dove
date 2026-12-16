import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import { config } from './config.js';
import type { AppDatabase } from './db/client.js';
import { createAiCache, createCostTracker } from './integrations/ai/cost-control.js';
import { createConfiguredAiClient } from './integrations/ai/index.js';
import type { AiClient } from './integrations/ai/types.js';
import type { VideoLookup } from './integrations/ai/videos.js';
import { errorHandler, notFoundHandler, validationHook } from './middleware/error.js';
import { jsonContent } from './openapi.js';
import { createDayPlanRoutes } from './routes/day-plans.js';
import { createMemoryRoutes } from './routes/memory.js';
import { createAiRoutes } from './routes/ai.js';
import { createAuthRoutes } from './routes/auth.js';
import type { WhatsAppTestOptions } from './integrations/whatsapp/test-provider.js';
import { createWhatsAppRoutes } from './routes/whatsapp.js';
import { createWhatsAppWebhookRoutes } from './routes/whatsapp-webhook.js';
import { createConnectorRoutes } from './routes/connectors.js';
import { createGoogleAuthRoutes, type GoogleAuthOptions } from './routes/google-auth.js';
import { createCalendarRoutes } from './routes/calendar.js';
import { createCheckinRoutes } from './routes/checkins.js';
import { createDocsRoutes } from './routes/docs.js';
import { createHabitRoutes } from './routes/habits.js';
import { createOnboardingRoutes } from './routes/onboarding.js';
import { createOverviewRoutes } from './routes/overview.js';
import { createSafetyRoutes } from './routes/safety.js';
import { createStorageRoutes } from './routes/storage.js';
import { createSubscriptionRoutes, type SubscriptionRouteOptions } from './routes/subscriptions.js';
import { createTokenRoutes } from './routes/tokens.js';
import { createVoiceRoutes, createVoiceService } from './routes/voice.js';
import { createWorkoutRoutes } from './routes/workouts.js';
import type { AppBindings } from './types.js';
import {
  prewarmEdgeConnection,
  type EdgeSynthesizeFn,
  type TtsConfig,
  type TtsFetch,
} from './integrations/voice/tts.js';
import { getAwsConnectionStatus } from './integrations/aws/status.js';
import { sendWelcomeEmail } from './integrations/email/resend.js';
import { createRequireAuth, readExplicitAccessToken } from './middleware/auth.js';
import { sql } from 'drizzle-orm';

export const API_VERSION = '0.1.0';

const healthRoute = createRoute({
  method: 'get',
  path: '/health',
  tags: ['System'],
  summary: 'Health check',
  responses: {
    200: {
      description: 'The server is up',
      ...jsonContent(
        z.object({
          status: z.literal('ok'),
          uptimeSeconds: z.number(),
          timestamp: z.string(),
        }),
      ),
    },
  },
});

const rootRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['System'],
  summary: 'API entry point',
  description: 'Returns links to the docs and health check. Browsers are redirected to /docs.',
  responses: {
    200: {
      description: 'Where to find things',
      ...jsonContent(
        z.object({
          name: z.string(),
          version: z.string(),
          docs: z.string(),
          openapi: z.string(),
          health: z.string(),
        }),
      ),
    },
  },
});

const awsStatusRoute = createRoute({
  method: 'get',
  path: '/api/v1/system/aws',
  tags: ['System'],
  summary: 'AWS project connection status',
  description:
    'Verifies live AWS STS identity using the configured AWS profile and selected Region.',
  responses: {
    200: {
      description: 'Current AWS project connection status',
      ...jsonContent(
        z.object({
          connected: z.boolean(),
          region: z.string(),
          profile: z.string().nullable(),
          accountId: z.string().optional(),
          arn: z.string().optional(),
          userId: z.string().optional(),
          error: z.string().optional(),
        }),
      ),
    },
  },
});

/**
 * Builds the API. The database is passed in so tests can supply an isolated
 * in-memory one, and the AI client so tests can supply a stand-in.
 *
 * @param ai  omit to build the client from the server's settings; pass null to
 *            run without AI
 */
export function createApp({
  db,
  ai,
  aiLimits,
  videoLookup,
  ttsConfig,
  ttsFetch,
  edgeSynthesizer,
  subscriptionOptions,
  googleAuthOptions,
  connectorOptions,
  whatsAppTestOptions,
}: {
  db: AppDatabase;
  whatsAppTestOptions?: WhatsAppTestOptions;
  ai?: AiClient | null;
  aiLimits?: { perMinute?: number; perDay?: number; simulationPerDay?: number };
  videoLookup?: VideoLookup;
  ttsConfig?: TtsConfig;
  ttsFetch?: TtsFetch;
  edgeSynthesizer?: EdgeSynthesizeFn;
  subscriptionOptions?: SubscriptionRouteOptions;
  googleAuthOptions?: GoogleAuthOptions;
  connectorOptions?: GoogleAuthOptions;
}) {
  const aiCache = createAiCache(db);
  const costTracker = createCostTracker(db, {
    monthlyBudgetUsd: config.ai.monthlyBudgetUsd,
    userDailyTokenLimit: config.ai.userDailyTokenLimit,
  });
  const aiClient =
    ai === undefined
      ? createConfiguredAiClient(config.ai.slots, {
          getBudgetState: () => costTracker.getBudgetState(),
          onUsage: (report) => {
            costTracker.recordUsage({
              userId: report.meta?.userId,
              task: report.meta?.task ?? 'ai_call',
              model: report.model,
              slotName: report.slotName,
              promptTokens: report.promptTokens,
              completionTokens: report.completionTokens,
            });
          },
        })
      : ai;
  const resolvedTtsConfig = ttsConfig ?? config.tts;
  const voiceService = createVoiceService({
    ttsConfig: resolvedTtsConfig,
    cache: aiCache,
    fetchFn: ttsFetch,
    edgeSynthesizer,
  });
  if (resolvedTtsConfig.provider === 'edge') {
    prewarmEdgeConnection(resolvedTtsConfig.voice ?? 'en-US-AvaMultilingualNeural');
    prewarmEdgeConnection('en-US-AndrewMultilingualNeural');
  }
  const app = new OpenAPIHono<AppBindings>({ defaultHook: validationHook });

  app.openAPIRegistry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });

  app.use('*', requestId());
  // Enforce HTTPS on forwarded production requests (excluding local health checks)
  app.use('*', async (c, next) => {
    if (config.enforceHttps) {
      const proto = c.req.header('x-forwarded-proto');
      const host = c.req.header('host') ?? '';
      const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
      if (proto === 'http' && !isLocal && c.req.path !== '/health') {
        const url = new URL(c.req.url);
        url.protocol = 'https:';
        return c.redirect(url.toString(), 301);
      }
    }
    await next();
  });
  // Every payload this API accepts is a small JSON document.
  app.use('*', async (c, next) => {
    if (c.req.method === 'POST' && c.req.path === '/api/v1/voice/transcribe') return next();
    return bodyLimit({ maxSize: 100 * 1024 })(c, next);
  });
  if (config.nodeEnv !== 'test') {
    const requestLogger = logger();
    app.use('*', (c, next) =>
      c.req.path.startsWith('/api/v1/whatsapp/webhook') ||
      c.req.path.startsWith('/api/v1/auth/google/') ||
      c.req.path.startsWith('/api/v1/connectors/')
        ? next()
        : requestLogger(c, next),
    );
  }
  app.use(
    '*',
    secureHeaders({
      // The API is token-based and returns JSON, so it is safe to allow
      // embedding (the docs page is shown in an iframe in the workspace).
      xFrameOptions: false,
      xContentTypeOptions: 'nosniff',
      referrerPolicy: 'no-referrer',
      strictTransportSecurity: 'max-age=31536000; includeSubDomains; preload',
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://*.clerk.accounts.dev'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        mediaSrc: ["'self'", 'blob:', 'data:'],
        connectSrc: ["'self'", 'https:', 'wss:'],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: config.enforceHttps ? [] : undefined,
      },
      permissionsPolicy: {
        camera: [],
        geolocation: [],
        payment: [],
        usb: [],
        microphone: ['self'],
      },
      // Let a frontend on another origin read the responses it is allowed to.
      crossOriginResourcePolicy: 'cross-origin',
    }),
  );
  app.use(
    '*',
    cors({
      origin: Array.isArray(config.corsOrigins)
        ? (origin) => {
            const list = config.corsOrigins as string[];
            if (origin && list.includes(origin)) return origin;
            return list[0] ?? 'https://dove-vqpqz.sevalla.app';
          }
        : config.corsOrigins,
      allowHeaders: ['Authorization', 'Content-Type', 'X-Access-Token'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      exposeHeaders: ['X-Request-Id', 'X-Voice-Provider', 'X-Voice-Cached'],
      maxAge: 86_400,
    }),
  );

  // Protect cookie-authenticated state-changing requests against cross-site request forgery (CSRF).
  app.use('/api/*', async (c, next) => {
    const method = c.req.method.toUpperCase();
    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      const hasBearer = Boolean(
        readExplicitAccessToken(c.req.header('Authorization'), c.req.header('X-Access-Token')),
      );
      const cookieHeader = c.req.header('Cookie') ?? '';
      const usesAuthCookie = !hasBearer && cookieHeader.includes('dove_access_token=');
      const origin = c.req.header('Origin');
      if (usesAuthCookie && c.req.header('Sec-Fetch-Site') === 'cross-site' && !origin) {
        return c.json(
          {
            error: {
              code: 'CSRF_ORIGIN_REJECTED',
              message: 'Cross-site cookie mutation rejected.',
            },
          },
          403,
        );
      }
      if (usesAuthCookie && origin) {
        const reqHost = c.req.header('host');
        const allowed =
          (reqHost && (origin === `https://${reqHost}` || origin === `http://${reqHost}`)) ||
          (Array.isArray(config.corsOrigins) && config.corsOrigins.includes(origin));
        if (!allowed) {
          return c.json(
            {
              error: {
                code: 'CSRF_ORIGIN_REJECTED',
                message: 'Cross-origin cookie mutation rejected.',
              },
            },
            403,
          );
        }
      }
    }
    await next();
  });

  app.use('/api/*', async (c, next) => {
    await next();
    c.header('X-API-Version', '1');
    c.header('X-Min-Client-Version', '1.0.0');
  });

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  // Someone opening the root address in a browser wants the web UI when STATIC_DIR is set,
  // or the interactive API docs in API-only mode.
  app.use('/', async (c, next) => {
    if (
      !config.staticDir &&
      c.req.method === 'GET' &&
      c.req.header('accept')?.includes('text/html')
    ) {
      return c.redirect('/docs');
    }
    await next();
  });

  app.openapi(healthRoute, (c) =>
    c.json(
      {
        status: 'ok' as const,
        uptimeSeconds:
          typeof process !== 'undefined' && typeof process.uptime === 'function'
            ? Math.round(process.uptime())
            : 0,
        timestamp: new Date().toISOString(),
      },
      200,
    ),
  );

  // Live readiness probe for uptime monitors & load balancers
  app.get('/ready', async (c) => {
    try {
      await db.execute(sql`select 1`);
      return c.json(
        {
          status: 'ready',
          db: 'ok',
          version: API_VERSION,
          timestamp: new Date().toISOString(),
        },
        200,
      );
    } catch {
      return c.json(
        {
          status: 'degraded',
          db: 'unreachable',
          version: API_VERSION,
          timestamp: new Date().toISOString(),
        },
        503,
      );
    }
  });

  // Client crash reporting endpoint (sanitized, rate-bounded via bodyLimit)
  app.post('/api/v1/system/crash-report', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      message?: unknown;
      source?: unknown;
      route?: unknown;
      clientVersion?: unknown;
    };
    const sanitize = (v: unknown, maxLen: number) =>
      typeof v === 'string' ? v.replace(/[A-Za-z0-9_-]{28,}/g, '***').slice(0, maxLen) : 'unknown';
    const report = {
      level: 'error',
      type: 'client_crash',
      message: sanitize(body.message, 300),
      source: sanitize(body.source, 120),
      route: sanitize(body.route, 120),
      clientVersion: sanitize(body.clientVersion, 32),
      requestId: c.get('requestId') ?? null,
      timestamp: new Date().toISOString(),
    };
    console.error('[crash-report]', JSON.stringify(report));
    const webhook = typeof process !== 'undefined' ? process.env.ALERT_WEBHOOK_URL : undefined;
    if (webhook) {
      void fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `[Dove Client Crash] ${report.route}: ${report.message}`,
          ...report,
        }),
      }).catch(() => {});
    }
    return c.json({ recorded: true }, 202);
  });
  app.openapi(rootRoute, (c) =>
    c.json(
      {
        name: 'Dove API',
        version: API_VERSION,
        docs: '/docs',
        openapi: '/openapi.json',
        health: '/health',
      },
      200,
    ),
  );
  app.openapi(awsStatusRoute, async (c) => {
    const status = await getAwsConnectionStatus();
    return c.json(status, 200);
  });

  app.get('/api/v1/system/stack', async (c) => {
    let dbConnected = false;
    try {
      await db.execute(sql`select 1`);
      dbConnected = true;
    } catch {
      dbConnected = false;
    }

    const databaseUrl =
      (typeof c.env?.DATABASE_URL === 'string' && c.env.DATABASE_URL) ||
      (typeof c.env?.DB_URL === 'string' && c.env.DB_URL) ||
      config.databaseUrl;
    const isWorkers =
      typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== 'undefined';
    const isSevalla =
      !isWorkers &&
      Boolean(
        (typeof process !== 'undefined' &&
          (process.env.SEVALLA_APP_ID || process.env.K_SERVICE || process.env.DB_URL)) ||
          config.staticDir,
      );
    const clerkConfigured = Boolean(
      (typeof c.env?.CLERK_SECRET_KEY === 'string' && c.env.CLERK_SECRET_KEY) ||
        config.clerk.secretKey,
    );
    const resendConfigured = Boolean(
      (typeof c.env?.RESEND_API_KEY === 'string' && c.env.RESEND_API_KEY) || config.resend.apiKey,
    );
    const r2Configured = Boolean(c.env?.STORAGE);

    return c.json({
      hosting: {
        provider: isWorkers ? 'cloudflare-workers' : isSevalla ? 'sevalla' : 'node',
        runtime: isWorkers ? 'cloudflare-workers' : 'node',
      },
      database: {
        provider: !databaseUrl
          ? 'pglite-postgres'
          : databaseUrl.includes('.neon.tech')
            ? 'neon-postgres'
            : 'sevalla-postgres',
        connected: dbConnected,
      },
      auth: {
        provider: clerkConfigured ? 'clerk+jwt' : 'jwt',
        clerkConfigured,
      },
      email: {
        provider: 'resend',
        configured: resendConfigured,
      },
      storage: {
        provider: 'cloudflare-r2',
        configured: r2Configured,
      },
    });
  });

  app.post('/api/v1/system/test-email', createRequireAuth(db), async (c) => {
    const user = c.get('user');
    const apiKey =
      (typeof c.env?.RESEND_API_KEY === 'string' && c.env.RESEND_API_KEY) || config.resend.apiKey;
    const fromEmail =
      (typeof c.env?.RESEND_FROM_EMAIL === 'string' && c.env.RESEND_FROM_EMAIL) ||
      config.resend.fromEmail;
    const result = await sendWelcomeEmail(user.email, user.name, { apiKey, fromEmail });
    return c.json(result, result.sent ? 200 : 503);
  });

  app.route('/api/v1/whatsapp/webhook', createWhatsAppWebhookRoutes(undefined, db));
  app.route('/api/v1/whatsapp', createWhatsAppRoutes(db, whatsAppTestOptions));
  app.route('/api/v1/connectors', createConnectorRoutes(db, connectorOptions));
  app.route('/api/v1/auth/google', createGoogleAuthRoutes(db, googleAuthOptions));
  app.route('/api/v1/auth', createAuthRoutes(db));
  app.route('/api/v1/day-plans', createDayPlanRoutes(db));
  app.route('/api/v1/memory', createMemoryRoutes(db));
  app.route('/api/v1/safety', createSafetyRoutes(db));
  app.route('/api/v1/storage', createStorageRoutes(db));
  app.route('/api/v1/onboarding', createOnboardingRoutes({ db, ai: aiClient, costTracker }));
  app.route('/api/v1/subscriptions', createSubscriptionRoutes(db, subscriptionOptions));
  app.route('/api/v1/tokens', createTokenRoutes(db));
  app.route('/api/v1/habits', createHabitRoutes(db));
  app.route('/api/v1/habits', createCheckinRoutes(db));
  app.route('/api/v1/today', createOverviewRoutes(db));
  app.route('/api/v1/calendar', createCalendarRoutes(db));
  app.route('/api/v1/workouts', createWorkoutRoutes(db, aiClient));
  app.route(
    '/api/v1/ai',
    createAiRoutes({
      db,
      ai: aiClient,
      limits: aiLimits,
      youtubeApiKey: config.videos.youtubeApiKey,
      videoLookup,
      cache: aiCache,
      costTracker,
      onChatReply: (reply) => {
        const firstCard = reply.cards.find((c) => c.type === 'dove_message') ?? reply.cards[0];
        if (!firstCard) return;
        const script =
          firstCard.type === 'dove_message' &&
          firstCard.title &&
          !/^dove\b/i.test(firstCard.title.trim())
            ? `${firstCard.title}. ${firstCard.body}`
            : firstCard.body;
        voiceService.prewarmFirstSentence(script, reply.bubble_mood);
      },
    }),
  );
  app.route(
    '/api/v1/voice',
    createVoiceRoutes({
      db,
      ttsConfig: resolvedTtsConfig,
      cache: aiCache,
      fetchFn: ttsFetch,
      edgeSynthesizer,
      voiceService,
    }),
  );
  app.route('/', createDocsRoutes());

  app.doc('/openapi.json', {
    openapi: '3.0.0',
    info: {
      title: 'Dove API',
      version: API_VERSION,
      description:
        'Track habits, chat with Dove, run 100-customer market tests, and manage subscription tiers.\n\n' +
        'Sign up or sign in through `/api/v1/auth`, then send the access token as ' +
        '`Authorization: Bearer <token>`. Access tokens are short-lived; use ' +
        '`/api/v1/auth/refresh` to get a new one.',
    },
    tags: [
      { name: 'System', description: 'Service information' },
      { name: 'Auth', description: 'Accounts and sessions' },
      { name: 'Safety', description: 'Content reporting, user blocking, and DMCA takedowns' },
      { name: 'Onboarding', description: 'Sign-up discovery cards and dream schedule' },
      { name: 'Subscriptions', description: 'Free, Plus, and Business tiers' },
      { name: 'Habits', description: 'Habits and their stats' },
      { name: 'Check-ins', description: 'Daily completions' },
      { name: 'Overview', description: 'Screens that combine several resources' },
      { name: 'AI', description: 'Features powered by Dove AI' },
      { name: 'Voice', description: 'Neural text-to-speech playback for Dove' },
      {
        name: 'Workouts',
        description:
          'Anatomical workout study guide, AI daily exercise schedules, and guided sessions',
      },
    ],
  });

  return app;
}
