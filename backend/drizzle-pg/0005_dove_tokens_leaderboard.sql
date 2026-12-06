ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "leaderboard_handle" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "show_on_leaderboard" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "referral_code" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "referred_by_user_id" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "xp_total" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "weekly_xp" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "weekly_xp_week" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "full_day_streak" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_full_day_date" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "token_ledger" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "metal" text NOT NULL,
  "delta" integer NOT NULL,
  "power_delta" integer NOT NULL,
  "xp_delta" integer DEFAULT 0 NOT NULL,
  "source" text NOT NULL,
  "idempotency_key" text,
  "description" text NOT NULL,
  "metadata_json" jsonb,
  "created_at" text NOT NULL,
  CONSTRAINT "token_ledger_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "token_ledger_user_created_idx" ON "token_ledger" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "token_ledger_user_idempotency_idx" ON "token_ledger" USING btree ("user_id","idempotency_key");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "token_rewards" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "item_id" text NOT NULL,
  "kind" text NOT NULL,
  "tier_grant" text,
  "discount_percent" integer,
  "bonus_amount" integer DEFAULT 0 NOT NULL,
  "remaining_uses" integer DEFAULT 1 NOT NULL,
  "expires_at" text,
  "consumed_at" text,
  "created_at" text NOT NULL,
  CONSTRAINT "token_rewards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "token_rewards_user_kind_idx" ON "token_rewards" USING btree ("user_id","kind");
--> statement-breakpoint
ALTER TABLE "token_ledger" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "token_ledger_owner_policy" ON "token_ledger";
--> statement-breakpoint
CREATE POLICY "token_ledger_owner_policy" ON "token_ledger" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
--> statement-breakpoint
ALTER TABLE "token_rewards" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "token_rewards_owner_policy" ON "token_rewards";
--> statement-breakpoint
CREATE POLICY "token_rewards_owner_policy" ON "token_rewards" USING (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  NULLIF(current_setting('app.current_user_id', true), '') IS NULL
  OR user_id = current_setting('app.current_user_id', true)
);
