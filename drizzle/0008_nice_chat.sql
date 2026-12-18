ALTER TABLE `products` ADD `minimum_stock` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `pack_size` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `stock_movements` ADD `best_before` text DEFAULT '' NOT NULL;