ALTER TABLE `stack_slides` ADD `parent_slide_id` text;--> statement-breakpoint
ALTER TABLE `stack_slides` ADD `revision_notes` text;--> statement-breakpoint
ALTER TABLE `page_versions` ADD `parent_version_id` text;--> statement-breakpoint
ALTER TABLE `page_versions` ADD `revision_notes` text;--> statement-breakpoint
CREATE TABLE `annotation_layers` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_kind` text NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`position` real DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`deleted_at` integer
);--> statement-breakpoint
CREATE INDEX `annotation_layers_owner_idx` ON `annotation_layers` (`owner_kind`,`owner_id`,`position`);--> statement-breakpoint
CREATE TABLE `annotations` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_kind` text NOT NULL,
	`owner_id` text NOT NULL,
	`layer_id` text NOT NULL,
	`type` text NOT NULL,
	`geometry` text NOT NULL,
	`style` text NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`layer_id`) REFERENCES `annotation_layers`(`id`) ON UPDATE no action ON DELETE no action
);--> statement-breakpoint
CREATE INDEX `annotations_owner_idx` ON `annotations` (`owner_kind`,`owner_id`,`deleted_at`);--> statement-breakpoint
CREATE TABLE `annotation_thread_links` (
	`id` text PRIMARY KEY NOT NULL,
	`annotation_id` text NOT NULL,
	`thread_kind` text NOT NULL,
	`thread_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`annotation_id`) REFERENCES `annotations`(`id`) ON UPDATE no action ON DELETE no action
);--> statement-breakpoint
CREATE UNIQUE INDEX `annotation_thread_unique` ON `annotation_thread_links` (`annotation_id`,`thread_kind`,`thread_id`);