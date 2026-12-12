ALTER TABLE `campaigns` ADD `deleted_at` integer;
--> statement-breakpoint
INSERT OR IGNORE INTO `app_maintenance` (`id`, `completed_at`)
VALUES ('campaign-trash-v1', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
