CREATE TABLE `backups` (
	`id` text PRIMARY KEY NOT NULL,
	`object_key` text NOT NULL,
	`created_at` integer NOT NULL,
	`reason` text NOT NULL,
	`bytes` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `portal_revision` (
	`id` integer PRIMARY KEY NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `restorder_links` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_id` text NOT NULL,
	`line_id` text NOT NULL,
	`child_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `restorder_line_unique` ON `restorder_links` (`parent_id`,`line_id`);--> statement-breakpoint
CREATE INDEX `restorder_child` ON `restorder_links` (`child_id`);--> statement-breakpoint
CREATE TABLE `return_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`return_id` text NOT NULL,
	`order_id` text NOT NULL,
	`line_id` text NOT NULL,
	`quantity` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `return_lines_order` ON `return_lines` (`order_id`,`line_id`);--> statement-breakpoint
CREATE TABLE `returns` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`date` text NOT NULL,
	`payload` text NOT NULL,
	`status` text DEFAULT 'completed' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `returns_order` ON `returns` (`order_id`);--> statement-breakpoint
CREATE TABLE `reversals` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reversal_entity_unique` ON `reversals` (`entity_type`,`entity_id`);--> statement-breakpoint
ALTER TABLE `products` ADD `ean` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `location` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `note` text DEFAULT '' NOT NULL;
--> statement-breakpoint
INSERT INTO portal_revision(id,revision) VALUES(1,0);
--> statement-breakpoint
CREATE TRIGGER revision_customers_insert AFTER INSERT ON customers BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_customers_update AFTER UPDATE ON customers BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_customers_delete AFTER DELETE ON customers BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_documents_insert AFTER INSERT ON documents BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_documents_update AFTER UPDATE ON documents BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_documents_delete AFTER DELETE ON documents BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_history_insert AFTER INSERT ON history BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_history_update AFTER UPDATE ON history BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_history_delete AFTER DELETE ON history BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_invoice_batches_insert AFTER INSERT ON invoice_batches BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_invoice_batches_update AFTER UPDATE ON invoice_batches BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_invoice_batches_delete AFTER DELETE ON invoice_batches BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_invoice_orders_insert AFTER INSERT ON invoice_orders BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_invoice_orders_update AFTER UPDATE ON invoice_orders BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_invoice_orders_delete AFTER DELETE ON invoice_orders BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_orders_insert AFTER INSERT ON orders BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_orders_update AFTER UPDATE ON orders BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_orders_delete AFTER DELETE ON orders BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_products_insert AFTER INSERT ON products BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_products_update AFTER UPDATE ON products BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_products_delete AFTER DELETE ON products BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_receipts_insert AFTER INSERT ON receipts BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_receipts_update AFTER UPDATE ON receipts BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_receipts_delete AFTER DELETE ON receipts BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_restorder_links_insert AFTER INSERT ON restorder_links BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_restorder_links_update AFTER UPDATE ON restorder_links BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_restorder_links_delete AFTER DELETE ON restorder_links BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_return_lines_insert AFTER INSERT ON return_lines BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_return_lines_update AFTER UPDATE ON return_lines BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_return_lines_delete AFTER DELETE ON return_lines BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_returns_insert AFTER INSERT ON returns BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_returns_update AFTER UPDATE ON returns BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_returns_delete AFTER DELETE ON returns BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_reversals_insert AFTER INSERT ON reversals BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_reversals_update AFTER UPDATE ON reversals BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_reversals_delete AFTER DELETE ON reversals BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_stock_counts_insert AFTER INSERT ON stock_counts BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_stock_counts_update AFTER UPDATE ON stock_counts BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_stock_counts_delete AFTER DELETE ON stock_counts BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_stock_movements_insert AFTER INSERT ON stock_movements BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_stock_movements_update AFTER UPDATE ON stock_movements BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER revision_stock_movements_delete AFTER DELETE ON stock_movements BEGIN UPDATE portal_revision SET revision=revision+1 WHERE id=1; END;
