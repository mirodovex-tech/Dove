ALTER TABLE `users` ADD `gender` text;--> statement-breakpoint
ALTER TABLE `users` ADD `age` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `education_level` text;--> statement-breakpoint
ALTER TABLE `users` ADD `interested_skills` text;--> statement-breakpoint
ALTER TABLE `users` ADD `dreams_text` text;--> statement-breakpoint
ALTER TABLE `users` ADD `onboarding_plan_note` text;--> statement-breakpoint
ALTER TABLE `users` ADD `onboarding_completed` integer DEFAULT false NOT NULL;