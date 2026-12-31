ALTER TABLE `bank_links` ADD `awaits_start` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `bank_links` ADD `missed_from` integer;--> statement-breakpoint
ALTER TABLE `bank_links` ADD `missed_to` integer;--> statement-breakpoint
ALTER TABLE `bank_links` ADD `missed_at` integer;