ALTER TABLE `orders` ADD `duplicate_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `orders_duplicate_key_unique` ON `orders` (`duplicate_key`);