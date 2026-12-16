import type { Server } from 'node:http';
import { purgeExpiredWhatsAppInbox } from './integrations/whatsapp/inbox.js';
import { cleanupConnectorData } from './integrations/connectors/cleanup.js';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { createApp } from './app.js';
import { config } from './config.js';
import { createDatabase } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';

const db = createDatabase(config.databaseUrl ?? config.databasePath);
await runMigrations(db);
await seedDatabase(db);
await cleanupConnectorData(db).catch(() => console.warn('Connector cleanup will retry.'));
let connectorCleanupRunning = false;
const connectorCleanup = setInterval(() => {
  if (connectorCleanupRunning) return;
  connectorCleanupRunning = true;
  void cleanupConnectorData(db)
    .catch(() => console.warn('Connector cleanup will retry.'))
    .finally(() => {
      connectorCleanupRunning = false;
    });
}, 300_000);
connectorCleanup.unref();

// Off by default. Refuse startup on initial cleanup failure when intake retention
// has been explicitly enabled; never log SQL errors containing event payloads.
let whatsAppCleanup: ReturnType<typeof setInterval> | undefined;
if (process.env.WHATSAPP_INBOX_RETENTION_ENABLED === 'true') {
  await purgeExpiredWhatsAppInbox(db);
  let running = false;
  whatsAppCleanup = setInterval(() => {
    if (running) return;
    running = true;
    void purgeExpiredWhatsAppInbox(db)
      .catch(() => console.warn('WhatsApp retention cleanup will retry.'))
      .finally(() => {
        running = false;
      });
  }, 300_000);
  whatsAppCleanup.unref();
}

// Resolve static frontend directory (Sevalla unified container sets STATIC_DIR=/app/public)
const resolvedStaticDir =
  config.staticDir ?? (existsSync(resolve('./public/index.html')) ? './public' : undefined);
if (resolvedStaticDir) {
  config.staticDir = resolvedStaticDir;
}

const apiApp = createApp({ db });
const entryApp = new Hono();
let draining = false;
entryApp.use('*', async (c, next) => {
  if (draining)
    return c.json(
      { error: { code: 'SERVER_DRAINING', message: 'Dove is restarting. Please retry shortly.' } },
      503,
      { 'Retry-After': '5' },
    );
  await next();
});

if (resolvedStaticDir) {
  const staticMiddleware = serveStatic({ root: resolvedStaticDir });
  entryApp.use('*', async (c, next) => {
    const p = c.req.path;
    if (
      p.startsWith('/api/') ||
      p === '/health' ||
      p === '/ready' ||
      p === '/docs' ||
      p === '/openapi.json'
    ) {
      return next();
    }
    const res = await staticMiddleware(c, async () => {});
    if (res && res.status !== 404) return res;
    if (c.req.method === 'GET' && !p.startsWith('/assets/')) {
      const html = await readFile(join(resolvedStaticDir, 'index.html'), 'utf8');
      return c.html(html);
    }
    return next();
  });
}

// Mount the full API, health, OpenAPI, and interactive docs.
entryApp.route('/', apiApp);

const server = serve(
  { fetch: entryApp.fetch, port: config.port, hostname: config.host },
  (info) => {
    console.log(`Dove listening on http://${config.host}:${info.port}`);
    console.log(`Interactive docs: http://localhost:${info.port}/docs`);
  },
) as Server;

// Bound slow request headers/bodies and idle keep-alive sockets. requestTimeout
// limits receiving a request, not the time allowed for an already-running action.
server.headersTimeout = 15_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 5000;
server.maxRequestsPerSocket = 1000;

// Drain real work on termination; a bounded last resort prevents a stuck SSE
// client from hanging container retirement forever. Never mark unknown actions
// as failed/safe to repeat merely because shutdown reached its deadline.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (draining) return;
    draining = true;
    clearInterval(connectorCleanup);
    if (whatsAppCleanup) clearInterval(whatsAppCleanup);
    const hardStop = setTimeout(() => {
      console.warn(
        'Shutdown deadline reached; incomplete action outcomes must be checked before retry.',
      );
      server.closeAllConnections();
      process.exit(1);
    }, 30_000);
    hardStop.unref();
    server.close(() => {
      void Promise.resolve(db.close?.()).then(
        () => {
          clearTimeout(hardStop);
          process.exit(0);
        },
        () => {
          clearTimeout(hardStop);
          process.exit(1);
        },
      );
    });
    server.closeIdleConnections();
  });
}
