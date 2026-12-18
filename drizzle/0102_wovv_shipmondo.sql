ALTER TABLE `inbox_messages` ADD COLUMN `source` text NOT NULL DEFAULT 'email';
ALTER TABLE `inbox_messages` ADD COLUMN `payload` text;
CREATE TABLE IF NOT EXISTS `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE TABLE IF NOT EXISTS `shipmondo_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`last_poll_at` integer,
	`last_ok_at` integer,
	`last_error` text NOT NULL DEFAULT ''
);
INSERT OR IGNORE INTO `shipmondo_state`(`id`,`last_error`) VALUES (1,'');
