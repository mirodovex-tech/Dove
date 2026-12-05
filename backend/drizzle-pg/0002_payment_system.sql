ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "payment_provider" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "billing_cycle" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "flutterwave_customer_id" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "flutterwave_subscription_id" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "subscription_current_period_end" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payment_transactions" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "provider" text NOT NULL,
  "provider_session_id" text,
  "provider_transaction_id" text,
  "tx_ref" text NOT NULL UNIQUE,
  "tier" text NOT NULL,
  "billing_cycle" text NOT NULL,
  "amount_cents" integer NOT NULL,
  "currency" text DEFAULT 'USD' NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "receipt_url" text,
  "failure_reason" text,
  "paid_at" text,
  "created_at" text NOT NULL,
  "updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_transactions_user_idx" ON "payment_transactions" ("user_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_transactions_session_idx" ON "payment_transactions" ("provider_session_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payment_webhook_events" (
  "id" text PRIMARY KEY NOT NULL,
  "provider" text NOT NULL,
  "event_id" text NOT NULL,
  "event_type" text NOT NULL,
  "processed_at" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payment_webhook_provider_event_idx" ON "payment_webhook_events" ("provider", "event_id");
--> statement-breakpoint
ALTER TABLE "payment_transactions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "payment_transactions_owner_policy" ON "payment_transactions";
--> statement-breakpoint
CREATE POLICY "payment_transactions_owner_policy" ON "payment_transactions"
  USING ("user_id" = COALESCE(current_setting('app.current_user_id', true), "user_id"))
  WITH CHECK ("user_id" = COALESCE(current_setting('app.current_user_id', true), "user_id"));
