DROP TRIGGER `tags_cleanup_assets`;
--> statement-breakpoint
DROP TRIGGER `tags_cleanup_entries`;
--> statement-breakpoint
DROP TRIGGER `tags_cleanup_objects`;
--> statement-breakpoint
DROP TRIGGER `tags_cleanup_boards`;
--> statement-breakpoint
DROP TRIGGER `stack_slides_cleanup_tags`;
--> statement-breakpoint
DROP TRIGGER `collection_pages_cleanup_tags`;
--> statement-breakpoint
CREATE TABLE `taggings_m11` (
	`id` text PRIMARY KEY NOT NULL,
	`tag_id` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CHECK (`target_type` IN ('asset', 'entry', 'object', 'board', 'slide', 'page', 'annotation')),
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON DELETE NO ACTION
);
--> statement-breakpoint
INSERT INTO `taggings_m11` (`id`, `tag_id`, `target_type`, `target_id`, `created_at`)
SELECT `id`, `tag_id`, `target_type`, `target_id`, `created_at` FROM `taggings`;
--> statement-breakpoint
DROP TABLE `taggings`;
--> statement-breakpoint
ALTER TABLE `taggings_m11` RENAME TO `taggings`;
--> statement-breakpoint
CREATE UNIQUE INDEX `taggings_target_tag_idx` ON `taggings` (`tag_id`, `target_type`, `target_id`);
--> statement-breakpoint
CREATE INDEX `taggings_target_idx` ON `taggings` (`target_type`, `target_id`);
--> statement-breakpoint
CREATE TRIGGER `touch_taggings_insert` AFTER INSERT ON `taggings` BEGIN
	UPDATE `project_state` SET `change_revision` = `change_revision` + 1 WHERE `id` = 1;
END;
--> statement-breakpoint
CREATE TRIGGER `touch_taggings_delete` AFTER DELETE ON `taggings` BEGIN
	UPDATE `project_state` SET `change_revision` = `change_revision` + 1 WHERE `id` = 1;
END;
--> statement-breakpoint
CREATE TRIGGER `tags_cleanup_assets` AFTER DELETE ON `assets` BEGIN
	DELETE FROM `taggings` WHERE `target_type` = 'asset' AND `target_id` = OLD.`id`;
	DELETE FROM `tags` WHERE `reusable` = 0 AND `owner_type` = 'asset' AND `owner_id` = OLD.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `tags_cleanup_entries` AFTER DELETE ON `library_entries` BEGIN
	DELETE FROM `taggings` WHERE `target_type` = 'entry' AND `target_id` = OLD.`id`;
	DELETE FROM `tags` WHERE `reusable` = 0 AND `owner_type` = 'entry' AND `owner_id` = OLD.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `tags_cleanup_objects` AFTER DELETE ON `board_objects` BEGIN
	DELETE FROM `taggings` WHERE `target_type` = 'object' AND `target_id` = OLD.`id`;
	DELETE FROM `tags` WHERE `reusable` = 0 AND `owner_type` = 'object' AND `owner_id` = OLD.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `tags_cleanup_boards` AFTER DELETE ON `boards` BEGIN
	DELETE FROM `taggings` WHERE `target_type` = 'board' AND `target_id` = OLD.`id`;
	DELETE FROM `tags` WHERE `reusable` = 0 AND `owner_type` = 'board' AND `owner_id` = OLD.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `stack_slides_cleanup_tags` AFTER DELETE ON `stack_slides` BEGIN
	DELETE FROM `taggings` WHERE `target_type` = 'slide' AND `target_id` = OLD.`id`;
	DELETE FROM `tags` WHERE `reusable` = 0 AND `owner_type` = 'slide' AND `owner_id` = OLD.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `collection_pages_cleanup_tags` AFTER DELETE ON `collection_pages` BEGIN
	DELETE FROM `taggings` WHERE `target_type` = 'page' AND `target_id` = OLD.`id`;
	DELETE FROM `tags` WHERE `reusable` = 0 AND `owner_type` = 'page' AND `owner_id` = OLD.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `annotations_cleanup_tags` AFTER DELETE ON `annotations` BEGIN
	DELETE FROM `taggings` WHERE `target_type` = 'annotation' AND `target_id` = OLD.`id`;
END;
