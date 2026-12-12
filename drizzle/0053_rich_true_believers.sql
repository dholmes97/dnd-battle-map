ALTER TABLE `campaign_characters` ADD `hero_json` text;--> statement-breakpoint
ALTER TABLE `campaign_memberships` ADD `hero_draft` text;--> statement-breakpoint
ALTER TABLE `campaign_memberships` ADD `hero_revision` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `campaigns` ADD `rules_release` text;--> statement-breakpoint
ALTER TABLE `campaigns` ADD `score_method` text;--> statement-breakpoint
ALTER TABLE `encounters` ADD `journal_json` text;--> statement-breakpoint
ALTER TABLE `tokens` ADD `hero_json` text;--> statement-breakpoint
INSERT INTO map_images
  (id,name,description,biome,mood,asset_path,grid_width,grid_height,pixel_width,pixel_height,source_kind,source_prompt,is_active,created_at,updated_at)
VALUES
 ('alder-waterworks-v1', 'Alder Crossing · Waterworks', 'Two timber bridges span a river channel below the old bell tower.', 'ruins', 'torchlight', '/map-assets/alder-waterworks-01.jpg', 24, 16, 3072, 2048, 'built-in', NULL, 1, 1797040000000, 1797040000000);
--> statement-breakpoint
CREATE TRIGGER freeze_hero_on_placement AFTER INSERT ON tokens
WHEN NEW.campaign_character_id IS NOT NULL AND NEW.hero_json IS NULL
BEGIN
  UPDATE tokens SET hero_json = (SELECT hero_json FROM campaign_characters WHERE id=NEW.campaign_character_id)
  WHERE id=NEW.id;
  UPDATE tokens SET climb_speed = speed WHERE id=NEW.id AND
    json_extract(hero_json,'$.career')='Rogue' AND json_extract(hero_json,'$.level')=3;
END;
--> statement-breakpoint
CREATE TRIGGER bound_session_notes BEFORE UPDATE OF journal_json ON encounters
WHEN NEW.journal_json IS NOT NULL AND (length(CAST(NEW.journal_json AS BLOB)) > 131072 OR
 json_array_length(NEW.journal_json,'$.checks') > 40 OR json_array_length(NEW.journal_json,'$.rulings') > 40)
BEGIN
 SELECT RAISE(ABORT,'session_notes_full');
END;
--> statement-breakpoint
CREATE TRIGGER bound_hero_draft BEFORE UPDATE OF hero_draft ON campaign_memberships
WHEN length(CAST(NEW.hero_draft AS BLOB)) > 4096
BEGIN
 SELECT RAISE(ABORT,'hero_draft_full');
END;
--> statement-breakpoint
INSERT INTO creature_catalog (id,name,family,creature_type,size,default_hp,hit_dice,armor_class,challenge_rating,default_speed,walk_speed,climb_speed,source_asset,token_asset,thumbnail_asset,sort_order,is_active,created_at,updated_at)
VALUES ('alder-14-rat','Giant Rat · 2014','starter 14','beast','small',7,'2d6',12,'1/8',30,30,NULL,'/alder/rat-v1.webp','/alder/rat-v1.webp?v=14','/alder/rat-thumb-v1.webp',50140,1,1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_stat_blocks (creature_catalog_id,rules_family,source_release,source_title,source_locator,license,created_at,updated_at)
VALUES ('alder-14-rat','5e-2014','5.1','System Reference Document 5.1','p. 378','CC-BY-4.0',1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_catalog (id,name,family,creature_type,size,default_hp,hit_dice,armor_class,challenge_rating,default_speed,walk_speed,climb_speed,source_asset,token_asset,thumbnail_asset,sort_order,is_active,created_at,updated_at)
VALUES ('alder-14-wolf','Wolf · 2014','starter 14','beast','medium',11,'2d8 + 2',13,'1/4',40,40,NULL,'/alder/wolf-v1.webp','/alder/wolf-v1.webp?v=14','/alder/wolf-thumb-v1.webp',50141,1,1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_stat_blocks (creature_catalog_id,rules_family,source_release,source_title,source_locator,license,created_at,updated_at)
VALUES ('alder-14-wolf','5e-2014','5.1','System Reference Document 5.1','p. 393','CC-BY-4.0',1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_catalog (id,name,family,creature_type,size,default_hp,hit_dice,armor_class,challenge_rating,default_speed,walk_speed,climb_speed,source_asset,token_asset,thumbnail_asset,sort_order,is_active,created_at,updated_at)
VALUES ('alder-14-skeleton','Skeleton · 2014','starter 14','undead','medium',13,'2d8 + 4',13,'1/4',30,30,NULL,'/alder/skeleton-v1.webp','/alder/skeleton-v1.webp?v=14','/alder/skeleton-thumb-v1.webp',50142,1,1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_stat_blocks (creature_catalog_id,rules_family,source_release,source_title,source_locator,license,created_at,updated_at)
VALUES ('alder-14-skeleton','5e-2014','5.1','System Reference Document 5.1','p. 346','CC-BY-4.0',1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_catalog (id,name,family,creature_type,size,default_hp,hit_dice,armor_class,challenge_rating,default_speed,walk_speed,climb_speed,source_asset,token_asset,thumbnail_asset,sort_order,is_active,created_at,updated_at)
VALUES ('alder-24-rat','Giant Rat · 2024','starter 24','beast','small',7,'2d6',13,'1/8',30,30,30,'/alder/rat-v1.webp','/alder/rat-v1.webp?v=24','/alder/rat-thumb-v1.webp',50240,1,1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_stat_blocks (creature_catalog_id,rules_family,source_release,source_title,source_locator,license,created_at,updated_at)
VALUES ('alder-24-rat','5e-2024','5.2.1','System Reference Document 5.2.1','p. 353','CC-BY-4.0',1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_catalog (id,name,family,creature_type,size,default_hp,hit_dice,armor_class,challenge_rating,default_speed,walk_speed,climb_speed,source_asset,token_asset,thumbnail_asset,sort_order,is_active,created_at,updated_at)
VALUES ('alder-24-wolf','Wolf · 2024','starter 24','beast','medium',11,'2d8 + 2',12,'1/4',40,40,NULL,'/alder/wolf-v1.webp','/alder/wolf-v1.webp?v=24','/alder/wolf-thumb-v1.webp',50241,1,1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_stat_blocks (creature_catalog_id,rules_family,source_release,source_title,source_locator,license,created_at,updated_at)
VALUES ('alder-24-wolf','5e-2024','5.2.1','System Reference Document 5.2.1','p. 364','CC-BY-4.0',1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_catalog (id,name,family,creature_type,size,default_hp,hit_dice,armor_class,challenge_rating,default_speed,walk_speed,climb_speed,source_asset,token_asset,thumbnail_asset,sort_order,is_active,created_at,updated_at)
VALUES ('alder-24-skeleton','Skeleton · 2024','starter 24','undead','medium',13,'2d8 + 4',14,'1/4',30,30,NULL,'/alder/skeleton-v1.webp','/alder/skeleton-v1.webp?v=24','/alder/skeleton-thumb-v1.webp',50242,1,1797040000000,1797040000000);
--> statement-breakpoint
INSERT INTO creature_stat_blocks (creature_catalog_id,rules_family,source_release,source_title,source_locator,license,created_at,updated_at)
VALUES ('alder-24-skeleton','5e-2024','5.2.1','System Reference Document 5.2.1','p. 325','CC-BY-4.0',1797040000000,1797040000000);
