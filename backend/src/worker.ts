import { createApp } from './app.js';
import { syncRuntimeConfig } from './config.js';
import { createNeonDatabase } from './db/neon.js';
import type { WorkerBindings } from './types.js';

export default {
  async fetch(
    request: Request,
    env: WorkerBindings,
    ctx: { waitUntil(p: Promise<unknown>): void },
  ) {
    syncRuntimeConfig(env);

    const databaseUrl = env.DATABASE_URL;
    if (!databaseUrl) {
      return new Response(
        JSON.stringify({
          error: {
            code: 'DATABASE_NOT_CONFIGURED',
            message: 'DATABASE_URL secret is missing on this Cloudflare Worker.',
          },
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const db = createNeonDatabase(databaseUrl);
    const app = createApp({ db });
    try {
      return await app.fetch(request, env, ctx as never);
    } finally {
      if (db.close) {
        ctx.waitUntil(db.close().catch(() => {}));
      }
    }
  },
};
