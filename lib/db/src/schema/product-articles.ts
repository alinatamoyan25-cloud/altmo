import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const productArticles = pgTable("product_articles", {
  productId: text("product_id").primaryKey(),
  article: text("article").notNull().unique(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ProductArticle = typeof productArticles.$inferSelect;
