CREATE TABLE `campaign_rulings` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`text` text NOT NULL,
	`is_private` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_rulings_campaign_created` ON `campaign_rulings` (`campaign_id`,`created_at`);