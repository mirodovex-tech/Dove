-- ONLY project yyueancjykiyorfmwuch, private staging; user-authorized additive alignment.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SELECT pg_advisory_xact_lock(648392, 1);
DO $$
BEGIN
  IF (SELECT count(*) FROM drizzle.__drizzle_migrations) <> 11
     OR (SELECT md5(string_agg(hash || ':' || created_at::text, ',' ORDER BY created_at, id)) FROM drizzle.__drizzle_migrations) <> 'ff0b5cf3136b4fb2f8c3b8a9e6dc7f53'
     OR (SELECT count(*) FROM pg_tables WHERE schemaname='dove_private') <> 26
     OR to_regclass('dove_private.whatsapp_business_connections') IS NOT NULL
     OR to_regclass('dove_private.whatsapp_webhook_inbox') IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dove_staging_app')
  THEN RAISE EXCEPTION 'Unexpected staging baseline; no changes applied'; END IF;
END $$;
SET LOCAL search_path = dove_private, pg_catalog, pg_temp;
CREATE TABLE "whatsapp_business_connections" (
 "id" text PRIMARY KEY, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "waba_id" text NOT NULL, "phone_number_id" text NOT NULL,
 "status" text NOT NULL DEFAULT 'disabled', "approval_version" text, "approved_at" text, "expires_at" text, "created_at" text NOT NULL,
 CONSTRAINT "whatsapp_connection_status_check" CHECK ("status" IN ('disabled', 'active', 'revoked'))
);

CREATE UNIQUE INDEX "whatsapp_connection_phone_idx" ON "whatsapp_business_connections" ("phone_number_id");

CREATE UNIQUE INDEX "whatsapp_connection_owner_idx" ON "whatsapp_business_connections" ("id", "user_id");

CREATE TABLE "whatsapp_webhook_inbox" (
 "id" text PRIMARY KEY, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "connection_id" text NOT NULL REFERENCES "whatsapp_business_connections"("id") ON DELETE CASCADE,
 "event_key" text NOT NULL, "kind" text NOT NULL, "payload" text NOT NULL,
 "state" text NOT NULL DEFAULT 'quarantined', "received_at" text NOT NULL, "expires_at" text NOT NULL,
 CONSTRAINT "whatsapp_inbox_owner_fk" FOREIGN KEY ("connection_id", "user_id") REFERENCES "whatsapp_business_connections"("id", "user_id") ON DELETE CASCADE,
 CONSTRAINT "whatsapp_inbox_kind_check" CHECK ("kind" IN ('message', 'status')),
 CONSTRAINT "whatsapp_inbox_state_check" CHECK ("state" = 'quarantined')
);

CREATE UNIQUE INDEX "whatsapp_inbox_connection_event_idx" ON "whatsapp_webhook_inbox" ("connection_id", "event_key");

CREATE INDEX "whatsapp_inbox_user_idx" ON "whatsapp_webhook_inbox" ("user_id", "received_at");

CREATE INDEX "whatsapp_inbox_expiry_idx" ON "whatsapp_webhook_inbox" ("expires_at");

ALTER TABLE "whatsapp_business_connections" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "whatsapp_connections_user_rls" ON "whatsapp_business_connections" USING (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);

ALTER TABLE "whatsapp_webhook_inbox" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "whatsapp_inbox_user_rls" ON "whatsapp_webhook_inbox" USING (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);

REVOKE ALL ON TABLE dove_private.whatsapp_business_connections, dove_private.whatsapp_webhook_inbox FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE dove_private.whatsapp_business_connections, dove_private.whatsapp_webhook_inbox TO dove_staging_runtime;
INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('5acc9e195dcc59aa7a0dd445b1fe2f93cf16257e2b52507f3edb9521548e30ee', 1797170516935);
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_tables WHERE schemaname='dove_private') <> 28
     OR EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='dove_private' AND NOT rowsecurity)
     OR (SELECT count(*) FROM drizzle.__drizzle_migrations) <> 12
     OR has_schema_privilege('anon','dove_private','USAGE')
     OR has_schema_privilege('authenticated','dove_private','USAGE')
     OR has_schema_privilege('service_role','dove_private','USAGE')
  THEN RAISE EXCEPTION 'Staging alignment postcondition failed'; END IF;
END $$;
COMMIT;
