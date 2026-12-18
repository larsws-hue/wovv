CREATE TABLE `stock_counts` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`reference` text NOT NULL,
	`payload` text NOT NULL,
	`status` text NOT NULL,
	`updated_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`completed_at` integer
);
--> statement-breakpoint
CREATE INDEX `stock_counts_date` ON `stock_counts` (`date`);