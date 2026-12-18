CREATE TABLE IF NOT EXISTS `inbox_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`message_id` text NOT NULL,
	`from_address` text NOT NULL,
	`from_name` text NOT NULL DEFAULT '',
	`subject` text NOT NULL DEFAULT '',
	`received_at` integer NOT NULL,
	`verified` integer NOT NULL DEFAULT 0,
	`status` text NOT NULL DEFAULT 'new',
	`order_id` text,
	`handled_by` text NOT NULL DEFAULT '',
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS `inbox_messages_message_id_unique` ON `inbox_messages` (`message_id`);
CREATE INDEX IF NOT EXISTS `inbox_messages_status` ON `inbox_messages` (`status`,`received_at`);
CREATE TABLE IF NOT EXISTS `inbox_attachments` (
	`id` text PRIMARY KEY NOT NULL,
	`inbox_id` text NOT NULL,
	`name` text NOT NULL,
	`mime` text NOT NULL,
	`bytes` integer NOT NULL,
	`sha256` text NOT NULL,
	`object_key` text NOT NULL,
	`created_at` integer NOT NULL
);
CREATE INDEX IF NOT EXISTS `inbox_attachments_inbox` ON `inbox_attachments` (`inbox_id`);
CREATE TABLE IF NOT EXISTS `inbox_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`last_poll_at` integer,
	`last_ok_at` integer,
	`last_error` text NOT NULL DEFAULT ''
);
INSERT OR IGNORE INTO `inbox_state`(`id`,`last_error`) VALUES (1,'');
