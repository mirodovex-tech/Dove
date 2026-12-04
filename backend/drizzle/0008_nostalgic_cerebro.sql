ALTER TABLE `users` ADD `primary_mode` text DEFAULT 'coach' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `use_cases_json` text;--> statement-breakpoint
ALTER TABLE `users` ADD `tier_allocation_reason` text;