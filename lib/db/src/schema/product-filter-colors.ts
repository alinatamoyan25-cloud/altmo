import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const productFilterColors = pgTable("product_filter_colors", {
  productId: text("product_id").primaryKey(),
  colors: text("colors").array().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ProductFilterColors = typeof productFilterColors.$inferSelect;
