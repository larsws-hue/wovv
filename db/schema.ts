import { sqliteTable, text, integer, uniqueIndex, index, check } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
export const orders = sqliteTable('orders', {
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(),
  customer: text('customer').notNull(), orderNumber: text('order_number').notNull(),
  orderDate: text('order_date').notNull(), payload: text('payload').notNull(),
  updatedAt: integer('updated_at').notNull(),
  duplicateKey: text('duplicate_key'),
}, table => [uniqueIndex('orders_duplicate_key_unique').on(table.duplicateKey)]);

export const customers = sqliteTable('customers', {
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(),
  customerType:text('customer_type').notNull().default('business'),
  name: text('name').notNull(), normalizedName: text('normalized_name').notNull(),
  organizationNumber: text('organization_number').notNull().default(''),
  contactPerson: text('contact_person').notNull().default(''),
  email: text('email').notNull().default(''), phone: text('phone').notNull().default(''),
  address: text('address').notNull().default(''), postalCode: text('postal_code').notNull().default(''),
  city: text('city').notNull().default(''), note: text('note').notNull().default(''),
  updatedAt: integer('updated_at').notNull(),
}, table => [uniqueIndex('customers_owner_name_unique').on(table.ownerId, table.normalizedName)]);

export const products = sqliteTable('products', {
  sku:text('sku').primaryKey(), name:text('name').notNull(),ean:text('ean').notNull().default(''),location:text('location').notNull().default(''),note:text('note').notNull().default(''), weightGrams:integer('weight_grams'), minimumStock:integer('minimum_stock').notNull().default(0),packSize:integer('pack_size').notNull().default(1), updatedAt:integer('updated_at').notNull(),
});
export const stockMovements = sqliteTable('stock_movements', {
  id:text('id').primaryKey(), sku:text('sku').notNull(), name:text('name').notNull(),
  bestBefore:text('best_before').notNull().default(''), quantity:integer('quantity').notNull(), kind:text('kind').notNull(),
  orderId:text('order_id'), receiptId:text('receipt_id'), date:text('date').notNull(),
  note:text('note').notNull().default(''), createdAt:integer('created_at').notNull(),
}, t=>[index('stock_movements_order').on(t.orderId),index('stock_movements_sku').on(t.sku),uniqueIndex('stock_opening_unique').on(t.sku).where(sql`${t.kind} = 'opening'`)]);
export const receipts = sqliteTable('receipts', {
  id:text('id').primaryKey(), date:text('date').notNull(), reference:text('reference').notNull(),
  payload:text('payload').notNull(), createdAt:integer('created_at').notNull(),
});
export const history = sqliteTable('history', {
  id:text('id').primaryKey(), entityType:text('entity_type').notNull(), entityId:text('entity_id').notNull(),
  action:text('action').notNull(), detail:text('detail').notNull(), actor:text('actor').notNull(),
  createdAt:integer('created_at').notNull(), guard:integer('guard').notNull().default(1),
},t=>[index('history_entity').on(t.entityType,t.entityId),check('history_guard_valid',sql`${t.guard} = 1`)]);
export const invoiceBatches = sqliteTable('invoice_batches', {
  id:text('id').primaryKey(), month:text('month').notNull(), reference:text('reference').notNull(),
  payload:text('payload').notNull(), createdAt:integer('created_at').notNull(),
});
export const invoiceOrders = sqliteTable('invoice_orders', {
  orderId:text('order_id').primaryKey(), batchId:text('batch_id').notNull(),
},t=>[index('invoice_orders_batch').on(t.batchId)]);
export const documents = sqliteTable('documents', {
  id:text('id').primaryKey(), orderId:text('order_id').notNull(), orderNumber:text('order_number').notNull(),
  customer:text('customer').notNull(), name:text('name').notNull(), mime:text('mime').notNull(),
  sha256:text('sha256').notNull(), bytes:integer('bytes').notNull(), objectKey:text('object_key').notNull(), createdAt:integer('created_at').notNull(),
},t=>[index('documents_order').on(t.orderId),uniqueIndex('documents_order_hash').on(t.orderId,t.sha256)]);

export const stockCounts = sqliteTable('stock_counts', {
  id:text('id').primaryKey(), date:text('date').notNull(), reference:text('reference').notNull(),
  payload:text('payload').notNull(), status:text('status').notNull(),
  updatedAt:integer('updated_at').notNull(), createdAt:integer('created_at').notNull(), completedAt:integer('completed_at'),
},t=>[index('stock_counts_date').on(t.date)]);

export const returns = sqliteTable('returns', {
 id:text('id').primaryKey(),orderId:text('order_id').notNull(),date:text('date').notNull(),payload:text('payload').notNull(),status:text('status').notNull().default('completed'),createdAt:integer('created_at').notNull(),
},t=>[index('returns_order').on(t.orderId)]);
export const returnLines = sqliteTable('return_lines', {
 id:text('id').primaryKey(),returnId:text('return_id').notNull(),orderId:text('order_id').notNull(),lineId:text('line_id').notNull(),quantity:integer('quantity').notNull(),
},t=>[index('return_lines_order').on(t.orderId,t.lineId)]);
export const restorderLinks = sqliteTable('restorder_links', {
 id:text('id').primaryKey(),parentId:text('parent_id').notNull(),lineId:text('line_id').notNull(),childId:text('child_id').notNull(),
},t=>[uniqueIndex('restorder_line_unique').on(t.parentId,t.lineId),index('restorder_child').on(t.childId)]);
export const reversals = sqliteTable('reversals', {
 id:text('id').primaryKey(),entityType:text('entity_type').notNull(),entityId:text('entity_id').notNull(),reason:text('reason').notNull(),createdAt:integer('created_at').notNull(),
},t=>[uniqueIndex('reversal_entity_unique').on(t.entityType,t.entityId)]);
export const portalRevision = sqliteTable('portal_revision',{id:integer('id').primaryKey(),revision:integer('revision').notNull().default(0)});
export const backups = sqliteTable('backups',{id:text('id').primaryKey(),objectKey:text('object_key').notNull(),createdAt:integer('created_at').notNull(),reason:text('reason').notNull(),bytes:integer('bytes').notNull()});
