CREATE TABLE `calendar_busy_blocks` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`date` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`external_uid` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `calendar_busy_user_date_idx` ON `calendar_busy_blocks` (`user_id`,`date`);--> statement-breakpoint
CREATE TABLE `habit_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`habit_id` text NOT NULL,
	`user_id` text NOT NULL,
	`original_date` text NOT NULL,
	`moved_to_date` text NOT NULL,
	`start_time` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`habit_id`) REFERENCES `habits`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `habit_overrides_habit_orig_idx` ON `habit_overrides` (`habit_id`,`original_date`);--> statement-breakpoint
CREATE INDEX `habit_overrides_user_moved_idx` ON `habit_overrides` (`user_id`,`moved_to_date`);--> statement-breakpoint
ALTER TABLE `checkins` ADD `progress_value` integer;--> statement-breakpoint
ALTER TABLE `checkins` ADD `is_minimum` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `checkins` ADD `status` text DEFAULT 'completed' NOT NULL;--> statement-breakpoint
ALTER TABLE `habits` ADD `interval_days` integer;--> statement-breakpoint
ALTER TABLE `habits` ADD `day_of_month` integer;--> statement-breakpoint
ALTER TABLE `habits` ADD `start_date` text;--> statement-breakpoint
ALTER TABLE `habits` ADD `end_date` text;--> statement-breakpoint
ALTER TABLE `habits` ADD `start_time` text;--> statement-breakpoint
ALTER TABLE `habits` ADD `duration_minutes` integer;--> statement-breakpoint
ALTER TABLE `habits` ADD `time_of_day` text;--> statement-breakpoint
ALTER TABLE `habits` ADD `energy_level` text;--> statement-breakpoint
ALTER TABLE `habits` ADD `stacked_after_habit_id` text;--> statement-breakpoint
ALTER TABLE `habits` ADD `target_value` integer;--> statement-breakpoint
ALTER TABLE `habits` ADD `target_unit` text;--> statement-breakpoint
ALTER TABLE `habits` ADD `minimum_label` text;--> statement-breakpoint
ALTER TABLE `users` ADD `wake_time` text DEFAULT '06:30';--> statement-breakpoint
ALTER TABLE `users` ADD `sleep_time` text DEFAULT '22:30';--> statement-breakpoint
ALTER TABLE `users` ADD `work_hours_json` text;--> statement-breakpoint
ALTER TABLE `users` ADD `calendar_ics_url` text;--> statement-breakpoint
ALTER TABLE `users` ADD `vacation_start` text;--> statement-breakpoint
ALTER TABLE `users` ADD `vacation_end` text;