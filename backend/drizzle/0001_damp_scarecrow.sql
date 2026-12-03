ALTER TABLE `users` ADD `subscription_tier` text DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `subscription_updated_at` text;