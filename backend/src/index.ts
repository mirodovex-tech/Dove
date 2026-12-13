import { cleanupConnectorData } from './integrations/connectors/cleanup.js';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from './app.js';
import { config } from './config.js';
import { createMaintenanceBoundary } from './maintenance.js';
import { prepareApplicationDatabase } from './db/startup.js';

const { db, backgroundJobs, maintenance } = await prepareApplicationDatabase(config);
let connectorCleanup: ReturnType<typeof setInterval> | undefined;
if (backgroundJobs) {
  await cleanupConnectorData(db).catch(() => console.warn('Connector cleanup will retry.'));
  let connectorCleanupRunning = false;
  connectorCleanup = setInterval(() => {
    if (connectorCleanupRunning) return;
    connectorCleanupRunning = true;
    void cleanupConnectorData(db).catch(() => console.warn('Connector cleanup will retry.')).finally(() => { connectorCleanupRunning = false; });
  }, 300_000);
  connectorCleanup.unref();
}

// Resolve static frontend directory (Sevalla unified container sets STATIC_DIR=/app/public)
const resolvedStaticDir =
  config.staticDir ?? (existsSync(resolve('./public/index.html')) ? './public' : undefined);
if (resolvedStaticDir) {
  config.staticDir = resolvedStaticDir;
}

const apiApp = createApp({ db, ...(maintenance ? { ai: null, ttsConfig: { provider: null } } : {}) });
const entryApp = createMaintenanceBoundary(maintenance);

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

const server = serve({ fetch: entryApp.fetch, port: config.port, hostname: config.host }, (info) => {
  console.log(`Dove listening on http://${config.host}:${info.port}`);
  console.log(`Interactive docs: http://localhost:${info.port}/docs`);
});

// Close the server and database cleanly on Ctrl+C and on container shutdown.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (connectorCleanup) clearInterval(connectorCleanup);
    server.close(() => {
      void db.close?.().finally(() => process.exit(0));
    });
  });
}
