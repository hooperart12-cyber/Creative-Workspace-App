-- M10 linked navigation. New tables only. Boards, collections, assets, and reader columns stay as they are.
-- One master contents row per project. Canvas cards point at it; they do not copy the tree.

CREATE TABLE `master_toc` (
	`id` text PRIMARY KEY NOT NULL,
	`singleton` integer DEFAULT 1 NOT NULL,
	`title` text DEFAULT 'Master Contents' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	CONSTRAINT `master_toc_one` CHECK(`singleton` = 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `master_toc_singleton_idx` ON `master_toc` (`singleton`);
--> statement-breakpoint
CREATE TABLE `toc_nodes` (
	`id` text PRIMARY KEY NOT NULL,
	`toc_id` text NOT NULL,
	`parent_id` text,
	`node_type` text NOT NULL,
	`destination` text,
	`label_mode` text DEFAULT 'custom' NOT NULL,
	`custom_label` text,
	`last_known_label` text,
	`order_key` real DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`toc_id`) REFERENCES `master_toc`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `toc_nodes_parent_idx` ON `toc_nodes` (`toc_id`,`parent_id`,`order_key`);
--> statement-breakpoint
CREATE TABLE `nav_anchors` (
	`id` text PRIMARY KEY NOT NULL,
	`board_id` text NOT NULL,
	`name` text NOT NULL,
	`mode` text NOT NULL,
	`x` real,
	`y` real,
	`width` real,
	`height` real,
	`object_id` text,
	`local_x` real,
	`local_y` real,
	`local_w` real,
	`local_h` real,
	`camera_mode` text DEFAULT 'keep_zoom' NOT NULL,
	`saved_zoom` real,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`board_id`) REFERENCES `boards`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `nav_anchors_board_idx` ON `nav_anchors` (`board_id`);
--> statement-breakpoint
CREATE TABLE `pin_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`order_key` real DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `pin_groups_order_idx` ON `pin_groups` (`order_key`);
--> statement-breakpoint
CREATE TABLE `nav_pins` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text,
	`destination` text NOT NULL,
	`label_mode` text DEFAULT 'inherited' NOT NULL,
	`custom_label` text,
	`last_known_label` text,
	`order_key` real DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `nav_pins_group_idx` ON `nav_pins` (`group_id`,`order_key`);
