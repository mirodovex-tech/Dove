CREATE TABLE "dove_memory_settings" (
 "user_id" text PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
 "enabled" boolean NOT NULL DEFAULT false,
 "updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dove_memories" (
 "id" text PRIMARY KEY,
 "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "content" text NOT NULL,
 "created_at" text NOT NULL,
 "updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "dove_memories_user_idx" ON "dove_memories" ("user_id");
--> statement-breakpoint
ALTER TABLE "dove_memory_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "dove_memory_settings_user_rls" ON "dove_memory_settings" USING (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
 OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
 OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
--> statement-breakpoint
ALTER TABLE "dove_memories" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "dove_memories_user_rls" ON "dove_memories" USING (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
 OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL
 OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
