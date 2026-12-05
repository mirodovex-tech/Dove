ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "accepted_terms_at" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "terms_version" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "age_verified_at" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "birth_year" integer;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "stripe_customer_id" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "stripe_subscription_id" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "subscription_cancel_at_period_end" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "content_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"reporter_user_id" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"reported_user_id" text,
	"reason" text NOT NULL,
	"details" text,
	"content_snapshot" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "blocked_users" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"blocked_target_id" text NOT NULL,
	"blocked_label" text,
	"reason" text,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "dmca_notices" (
	"id" text PRIMARY KEY NOT NULL,
	"claimant_name" text NOT NULL,
	"claimant_email" text NOT NULL,
	"work_description" text NOT NULL,
	"infringing_location" text NOT NULL,
	"good_faith_statement" boolean NOT NULL,
	"accuracy_statement" boolean NOT NULL,
	"signature" text NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_email_log" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"event_type" text NOT NULL,
	"recipient_email" text NOT NULL,
	"subject" text NOT NULL,
	"delivered" boolean DEFAULT false NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "content_reports_reporter_idx" ON "content_reports" USING btree ("reporter_user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "blocked_users_pair_idx" ON "blocked_users" USING btree ("user_id", "blocked_target_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_email_user_idx" ON "audit_email_log" USING btree ("user_id");
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "oauth_accounts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "refresh_tokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "habits" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "checkins" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "habit_overrides" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "calendar_busy_blocks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "workout_plans" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "workout_logs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ai_usage_logs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "content_reports" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "blocked_users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "audit_email_log" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "users_self_rls" ON "users";
--> statement-breakpoint
CREATE POLICY "users_self_rls" ON "users" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "oauth_accounts_user_rls" ON "oauth_accounts";
--> statement-breakpoint
CREATE POLICY "oauth_accounts_user_rls" ON "oauth_accounts" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "refresh_tokens_user_rls" ON "refresh_tokens";
--> statement-breakpoint
CREATE POLICY "refresh_tokens_user_rls" ON "refresh_tokens" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "habits_user_rls" ON "habits";
--> statement-breakpoint
CREATE POLICY "habits_user_rls" ON "habits" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "checkins_user_rls" ON "checkins";
--> statement-breakpoint
CREATE POLICY "checkins_user_rls" ON "checkins" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "habit_overrides_user_rls" ON "habit_overrides";
--> statement-breakpoint
CREATE POLICY "habit_overrides_user_rls" ON "habit_overrides" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "calendar_busy_blocks_user_rls" ON "calendar_busy_blocks";
--> statement-breakpoint
CREATE POLICY "calendar_busy_blocks_user_rls" ON "calendar_busy_blocks" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "workout_plans_user_rls" ON "workout_plans";
--> statement-breakpoint
CREATE POLICY "workout_plans_user_rls" ON "workout_plans" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "workout_logs_user_rls" ON "workout_logs";
--> statement-breakpoint
CREATE POLICY "workout_logs_user_rls" ON "workout_logs" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "ai_usage_logs_user_rls" ON "ai_usage_logs";
--> statement-breakpoint
CREATE POLICY "ai_usage_logs_user_rls" ON "ai_usage_logs" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "content_reports_user_rls" ON "content_reports";
--> statement-breakpoint
CREATE POLICY "content_reports_user_rls" ON "content_reports" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR reporter_user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR reporter_user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "blocked_users_user_rls" ON "blocked_users";
--> statement-breakpoint
CREATE POLICY "blocked_users_user_rls" ON "blocked_users" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
DROP POLICY IF EXISTS "audit_email_log_user_rls" ON "audit_email_log";
--> statement-breakpoint
CREATE POLICY "audit_email_log_user_rls" ON "audit_email_log" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
