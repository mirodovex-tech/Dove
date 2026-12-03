import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Database schema. This file is the source of truth: after changing it run
 * `npm run db:generate` to create a SQL migration in `./drizzle`.
 *
 * Timestamps are ISO 8601 strings in UTC. Habit dates are plain calendar days
 * ("YYYY-MM-DD") in the user's timezone.
 */

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  /** Always stored lowercase so lookups are unambiguous. */
  email: text('email').notNull().unique(),
  /** Null for accounts that only sign in through an external provider. */
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  /** IANA timezone, e.g. "Africa/Lusaka". Decides what "today" means. */
  timezone: text('timezone').notNull().default('UTC'),
  /** 0 = weeks start on Sunday, 1 = weeks start on Monday. */
  weekStartsOn: integer('week_starts_on').notNull().default(1),
  /** "free" | "plus" | "business". */
  subscriptionTier: text('subscription_tier').notNull().default('free'),
  subscriptionUpdatedAt: text('subscription_updated_at'),
  /** Onboarding profile captured after sign-up. */
  gender: text('gender'),
  age: integer('age'),
  educationLevel: text('education_level'),
  interestedSkills: text('interested_skills', { mode: 'json' }).$type<string[]>(),
  dreamsText: text('dreams_text'),
  onboardingPlanNote: text('onboarding_plan_note'),
  onboardingCompleted: integer('onboarding_completed', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/**
 * Links a user to an account at an external identity provider.
 *
 * Nothing writes to this table yet. It exists so that adding "Sign in with
 * Google" later is a new route plus a few lines, not a migration that touches
 * the users table.
 */
export const oauthAccounts = sqliteTable(
  'oauth_accounts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** e.g. "google". */
    provider: text('provider').notNull(),
    /** The account's id at the provider. */
    providerAccountId: text('provider_account_id').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('oauth_accounts_provider_account_idx').on(
      table.provider,
      table.providerAccountId,
    ),
    index('oauth_accounts_user_idx').on(table.userId),
  ],
);

/**
 * One row per signed-in session. Holds the hash of a refresh token, never the
 * token itself, so the table is useless to anyone who steals it.
 */
export const refreshTokens = sqliteTable(
  'refresh_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    /** Set when the token is rotated or the session is logged out. */
    revokedAt: text('revoked_at'),
    /** The token that replaced this one during rotation. */
    replacedById: text('replaced_by_id'),
    userAgent: text('user_agent'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('refresh_tokens_user_idx').on(table.userId)],
);

export const habits = sqliteTable(
  'habits',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    /** Hex colour such as "#4F46E5". */
    color: text('color'),
    /** A short emoji or icon name. */
    icon: text('icon'),
    /** "daily" | "specific_days" | "times_per_week". */
    scheduleType: text('schedule_type').notNull(),
    /** Days of the week (0 = Sunday ... 6 = Saturday) for "specific_days". */
    daysOfWeek: text('days_of_week', { mode: 'json' }).$type<number[]>().notNull(),
    /** Weekly target for "times_per_week". */
    targetPerWeek: integer('target_per_week'),
    /** Local time of day, "HH:MM", for a future reminder feature. */
    reminderTime: text('reminder_time'),
    /** Set when archived; archived habits are hidden from the daily list. */
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('habits_user_idx').on(table.userId)],
);

export const checkins = sqliteTable(
  'checkins',
  {
    id: text('id').primaryKey(),
    habitId: text('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    /** Denormalised from the habit so queries by user do not need a join. */
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Calendar day the habit was completed, "YYYY-MM-DD". */
    date: text('date').notNull(),
    note: text('note'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    // A habit can be completed at most once per day.
    uniqueIndex('checkins_habit_date_idx').on(table.habitId, table.date),
    index('checkins_user_date_idx').on(table.userId, table.date),
  ],
);

export const aiCache = sqliteTable(
  'ai_cache',
  {
    key: text('key').primaryKey(),
    namespace: text('namespace').notNull(),
    value: text('value').notNull(),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('ai_cache_expires_idx').on(table.expiresAt)],
);

export const aiUsageLogs = sqliteTable(
  'ai_usage_logs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    /** "YYYY-MM" in UTC for monthly budget tracking. */
    month: text('month').notNull(),
    /** "YYYY-MM-DD" in UTC for per-user daily token caps. */
    day: text('day').notNull(),
    task: text('task').notNull(),
    model: text('model').notNull(),
    slotName: text('slot_name').notNull(),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    /** Estimated spend in micro-USD (1 USD = 1,000,000). */
    microUsd: integer('micro_usd').notNull().default(0),
    cached: integer('cached', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('ai_usage_month_idx').on(table.month),
    index('ai_usage_user_day_idx').on(table.userId, table.day),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type RefreshTokenRow = typeof refreshTokens.$inferSelect;
export type HabitRow = typeof habits.$inferSelect;
export type CheckinRow = typeof checkins.$inferSelect;
export type AiCacheRow = typeof aiCache.$inferSelect;
export type AiUsageLogRow = typeof aiUsageLogs.$inferSelect;
