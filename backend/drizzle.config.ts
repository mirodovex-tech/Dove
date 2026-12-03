import { defineConfig } from 'drizzle-kit';

/**
 * Used by `npm run db:generate` to turn `src/db/schema.ts` into SQL migration
 * files in `./drizzle`. Drizzle Kit never reads the app's `.env` file on its
 * own, so the path is passed through explicitly.
 */
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_PATH ?? './data/app.db',
  },
});
