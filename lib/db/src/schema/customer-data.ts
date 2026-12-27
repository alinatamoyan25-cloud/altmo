import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { inventoryOrders } from "./inventory-bundles";

/**
 * Customer personal data and order financial/delivery records.
 * Populated ONLY on the Russian production server when ENABLE_PII_COLLECTION=true.
 */
export const orderCustomerDetails = pgTable(
  "order_customer_details",
  {
    orderId: uuid("order_id")
      .primaryKey()
      .references(() => inventoryOrders.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull(),
    deliveryMethod: text("delivery_method").notNull(),
    deliveryCity: text("delivery_city").notNull(),
    deliveryAddress: text("delivery_address").notNull(),
    deliveryCostRub: integer("delivery_cost_rub").notNull(),
    itemsSubtotalRub: integer("items_subtotal_rub").notNull(),
    totalAmountRub: integer("total_amount_rub").notNull(),
    paymentProvider: text("payment_provider").notNull().default("robokassa"),
    paymentStatus: text("payment_status").notNull().default("pending"),
    externalPaymentId: text("external_payment_id"),
    shippingProvider: text("shipping_provider"),
    externalShipmentId: text("external_shipment_id"),
    consentAcceptedAt: timestamp("consent_accepted_at", { withTimezone: true }).notNull(),
    consentPolicyVersion: text("consent_policy_version").notNull(),
    offerAcceptedAt: timestamp("offer_accepted_at", { withTimezone: true }).notNull().defaultNow(),
    offerVersion: text("offer_version").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("order_customer_details_created_at_idx").on(table.createdAt),
    check("order_customer_details_delivery_cost_nonnegative", sql`${table.deliveryCostRub} >= 0`),
    check("order_customer_details_subtotal_positive", sql`${table.itemsSubtotalRub} > 0`),
    check("order_customer_details_total_positive", sql`${table.totalAmountRub} > 0`),
    check(
      "order_customer_details_payment_status_valid",
      sql`${table.paymentStatus} IN ('pending', 'waiting_for_capture', 'succeeded', 'canceled', 'refunded')`,
    ),
  ],
);

/** How to send the extra photos asked for in checkout; one per order. */
export const orderPhotoRequests = pgTable("order_photo_requests", {
  orderId: uuid("order_id")
    .primaryKey()
    .references(() => inventoryOrders.id, { onDelete: "cascade" }),
  contactMethod: text("contact_method").notNull(),
  contactValue: text("contact_value").notNull(),
  messenger: text("messenger"),
  message: text("message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** The buyer's preferred channel; the number itself is in order_customer_details. */
export const orderContactPreferences = pgTable("order_contact_preferences", {
  orderId: uuid("order_id")
    .primaryKey()
    .references(() => inventoryOrders.id, { onDelete: "cascade" }),
  contactMethod: text("contact_method").notNull(),
  messenger: text("messenger"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Shipping settlement is separate from the product-payment total. */
export const orderDeliveryTerms = pgTable(
  "order_delivery_terms",
  {
    orderId: uuid("order_id")
      .primaryKey()
      .references(() => inventoryOrders.id, { onDelete: "cascade" }),
    deliveryCostStatus: text("delivery_cost_status").notNull(),
    deliveryPaymentStatus: text("delivery_payment_status").notNull(),
    deliveryCostRub: integer("delivery_cost_rub"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "order_delivery_terms_cost_status_valid",
      sql`${table.deliveryCostStatus} IN ('agreed', 'not_agreed')`,
    ),
    check(
      "order_delivery_terms_payment_status_valid",
      sql`${table.deliveryPaymentStatus} IN ('included_in_order_total', 'not_required', 'unpaid_separately')`,
    ),
    check(
      "order_delivery_terms_payment_matches_cost",
      sql`(${table.deliveryCostStatus} = 'not_agreed' AND ${table.deliveryPaymentStatus} = 'unpaid_separately' AND ${table.deliveryCostRub} IS NULL) OR (${table.deliveryCostStatus} = 'agreed' AND ${table.deliveryCostRub} IS NOT NULL AND ${table.deliveryCostRub} >= 0 AND ((${table.deliveryCostRub} = 0 AND ${table.deliveryPaymentStatus} = 'not_required') OR (${table.deliveryCostRub} > 0 AND ${table.deliveryPaymentStatus} = 'included_in_order_total')))`,
    ),
  ],
);

/**
 * Customer requests for additional product photos.
 * Populated ONLY on the Russian production server when ENABLE_PII_COLLECTION=true.
 */
export const photoRequests = pgTable(
  "photo_requests",
  {
    id: uuid("id").primaryKey(),
    productId: text("product_id").notNull(),
    productArticle: text("product_article"),
    customerName: text("customer_name").notNull(),
    contactMethod: text("contact_method").notNull(),
    contactValue: text("contact_value").notNull(),
    message: text("message"),
    consentAcceptedAt: timestamp("consent_accepted_at", { withTimezone: true }).notNull(),
    consentPolicyVersion: text("consent_policy_version").notNull(),
    status: text("status").notNull().default("new"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("photo_requests_created_at_idx").on(table.createdAt),
    check(
      "photo_requests_contact_method_valid",
      sql`${table.contactMethod} IN ('phone', 'email')`,
    ),
    check(
      "photo_requests_status_valid",
      sql`${table.status} IN ('new', 'replied', 'closed')`,
    ),
  ],
);

export type OrderCustomerDetails = typeof orderCustomerDetails.$inferSelect;
export type PhotoRequest = typeof photoRequests.$inferSelect;
