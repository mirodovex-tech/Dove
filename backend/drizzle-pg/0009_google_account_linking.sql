CREATE UNIQUE INDEX "oauth_accounts_google_user_idx" ON "oauth_accounts" ("user_id") WHERE "provider" = 'google';
--> statement-breakpoint
CREATE TABLE "oauth_link_requests" (
 "id" text PRIMARY KEY,
 "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "session_hash" text NOT NULL,
 "account_version" text NOT NULL,
 "expires_at" text NOT NULL,
 "used_at" text,
 "created_at" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "oauth_link_requests_user_idx" ON "oauth_link_requests" ("user_id");
--> statement-breakpoint
CREATE INDEX "oauth_link_requests_expiry_idx" ON "oauth_link_requests" ("expires_at");
--> statement-breakpoint
ALTER TABLE "oauth_link_requests" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "oauth_link_requests_user_rls" ON "oauth_link_requests" USING (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
 OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
 OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
