-- Scale indexes for high-concurrency search columns + InitPlan-cached RLS policies
CREATE INDEX IF NOT EXISTS "users_referral_code_idx" ON "users" USING btree ("referral_code");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_leaderboard_idx" ON "users" USING btree ("show_on_leaderboard", "xp_total");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_stripe_customer_idx" ON "users" USING btree ("stripe_customer_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_flutterwave_customer_idx" ON "users" USING btree ("flutterwave_customer_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "habits_user_archived_idx" ON "habits" USING btree ("user_id", "archived_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_email_event_idx" ON "audit_email_log" USING btree ("event_type");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "token_rewards_active_idx" ON "token_rewards" USING btree ("user_id", "consumed_at", "expires_at");
--> statement-breakpoint
-- Wrap current_setting(...) in a scalar subquery so PostgreSQL caches it once per query (InitPlan)
DROP POLICY IF EXISTS "users_self_rls" ON "users";
--> statement-breakpoint
CREATE POLICY "users_self_rls" ON "users" USING (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
  OR id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
  OR id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
--> statement-breakpoint
DROP POLICY IF EXISTS "oauth_accounts_user_rls" ON "oauth_accounts";
--> statement-breakpoint
CREATE POLICY "oauth_accounts_user_rls" ON "oauth_accounts" USING (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
  OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
  OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
--> statement-breakpoint
DROP POLICY IF EXISTS "refresh_tokens_user_rls" ON "refresh_tokens";
--> statement-breakpoint
CREATE POLICY "refresh_tokens_user_rls" ON "refresh_tokens" USING (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
  OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
  OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
--> statement-breakpoint
DROP POLICY IF EXISTS "payment_transactions_owner_policy" ON "payment_transactions";
--> statement-breakpoint
CREATE POLICY "payment_transactions_owner_policy" ON "payment_transactions" USING (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
  OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
  OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
--> statement-breakpoint
DROP POLICY IF EXISTS "ai_cache_server_rls" ON "ai_cache";
--> statement-breakpoint
CREATE POLICY "ai_cache_server_rls" ON "ai_cache" USING (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
) WITH CHECK (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
);
--> statement-breakpoint
DROP POLICY IF EXISTS "payment_webhook_events_server_rls" ON "payment_webhook_events";
--> statement-breakpoint
CREATE POLICY "payment_webhook_events_server_rls" ON "payment_webhook_events" USING (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
) WITH CHECK (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
);
--> statement-breakpoint
DROP POLICY IF EXISTS "dmca_notices_server_rls" ON "dmca_notices";
--> statement-breakpoint
CREATE POLICY "dmca_notices_server_rls" ON "dmca_notices" USING (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
) WITH CHECK (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
);
