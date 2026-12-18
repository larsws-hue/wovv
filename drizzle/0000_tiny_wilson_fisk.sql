CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`customer` text NOT NULL,
	`order_number` text NOT NULL,
	`order_date` text NOT NULL,
	`payload` text NOT NULL,
	`updated_at` integer NOT NULL
);
