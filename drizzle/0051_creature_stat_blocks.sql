CREATE TABLE `creature_stat_blocks` (
	`creature_catalog_id` text PRIMARY KEY NOT NULL,
	`rules_family` text NOT NULL,
	`source_release` text,
	`source_title` text NOT NULL,
	`source_publisher` text,
	`source_url` text,
	`source_locator` text,
	`license` text NOT NULL,
	`attribution` text,
	`adaptation_notes` text,
	`stat_block_json` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`creature_catalog_id`) REFERENCES `creature_catalog`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "creature_stat_blocks_source_location" CHECK("creature_stat_blocks"."source_url" IS NOT NULL OR "creature_stat_blocks"."source_locator" IS NOT NULL),
	CONSTRAINT "creature_stat_blocks_document" CHECK("creature_stat_blocks"."stat_block_json" IS NULL OR (
      "creature_stat_blocks"."source_release" IS NOT NULL AND json_valid("creature_stat_blocks"."stat_block_json") AND
      length(CAST("creature_stat_blocks"."stat_block_json" AS BLOB)) <= 49152
    ))
);
