CREATE TABLE IF NOT EXISTS `app_users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`display_name` text NOT NULL,
	`password_hash` text NOT NULL,
	`is_admin` integer NOT NULL DEFAULT 0,
	`active` integer NOT NULL DEFAULT 1,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS `app_users_username_unique` ON `app_users` (`username`);
CREATE TABLE IF NOT EXISTS `app_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
CREATE INDEX IF NOT EXISTS `app_sessions_user` ON `app_sessions` (`user_id`);
