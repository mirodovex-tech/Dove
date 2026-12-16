import { sql } from 'drizzle-orm';
import {
  boolean,
  customType,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { decryptAtRest, encryptAtRest } from '../lib/crypto.js';

/**
 * Transparent AES-256-GCM field-level encryption at rest.
 * Stored as `enc:v1:<iv>:<tag>:<ciphertext>` in PostgreSQL `text` columns,
 * while reading/writing plain strings seamlessly in application code.
 */
const encryptedText = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'text';
  },
  toDriver(value: string): string {
    return encryptAtRest(value);
  },
  fromDriver(value: string): string {
    return decryptAtRest(value);
  },
});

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

export const users = pgTable(
  'users',
  {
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
    /** "free" | "mid" | "plus" | "ultra". */
    subscriptionTier: text('subscription_tier').notNull().default('free'),
    subscriptionUpdatedAt: text('subscription_updated_at'),
    /** "chat" | "coach" | "business" | "secretary" */
    primaryMode: text('primary_mode').notNull().default('coach'),
    /** Ticked subset of the 10 purpose options. */
    useCasesJson: jsonb('use_cases_json').$type<string[]>(),
    /** Explanation of Dove's intelligent tier allocation. */
    tierAllocationReason: encryptedText('tier_allocation_reason'),
    /** Onboarding profile captured after sign-up. */
    gender: text('gender'),
    age: integer('age'),
    educationLevel: text('education_level'),
    interestedSkills: jsonb('interested_skills').$type<string[]>(),
    dreamsText: encryptedText('dreams_text'),
    onboardingPlanNote: encryptedText('onboarding_plan_note'),
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    /** Daily availability & vacation mode for deep scheduling. */
    wakeTime: text('wake_time').default('06:30'),
    sleepTime: text('sleep_time').default('22:30'),
    workHoursJson: jsonb('work_hours_json').$type<WorkWindow[]>(),
    calendarIcsUrl: encryptedText('calendar_ics_url'),
    vacationStart: text('vacation_start'),
    vacationEnd: text('vacation_end'),
    /** Legal, COPPA & billing compliance fields. */
    acceptedTermsAt: text('accepted_terms_at'),
    termsVersion: text('terms_version'),
    ageVerifiedAt: text('age_verified_at'),
    birthYear: integer('birth_year'),
    stripeCustomerId: text('stripe_customer_id'),
    stripeSubscriptionId: text('stripe_subscription_id'),
    paymentProvider: text('payment_provider'),
    billingCycle: text('billing_cycle'),
    flutterwaveCustomerId: text('flutterwave_customer_id'),
    flutterwaveSubscriptionId: text('flutterwave_subscription_id'),
    subscriptionCurrentPeriodEnd: text('subscription_current_period_end'),
    subscriptionCancelAtPeriodEnd: boolean('subscription_cancel_at_period_end')
      .notNull()
      .default(false),
    /** Dove Tokens, XP Leagues & Referral Profile */
    leaderboardHandle: text('leaderboard_handle'),
    showOnLeaderboard: boolean('show_on_leaderboard').notNull().default(true),
    referralCode: text('referral_code'),
    referredByUserId: text('referred_by_user_id'),
    xpTotal: integer('xp_total').notNull().default(0),
    weeklyXp: integer('weekly_xp').notNull().default(0),
    weeklyXpWeek: text('weekly_xp_week'),
    fullDayStreak: integer('full_day_streak').notNull().default(0),
    lastFullDayDate: text('last_full_day_date'),
    /** Epoch ISO timestamp before which JWT access tokens are rejected (set on password change/reset). */
    tokenValidAfter: text('token_valid_after'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('users_referral_code_idx').on(table.referralCode),
    index('users_leaderboard_idx').on(table.showOnLeaderboard, table.xpTotal),
    index('users_stripe_customer_idx').on(table.stripeCustomerId),
    index('users_flutterwave_customer_idx').on(table.flutterwaveCustomerId),
  ],
);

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
    uniqueIndex('oauth_accounts_provider_account_idx').on(table.provider, table.providerAccountId),
    index('oauth_accounts_user_idx').on(table.userId),
    uniqueIndex('oauth_accounts_google_user_idx')
      .on(table.userId)
      .where(sql`${table.provider} = 'google'`),
  ],
);

/** One-use, short-lived proof that a native account owner reconfirmed their password. */
export const oauthLinkRequests = pgTable(
  'oauth_link_requests',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionHash: text('session_hash').notNull(),
    accountVersion: text('account_version').notNull(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('oauth_link_requests_user_idx').on(table.userId),
    index('oauth_link_requests_expiry_idx').on(table.expiresAt),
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

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('password_reset_tokens_user_idx').on(table.userId)],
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
  (table) => [
    index('habits_user_idx').on(table.userId),
    index('habits_user_archived_idx').on(table.userId, table.archivedAt),
  ],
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
    note: encryptedText('note'),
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
    value: encryptedText('value').notNull(),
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
    title: encryptedText('title').notNull(),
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
    coachNotes: encryptedText('coach_notes').notNull(),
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

export const contentReports = pgTable(
  'content_reports',
  {
    id: text('id').primaryKey(),
    reporterUserId: text('reporter_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    reportedUserId: text('reported_user_id'),
    reason: text('reason').notNull(),
    details: encryptedText('details'),
    contentSnapshot: encryptedText('content_snapshot'),
    status: text('status').notNull().default('open'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('content_reports_reporter_idx').on(table.reporterUserId)],
);

export const blockedUsers = pgTable(
  'blocked_users',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedTargetId: text('blocked_target_id').notNull(),
    blockedLabel: text('blocked_label'),
    reason: encryptedText('reason'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [uniqueIndex('blocked_users_pair_idx').on(table.userId, table.blockedTargetId)],
);

export const dmcaNotices = pgTable('dmca_notices', {
  id: text('id').primaryKey(),
  claimantName: encryptedText('claimant_name').notNull(),
  claimantEmail: encryptedText('claimant_email').notNull(),
  workDescription: encryptedText('work_description').notNull(),
  infringingLocation: encryptedText('infringing_location').notNull(),
  goodFaithStatement: boolean('good_faith_statement').notNull(),
  accuracyStatement: boolean('accuracy_statement').notNull(),
  signature: encryptedText('signature').notNull(),
  status: text('status').notNull().default('received'),
  createdAt: text('created_at').notNull(),
});

export const auditEmailLog = pgTable(
  'audit_email_log',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    eventType: text('event_type').notNull(),
    recipientEmail: encryptedText('recipient_email').notNull(),
    subject: text('subject').notNull(),
    delivered: boolean('delivered').notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('audit_email_user_idx').on(table.userId),
    index('audit_email_event_idx').on(table.eventType),
  ],
);

export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // 'stripe' | 'flutterwave' | 'sandbox'
    providerSessionId: text('provider_session_id'),
    providerTransactionId: text('provider_transaction_id'),
    txRef: text('tx_ref').notNull().unique(),
    tier: text('tier').notNull(), // 'mid' | 'plus' | 'ultra'
    billingCycle: text('billing_cycle').notNull(), // 'monthly' | 'annual'
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('USD'),
    status: text('status').notNull().default('pending'), // 'pending' | 'paid' | 'failed' | 'cancelled'
    receiptUrl: text('receipt_url'),
    failureReason: text('failure_reason'),
    paidAt: text('paid_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('payment_transactions_user_idx').on(table.userId, table.createdAt),
    index('payment_transactions_session_idx').on(table.providerSessionId),
  ],
);

export const paymentWebhookEvents = pgTable(
  'payment_webhook_events',
  {
    id: text('id').primaryKey(),
    provider: text('provider').notNull(),
    eventId: text('event_id').notNull(),
    eventType: text('event_type').notNull(),
    processedAt: text('processed_at').notNull(),
  },
  (table) => [uniqueIndex('payment_webhook_provider_event_idx').on(table.provider, table.eventId)],
);

export const tokenLedger = pgTable(
  'token_ledger',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    metal: text('metal').notNull(), // 'wood' | 'bronze' | 'silver' | 'gold'
    delta: integer('delta').notNull(),
    powerDelta: integer('power_delta').notNull(),
    xpDelta: integer('xp_delta').notNull().default(0),
    source: text('source').notNull(),
    idempotencyKey: text('idempotency_key'),
    description: text('description').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('token_ledger_user_created_idx').on(table.userId, table.createdAt),
    uniqueIndex('token_ledger_user_idempotency_idx').on(table.userId, table.idempotencyKey),
  ],
);

export const tokenRewards = pgTable(
  'token_rewards',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    kind: text('kind').notNull(), // 'tier_pass' | 'quota_boost' | 'discount_coupon' | 'rank_boost' | 'cosmetic_crown'
    tierGrant: text('tier_grant'),
    discountPercent: integer('discount_percent'),
    bonusAmount: integer('bonus_amount').notNull().default(0),
    remainingUses: integer('remaining_uses').notNull().default(1),
    expiresAt: text('expires_at'),
    consumedAt: text('consumed_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('token_rewards_user_kind_idx').on(table.userId, table.kind),
    index('token_rewards_active_idx').on(table.userId, table.consumedAt, table.expiresAt),
  ],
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
export type ContentReportRow = typeof contentReports.$inferSelect;
export type BlockedUserRow = typeof blockedUsers.$inferSelect;
export type DmcaNoticeRow = typeof dmcaNotices.$inferSelect;
export type AuditEmailLogRow = typeof auditEmailLog.$inferSelect;
export type PaymentTransactionRow = typeof paymentTransactions.$inferSelect;
export type PaymentWebhookEventRow = typeof paymentWebhookEvents.$inferSelect;
export type TokenLedgerRow = typeof tokenLedger.$inferSelect;
export type TokenRewardRow = typeof tokenRewards.$inferSelect;

/** Explicit, per-account opt-in; no automatic extraction from conversations. */
export const doveMemorySettings = pgTable('dove_memory_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
  updatedAt: text('updated_at').notNull(),
});
export const doveMemories = pgTable(
  'dove_memories',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    content: encryptedText('content').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('dove_memories_user_idx').on(table.userId)],
);

/** Per-user service authorization, deliberately separate from sign-in identities. */
export const connectedApps = pgTable(
  'connected_apps',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    subject: text('subject').notNull(),
    email: text('email').notNull(),
    scopes: jsonb('scopes').$type<string[]>().notNull(),
    accessToken: encryptedText('access_token').notNull(),
    refreshToken: encryptedText('refresh_token').notNull(),
    expiresAt: text('expires_at').notNull(),
    version: text('version').notNull(),
    status: text('status').notNull().default('connected'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('connected_apps_user_provider_idx').on(t.userId, t.provider)],
);
export const connectionRequests = pgTable(
  'connection_requests',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    sessionHash: text('session_hash').notNull(),
    accountVersion: text('account_version').notNull(),
    grant: encryptedText('grant'),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('connection_requests_user_idx').on(t.userId)],
);
export const connectorActions = pgTable(
  'connector_actions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id').notNull(),
    connectionVersion: text('connection_version').notNull(),
    provider: text('provider').notNull(),
    payload: encryptedText('payload').notNull(),
    status: text('status').notNull().default('pending'),
    result: encryptedText('result'),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('connector_actions_user_idx').on(t.userId, t.status)],
);

/** Server-created asset ownership; no public write endpoint or token storage. */
export const whatsAppBusinessConnections = pgTable(
  'whatsapp_business_connections',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    wabaId: text('waba_id').notNull(),
    phoneNumberId: text('phone_number_id').notNull(),
    status: text('status').notNull().default('disabled'),
    approvalVersion: text('approval_version'),
    approvedAt: text('approved_at'),
    expiresAt: text('expires_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('whatsapp_connection_phone_idx').on(table.phoneNumberId),
    uniqueIndex('whatsapp_connection_owner_idx').on(table.id, table.userId),
  ],
);

/** Quarantined receipt only; NOT a task or permission to reply. Payload uses
 * existing field encryption, with no encryption key/algorithm changes. */
export const whatsAppWebhookInbox = pgTable(
  'whatsapp_webhook_inbox',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id')
      .notNull()
      .references(() => whatsAppBusinessConnections.id, { onDelete: 'cascade' }),
    eventKey: text('event_key').notNull(),
    kind: text('kind').notNull(),
    payload: encryptedText('payload').notNull(),
    state: text('state').notNull().default('quarantined'),
    receivedAt: text('received_at').notNull(),
    expiresAt: text('expires_at').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'whatsapp_inbox_owner_fk',
      columns: [table.connectionId, table.userId],
      foreignColumns: [whatsAppBusinessConnections.id, whatsAppBusinessConnections.userId],
    }).onDelete('cascade'),
    uniqueIndex('whatsapp_inbox_connection_event_idx').on(table.connectionId, table.eventKey),
    index('whatsapp_inbox_user_idx').on(table.userId, table.receivedAt),
    index('whatsapp_inbox_expiry_idx').on(table.expiresAt),
  ],
);

/** One reviewed focus plan per account-local date. The encrypted payload holds
 * one-off task state and immutable save intent; recurring items link to habits.
 * A durable request receipt prevents replay from recreating removed habits.
 */
export const dayPlans = pgTable(
  'day_plans',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    requestId: text('request_id').notNull(),
    payload: encryptedText('payload').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('day_plans_user_date_idx').on(table.userId, table.date),
    uniqueIndex('day_plans_user_request_idx').on(table.userId, table.requestId),
  ],
);
