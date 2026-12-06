import { boolean, check, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const productBundleComponents = pgTable(
  "product_bundle_components",
  {
    bundleProductId: text("bundle_product_id").notNull(),
    componentProductId: text("component_product_id").notNull(),
    quantityPerBundle: integer("quantity_per_bundle").notNull(),
  },
  (table) => [
    primaryKey({
      name: "product_bundle_components_pk",
      columns: [table.bundleProductId, table.componentProductId],
    }),
    check(
      "product_bundle_components_quantity_positive",
      sql`${table.quantityPerBundle} > 0`,
    ),
    check(
      "product_bundle_components_not_self",
      sql`${table.bundleProductId} <> ${table.componentProductId}`,
    ),
  ],
);

export const productBundleLimits = pgTable(
  "product_bundle_limits",
  {
    bundleProductId: text("bundle_product_id").primaryKey(),
    maxQuantity: integer("max_quantity").notNull(),
  },
  (table) => [
    check("product_bundle_limits_max_quantity_nonnegative", sql`${table.maxQuantity} >= 0`),
  ],
);

export const inventoryOrders = pgTable(
  "inventory_orders",
  {
    id: uuid("id").primaryKey(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("reserved"),
    orderStatus: text("order_status"),
    trackingNumber: text("tracking_number"),
    additionalPhotosRequested: boolean("additional_photos_requested").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("inventory_orders_idempotency_key_uq").on(table.idempotencyKey),
    index("inventory_orders_created_at_idx").on(table.createdAt),
    check(
      "inventory_orders_status_valid",
      sql`${table.status} IN ('reserved', 'completed', 'cancelled')`,
    ),
  ],
);

export const inventoryOrderItems = pgTable(
  "inventory_order_items",
  {
    orderId: uuid("order_id").notNull().references(() => inventoryOrders.id, { onDelete: "cascade" }),
    productId: text("product_id").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (table) => [
    primaryKey({
      name: "inventory_order_items_pk",
      columns: [table.orderId, table.productId],
    }),
    check("inventory_order_items_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

export const orderEmailNotifications = pgTable(
  "order_email_notifications",
  {
    id: uuid("id").primaryKey(),
    orderId: uuid("order_id").notNull().references(() => inventoryOrders.id, { onDelete: "cascade" }),
    notificationType: text("notification_type").notNull(),
    status: text("status").notNull().default("prepared"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("order_email_notifications_order_type_uq").on(table.orderId, table.notificationType),
    check(
      "order_email_notifications_type_valid",
      sql`${table.notificationType} IN ('paid_confirmation', 'shipped', 'pickup_ready')`,
    ),
    check(
      "order_email_notifications_status_valid",
      sql`${table.status} IN ('prepared', 'sent', 'failed')`,
    ),
  ],
);

export const inventoryOrderAllocations = pgTable(
  "inventory_order_allocations",
  {
    orderId: uuid("order_id").notNull().references(() => inventoryOrders.id, { onDelete: "cascade" }),
    productId: text("product_id").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (table) => [
    primaryKey({
      name: "inventory_order_allocations_pk",
      columns: [table.orderId, table.productId],
    }),
    check("inventory_order_allocations_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

export type ProductBundleComponent = typeof productBundleComponents.$inferSelect;
export type InventoryOrder = typeof inventoryOrders.$inferSelect;
export type InventoryOrderItem = typeof inventoryOrderItems.$inferSelect;
export type InventoryOrderAllocation = typeof inventoryOrderAllocations.$inferSelect;
