import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Database schema. This file is the source of truth: after changing it run
 * `npm run db:generate` to create a SQL migration in `./drizzle`.
 *
 * Timestamps are ISO 8601 strings in UTC. Habit dates are plain calendar days
 * ("YYYY-MM-DD") in the user's timezone.
 */

export type WorkWindow = {
  days: number[];
  start: string;
  end: string;
  label?: string;
};

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  /** Always stored lowercase so lookups are unambiguous. */
  email: text('email').notNull().unique(),
  /** Null for accounts that only sign in through an external provider. */
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  /** Optional preset avatar ID ("preset:...") or compact data-URL portrait. */
  avatarId: text('avatar_id'),
  /** Optional body metrics entered on login/registration or settings. */
  bodyWeightKg: real('body_weight_kg'),
  heightCm: real('height_cm'),
  /** IANA timezone, e.g. "Africa/Lusaka". Decides what "today" means. */
  timezone: text('timezone').notNull().default('UTC'),
  /** 0 = weeks start on Sunday, 1 = weeks start on Monday. */
  weekStartsOn: integer('week_starts_on').notNull().default(1),
  /** "free" | "plus" | "business". */
  subscriptionTier: text('subscription_tier').notNull().default('free'),
  subscriptionUpdatedAt: text('subscription_updated_at'),
  /** "chat" | "coach" | "business" | "secretary" */
  primaryMode: text('primary_mode').notNull().default('coach'),
  /** Ticked subset of the 10 purpose options. */
  useCasesJson: text('use_cases_json', { mode: 'json' }).$type<string[]>(),
  /** Explanation of Dove's intelligent tier allocation. */
  tierAllocationReason: text('tier_allocation_reason'),
  /** Onboarding profile captured after sign-up. */
  gender: text('gender'),
  age: integer('age'),
  educationLevel: text('education_level'),
  interestedSkills: text('interested_skills', { mode: 'json' }).$type<string[]>(),
  dreamsText: text('dreams_text'),
  onboardingPlanNote: text('onboarding_plan_note'),
  onboardingCompleted: integer('onboarding_completed', { mode: 'boolean' }).notNull().default(false),
  /** Daily availability & vacation mode for deep scheduling. */
  wakeTime: text('wake_time').default('06:30'),
  sleepTime: text('sleep_time').default('22:30'),
  workHoursJson: text('work_hours_json', { mode: 'json' }).$type<WorkWindow[]>(),
  calendarIcsUrl: text('calendar_ics_url'),
  vacationStart: text('vacation_start'),
  vacationEnd: text('vacation_end'),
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
    /** "daily" | "specific_days" | "times_per_week" | "every_n_days" | "monthly". */
    scheduleType: text('schedule_type').notNull(),
    /** Days of the week (0 = Sunday ... 6 = Saturday) for "specific_days". */
    daysOfWeek: text('days_of_week', { mode: 'json' }).$type<number[]>().notNull(),
    /** Weekly target for "times_per_week". */
    targetPerWeek: integer('target_per_week'),
    /** Repeat interval in days for "every_n_days". */
    intervalDays: integer('interval_days'),
    /** Day of month (1..31) for "monthly". */
    dayOfMonth: integer('day_of_month'),
    /** Optional sprint start/end calendar dates ("YYYY-MM-DD"). */
    startDate: text('start_date'),
    endDate: text('end_date'),
    /** Scheduled start time "HH:MM" for time blocking. */
    startTime: text('start_time'),
    /** Planned duration in minutes (used for time blocks, overlap detection & focus timer). */
    durationMinutes: integer('duration_minutes'),
    /** "morning" | "afternoon" | "evening" | "anytime". */
    timeOfDay: text('time_of_day'),
    /** "low" | "medium" | "deep". */
    energyLevel: text('energy_level'),
    /** Habit ID this habit is stacked immediately after ("After X -> Do Y"). */
    stackedAfterHabitId: text('stacked_after_habit_id'),
    /** Measurable target e.g. 20 pages. */
    targetValue: integer('target_value'),
    targetUnit: text('target_unit'),
    /** Busy-day minimum fallback e.g. "Walk 10 mins". */
    minimumLabel: text('minimum_label'),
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
    /** Partial check-in count toward targetValue (e.g. 12 of 20 pages). */
    progressValue: integer('progress_value'),
    /** True when completed via Busy Day minimum fallback. */
    isMinimum: integer('is_minimum', { mode: 'boolean' }).notNull().default(false),
    /** "completed" | "partial" | "frozen". */
    status: text('status').notNull().default('completed'),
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

export const habitOverrides = sqliteTable(
  'habit_overrides',
  {
    id: text('id').primaryKey(),
    habitId: text('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    originalDate: text('original_date').notNull(),
    movedToDate: text('moved_to_date').notNull(),
    startTime: text('start_time'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('habit_overrides_habit_orig_idx').on(table.habitId, table.originalDate),
    index('habit_overrides_user_moved_idx').on(table.userId, table.movedToDate),
  ],
);

export const calendarBusyBlocks = sqliteTable(
  'calendar_busy_blocks',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    date: text('date').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    source: text('source').notNull().default('manual'),
    externalUid: text('external_uid'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('calendar_busy_user_date_idx').on(table.userId, table.date)],
);

export const workoutPlans = sqliteTable(
  'workout_plans',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    goal: text('goal').notNull(),
    fitnessLevel: text('fitness_level').notNull(),
    equipment: text('equipment').notNull(),
    daysPerWeek: integer('days_per_week').notNull().default(5),
    scheduleJson: text('schedule_json').notNull(),
    coachNotes: text('coach_notes').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('workout_plans_user_active_idx').on(table.userId, table.active)],
);

export const workoutLogs = sqliteTable(
  'workout_logs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planId: text('plan_id').references(() => workoutPlans.id, { onDelete: 'set null' }),
    dayIndex: integer('day_index').notNull(),
    focusTitle: text('focus_title').notNull(),
    exercisesCompleted: integer('exercises_completed').notNull().default(0),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    xpEarned: integer('xp_earned').notNull().default(2),
    completedAt: text('completed_at').notNull(),
  },
  (table) => [index('workout_logs_user_date_idx').on(table.userId, table.completedAt)],
);

export type UserRow = typeof users.$inferSelect;
export type RefreshTokenRow = typeof refreshTokens.$inferSelect;
export type HabitRow = typeof habits.$inferSelect;
export type CheckinRow = typeof checkins.$inferSelect;
export type HabitOverrideRow = typeof habitOverrides.$inferSelect;
export type WorkoutPlanRow = typeof workoutPlans.$inferSelect;
export type WorkoutLogRow = typeof workoutLogs.$inferSelect;
export type CalendarBusyBlockRow = typeof calendarBusyBlocks.$inferSelect;
export type AiCacheRow = typeof aiCache.$inferSelect;
export type AiUsageLogRow = typeof aiUsageLogs.$inferSelect;
