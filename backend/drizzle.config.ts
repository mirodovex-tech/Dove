import { defineConfig } from 'drizzle-kit';

/**
 * Used by `npm run db:generate` and `npm run db:push` to sync `src/db/schema.ts`
 * with Neon PostgreSQL (`DATABASE_URL`).
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle-pg',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/dove',
  },
});
