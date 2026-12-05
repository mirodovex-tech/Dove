UPDATE "users" SET "subscription_tier" = 'ultra' WHERE "subscription_tier" = 'business';
--> statement-breakpoint
UPDATE "payment_transactions" SET "tier" = 'ultra' WHERE "tier" = 'business';
