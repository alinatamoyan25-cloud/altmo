import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const productCopy = pgTable("product_copy", {
  productId: text("product_id").primaryKey(),
  shortDescription: text("short_description").notNull().default(""),
  itemDescription: text("item_description").notNull().default(""),
  collectionDescription: text("collection_description").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ProductCopy = typeof productCopy.$inferSelect;
