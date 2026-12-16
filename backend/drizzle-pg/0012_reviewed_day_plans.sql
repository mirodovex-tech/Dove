CREATE TABLE "day_plans" (
 "id" text PRIMARY KEY,
 "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "date" text NOT NULL,
 "request_id" text NOT NULL,
 "payload" text NOT NULL,
 "version" integer NOT NULL DEFAULT 1 CHECK ("version" > 0),
 "created_at" text NOT NULL,
 "updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "day_plans_user_date_idx" ON "day_plans" ("user_id", "date");
--> statement-breakpoint
CREATE UNIQUE INDEX "day_plans_user_request_idx" ON "day_plans" ("user_id", "request_id");
--> statement-breakpoint
ALTER TABLE "day_plans" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "day_plans_user_rls" ON "day_plans" USING (
 user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
--> statement-breakpoint
REVOKE ALL ON "day_plans" FROM PUBLIC;
--> statement-breakpoint
DO $$ DECLARE role_name text; BEGIN
 FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') LOOP
  EXECUTE format('REVOKE ALL ON "day_plans" FROM %I', role_name);
 END LOOP;
END $$;
