CREATE TABLE "connected_apps" (
 "id" text PRIMARY KEY, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "provider" text NOT NULL, "subject" text NOT NULL, "email" text NOT NULL, "scopes" jsonb NOT NULL,
 "access_token" text NOT NULL, "refresh_token" text NOT NULL, "expires_at" text NOT NULL,
 "version" text NOT NULL, "status" text NOT NULL DEFAULT 'connected', "created_at" text NOT NULL, "updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "connected_apps_user_provider_idx" ON "connected_apps" ("user_id", "provider");
--> statement-breakpoint
CREATE TABLE "connection_requests" (
 "id" text PRIMARY KEY, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "provider" text NOT NULL, "session_hash" text NOT NULL, "account_version" text NOT NULL,
 "grant" text, "expires_at" text NOT NULL, "used_at" text, "created_at" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "connection_requests_user_idx" ON "connection_requests" ("user_id");
--> statement-breakpoint
CREATE TABLE "connector_actions" (
 "id" text PRIMARY KEY, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "connection_id" text NOT NULL, "connection_version" text NOT NULL, "provider" text NOT NULL,
 "payload" text NOT NULL, "status" text NOT NULL DEFAULT 'pending', "result" text,
 "expires_at" text NOT NULL, "created_at" text NOT NULL, "updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "connector_actions_user_idx" ON "connector_actions" ("user_id", "status");
--> statement-breakpoint
ALTER TABLE "connected_apps" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "connected_apps_user_rls" ON "connected_apps" USING (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
--> statement-breakpoint
ALTER TABLE "connection_requests" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "connection_requests_user_rls" ON "connection_requests" USING (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
--> statement-breakpoint
ALTER TABLE "connector_actions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "connector_actions_user_rls" ON "connector_actions" USING (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
