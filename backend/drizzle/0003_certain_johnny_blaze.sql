CREATE TABLE `ai_cache` (
	`key` text PRIMARY KEY NOT NULL,
	`namespace` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_cache_expires_idx` ON `ai_cache` (`expires_at`);--> statement-breakpoint
CREATE TABLE `ai_usage_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`month` text NOT NULL,
	`day` text NOT NULL,
	`task` text NOT NULL,
	`model` text NOT NULL,
	`slot_name` text NOT NULL,
	`prompt_tokens` integer DEFAULT 0 NOT NULL,
	`completion_tokens` integer DEFAULT 0 NOT NULL,
	`micro_usd` integer DEFAULT 0 NOT NULL,
	`cached` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ai_usage_month_idx` ON `ai_usage_logs` (`month`);--> statement-breakpoint
CREATE INDEX `ai_usage_user_day_idx` ON `ai_usage_logs` (`user_id`,`day`);