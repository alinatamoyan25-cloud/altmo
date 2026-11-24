import { check, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const productInventory = pgTable(
  "product_inventory",
  {
    productId: text("product_id").primaryKey(),
    quantity: integer("quantity").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("product_inventory_quantity_nonnegative", sql`${table.quantity} >= 0`),
  ],
);

export type ProductInventory = typeof productInventory.$inferSelect;
