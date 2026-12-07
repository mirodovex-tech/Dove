-- Security audit hardening: JWT invalidation boundary + 30-minute single-use password reset tokens
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_valid_after" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" text NOT NULL,
	"used_at" text,
	"created_at" text NOT NULL,
	CONSTRAINT "password_reset_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "password_reset_tokens_user_idx" ON "password_reset_tokens" USING btree ("user_id");
--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "password_reset_tokens_user_rls" ON "password_reset_tokens";
--> statement-breakpoint
CREATE POLICY "password_reset_tokens_user_rls" ON "password_reset_tokens" USING (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
  OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
  (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
  OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
