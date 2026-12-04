import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/**
 * PostgreSQL (Neon / PGlite) database schema.
 * Run `npm run db:generate` after changing this file to create SQL migrations in `./drizzle`.
 */

export type WorkWindow = {
  days: number[];
  start: string;
  end: string;
  label?: string;
};

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  /** Always stored lowercase so lookups are unambiguous. */
  email: text('email').notNull().unique(),
  /** Null for accounts that only sign in through Clerk / external provider. */
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  /** Optional preset avatar ID ("preset:...") or R2 storage URL. */
  avatarId: text('avatar_id'),
  /** Optional body metrics entered on login/registration or settings. */
  bodyWeightKg: doublePrecision('body_weight_kg'),
  heightCm: doublePrecision('height_cm'),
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
  useCasesJson: jsonb('use_cases_json').$type<string[]>(),
  /** Explanation of Dove's intelligent tier allocation. */
  tierAllocationReason: text('tier_allocation_reason'),
  /** Onboarding profile captured after sign-up. */
  gender: text('gender'),
  age: integer('age'),
  educationLevel: text('education_level'),
  interestedSkills: jsonb('interested_skills').$type<string[]>(),
  dreamsText: text('dreams_text'),
  onboardingPlanNote: text('onboarding_plan_note'),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  /** Daily availability & vacation mode for deep scheduling. */
  wakeTime: text('wake_time').default('06:30'),
  sleepTime: text('sleep_time').default('22:30'),
  workHoursJson: jsonb('work_hours_json').$type<WorkWindow[]>(),
  calendarIcsUrl: text('calendar_ics_url'),
  vacationStart: text('vacation_start'),
  vacationEnd: text('vacation_end'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const oauthAccounts = pgTable(
  'oauth_accounts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** e.g. "clerk", "google". */
    provider: text('provider').notNull(),
    /** The account's id at the provider (e.g. Clerk user_xxx). */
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

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    revokedAt: text('revoked_at'),
    replacedById: text('replaced_by_id'),
    userAgent: text('user_agent'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('refresh_tokens_user_idx').on(table.userId)],
);

export const habits = pgTable(
  'habits',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    color: text('color'),
    icon: text('icon'),
    scheduleType: text('schedule_type').notNull(),
    daysOfWeek: jsonb('days_of_week').$type<number[]>().notNull(),
    targetPerWeek: integer('target_per_week'),
    intervalDays: integer('interval_days'),
    dayOfMonth: integer('day_of_month'),
    startDate: text('start_date'),
    endDate: text('end_date'),
    startTime: text('start_time'),
    durationMinutes: integer('duration_minutes'),
    timeOfDay: text('time_of_day'),
    energyLevel: text('energy_level'),
    stackedAfterHabitId: text('stacked_after_habit_id'),
    targetValue: integer('target_value'),
    targetUnit: text('target_unit'),
    minimumLabel: text('minimum_label'),
    reminderTime: text('reminder_time'),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('habits_user_idx').on(table.userId)],
);

export const checkins = pgTable(
  'checkins',
  {
    id: text('id').primaryKey(),
    habitId: text('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    note: text('note'),
    progressValue: integer('progress_value'),
    isMinimum: boolean('is_minimum').notNull().default(false),
    status: text('status').notNull().default('completed'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('checkins_habit_date_idx').on(table.habitId, table.date),
    index('checkins_user_date_idx').on(table.userId, table.date),
  ],
);

export const aiCache = pgTable(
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

export const aiUsageLogs = pgTable(
  'ai_usage_logs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    month: text('month').notNull(),
    day: text('day').notNull(),
    task: text('task').notNull(),
    model: text('model').notNull(),
    slotName: text('slot_name').notNull(),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    microUsd: integer('micro_usd').notNull().default(0),
    cached: boolean('cached').notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('ai_usage_month_idx').on(table.month),
    index('ai_usage_user_day_idx').on(table.userId, table.day),
  ],
);

export const habitOverrides = pgTable(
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

export const calendarBusyBlocks = pgTable(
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

export const workoutPlans = pgTable(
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
    active: boolean('active').notNull().default(true),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('workout_plans_user_active_idx').on(table.userId, table.active)],
);

export const workoutLogs = pgTable(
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
