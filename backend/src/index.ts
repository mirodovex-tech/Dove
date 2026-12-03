import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { config } from './config.js';
import { createDatabase } from './db/client.js';
import { runMigrations } from './db/migrate.js';

const db = createDatabase(config.databasePath);
runMigrations(db);

const app = createApp({ db });

const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
  console.log(`Habit Tracker API listening on http://localhost:${info.port}`);
  console.log(`Interactive docs: http://localhost:${info.port}/docs`);
});

// Close the server and database cleanly on Ctrl+C and on container shutdown.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => {
      db.$client.close();
      process.exit(0);
    });
  });
}
