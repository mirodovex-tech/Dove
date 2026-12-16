import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { config } from './config.js';
import { createApp } from './app.js';
import { createStagingDatabase, verifyStagingRuntime } from './db/staging-runtime.js';
import {
  createStagingBoundary,
  disableStagingFetch,
  validateStagingEnvironment,
} from './staging-policy.js';

// Deliberately separate entrypoint. Production index.ts/startup remains unchanged.
validateStagingEnvironment(process.env);
disableStagingFetch();
const db = createStagingDatabase({
  host: process.env.STAGING_DB_HOST!,
  port: Number(process.env.STAGING_DB_PORT),
  database: 'postgres',
  user: process.env.STAGING_DB_USER!,
  password: process.env.STAGING_DB_PASSWORD!,
  ca: process.env.STAGING_DB_CA_PEM!,
});
try {
  const verification = await verifyStagingRuntime(db);
  console.log(
    JSON.stringify({
      environment: 'isolated-staging',
      ...verification,
      outboundHTTP: 'blocked',
      backgroundJobs: false,
      demoSeeding: false,
    }),
  );
} catch {
  await db.close?.();
  throw new Error('Staging startup validation failed; no migration or seed attempted.');
}
// No runMigrations, seedDatabase, connector cleanup timer or production keys.
const entry = createStagingBoundary(process.env.STAGING_GATE_SECRET!);
const staticDir = resolve(config.staticDir ?? '../frontend/dist');
const staticMiddleware = serveStatic({ root: staticDir });
entry.use('*', async (c, next) => {
  if (
    c.req.path.startsWith('/api/') ||
    ['/health', '/ready', '/docs', '/openapi.json', '/__staging/build'].includes(c.req.path)
  )
    return next();
  if (
    c.req.method === 'GET' &&
    !c.req.path.startsWith('/assets/') &&
    !/\.[a-z0-9]+$/i.test(c.req.path)
  ) {
    const html = await readFile(resolve(staticDir, 'index.html'), 'utf8');
    return c.html(
      html.replace(
        '<body>',
        '<body><div style="position:fixed;top:0;left:0;right:0;z-index:2147483647;text-align:center;background:#f8cc5c;color:#191919;font:12px system-ui;padding:4px;pointer-events:none">PRIVATE STAGING · SYNTHETIC DATA · NOT YOUR LIVE ACCOUNT</div>',
      ),
    );
  }
  const result = await staticMiddleware(c, async () => {});
  if (result && result.status !== 404) return result;
  return next();
});
entry.get('/__staging/build', (c) =>
  c.json({
    environment: 'isolated-staging',
    applicationBase: '9816f7a2709ce74bf8d752d43ad79f38f6b43228',
    stagingRevision: 'capacity-v2',
    integrationsEnabled: false,
  }),
);
entry.route(
  '/',
  createApp({
    db,
    ai: null,
    ttsConfig: { provider: null },
    googleAuthOptions: {},
    connectorOptions: {},
  }),
);
const server = serve({ fetch: entry.fetch, hostname: config.host, port: config.port }, (info) =>
  console.log(`Private Dove staging listening on port ${info.port}`),
);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    server.close(() => {
      void db.close?.().finally(() => process.exit(0));
    });
  });
