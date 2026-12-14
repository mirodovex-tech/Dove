CREATE TABLE "whatsapp_business_connections" (
 "id" text PRIMARY KEY, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "waba_id" text NOT NULL, "phone_number_id" text NOT NULL,
 "status" text NOT NULL DEFAULT 'disabled', "approval_version" text, "approved_at" text, "expires_at" text, "created_at" text NOT NULL,
 CONSTRAINT "whatsapp_connection_status_check" CHECK ("status" IN ('disabled', 'active', 'revoked'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_connection_phone_idx" ON "whatsapp_business_connections" ("phone_number_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_connection_owner_idx" ON "whatsapp_business_connections" ("id", "user_id");
--> statement-breakpoint
CREATE TABLE "whatsapp_webhook_inbox" (
 "id" text PRIMARY KEY, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "connection_id" text NOT NULL REFERENCES "whatsapp_business_connections"("id") ON DELETE CASCADE,
 "event_key" text NOT NULL, "kind" text NOT NULL, "payload" text NOT NULL,
 "state" text NOT NULL DEFAULT 'quarantined', "received_at" text NOT NULL, "expires_at" text NOT NULL,
 CONSTRAINT "whatsapp_inbox_owner_fk" FOREIGN KEY ("connection_id", "user_id") REFERENCES "whatsapp_business_connections"("id", "user_id") ON DELETE CASCADE,
 CONSTRAINT "whatsapp_inbox_kind_check" CHECK ("kind" IN ('message', 'status')),
 CONSTRAINT "whatsapp_inbox_state_check" CHECK ("state" = 'quarantined')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_inbox_connection_event_idx" ON "whatsapp_webhook_inbox" ("connection_id", "event_key");
--> statement-breakpoint
CREATE INDEX "whatsapp_inbox_user_idx" ON "whatsapp_webhook_inbox" ("user_id", "received_at");
--> statement-breakpoint
CREATE INDEX "whatsapp_inbox_expiry_idx" ON "whatsapp_webhook_inbox" ("expires_at");
--> statement-breakpoint
ALTER TABLE "whatsapp_business_connections" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "whatsapp_connections_user_rls" ON "whatsapp_business_connections" USING (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
--> statement-breakpoint
ALTER TABLE "whatsapp_webhook_inbox" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "whatsapp_inbox_user_rls" ON "whatsapp_webhook_inbox" USING (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
) WITH CHECK (
 (SELECT NULLIF(current_setting('app.current_user_id', true), '')) IS NULL OR user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), ''))
);
