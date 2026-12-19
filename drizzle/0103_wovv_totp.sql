ALTER TABLE `app_users` ADD COLUMN `totp_secret` text;
ALTER TABLE `app_users` ADD COLUMN `totp_pending` text;
ALTER TABLE `app_users` ADD COLUMN `totp_enabled` integer NOT NULL DEFAULT 0;
ALTER TABLE `app_users` ADD COLUMN `totp_last_step` integer NOT NULL DEFAULT 0;
ALTER TABLE `app_users` ADD COLUMN `recovery_codes` text NOT NULL DEFAULT '[]';
ALTER TABLE `app_users` ADD COLUMN `recovery_show` text;
CREATE TABLE IF NOT EXISTS `app_login_challenges` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`attempts` integer NOT NULL DEFAULT 0
);
