DROP POLICY IF EXISTS "payment_transactions_owner_policy" ON "payment_transactions";
--> statement-breakpoint
CREATE POLICY "payment_transactions_owner_policy" ON "payment_transactions" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
ALTER TABLE "ai_cache" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "ai_cache_server_rls" ON "ai_cache";
--> statement-breakpoint
CREATE POLICY "ai_cache_server_rls" ON "ai_cache" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
);
--> statement-breakpoint
ALTER TABLE "payment_webhook_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "payment_webhook_events_server_rls" ON "payment_webhook_events";
--> statement-breakpoint
CREATE POLICY "payment_webhook_events_server_rls" ON "payment_webhook_events" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
);
--> statement-breakpoint
ALTER TABLE "dmca_notices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "dmca_notices_server_rls" ON "dmca_notices";
--> statement-breakpoint
CREATE POLICY "dmca_notices_server_rls" ON "dmca_notices" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
);
