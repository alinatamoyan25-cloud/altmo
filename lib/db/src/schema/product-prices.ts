import { check, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const productPrices = pgTable(
  "product_prices",
  {
    productId: text("product_id").primaryKey(),
    priceRub: integer("price_rub").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("product_prices_price_positive", sql`${table.priceRub} > 0`),
  ],
);

export type ProductPrice = typeof productPrices.$inferSelect;
