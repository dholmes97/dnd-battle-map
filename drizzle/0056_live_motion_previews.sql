CREATE TABLE `encounter_live_previews` (
	`encounter_id` text NOT NULL,
	`token_id` text NOT NULL,
	`participant_id` text NOT NULL,
	`participant_name` text NOT NULL,
	`x` real NOT NULL,
	`y` real NOT NULL,
	`altitude` integer DEFAULT 0 NOT NULL,
	`spell_cone_direction` real,
	`spell_cone_range` real,
	`spell_cone_angle` real,
	`spell_area_size` text,
	`updated_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY(`encounter_id`, `token_id`),
	FOREIGN KEY (`encounter_id`) REFERENCES `encounters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_encounter_live_previews_encounter_expires` ON `encounter_live_previews` (`encounter_id`,`expires_at`);
--> statement-breakpoint
CREATE TRIGGER `limit_encounter_live_previews_insert`
BEFORE INSERT ON `encounter_live_previews`
WHEN NOT EXISTS (
	SELECT 1 FROM `encounter_live_previews`
	WHERE `encounter_id` = NEW.`encounter_id` AND `token_id` = NEW.`token_id`
) AND (SELECT COUNT(*) FROM `encounter_live_previews` WHERE `encounter_id` = NEW.`encounter_id`) >= 64
BEGIN
	SELECT RAISE(ABORT, 'resource_limit:encounter_live_previews');
END;
--> statement-breakpoint
INSERT OR IGNORE INTO `app_maintenance` (`id`, `completed_at`)
VALUES ('live-motion-previews-v1', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
