import {
  check,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { inventoryOrders } from "./inventory-bundles";

export const robokassaPayments = pgTable(
  "robokassa_payments",
  {
    id: uuid("id").primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => inventoryOrders.id, { onDelete: "cascade" }),
    invoiceId: serial("invoice_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    amountRub: integer("amount_rub").notNull(),
    receiptJson: text("receipt_json").notNull(),
    paymentStatus: text("payment_status").notNull().default("pending"),
    operationId: text("operation_id"),
    fiscalReceiptId: text("fiscal_receipt_id"),
    refundedAmountRub: integer("refunded_amount_rub").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("robokassa_payments_invoice_id_uq").on(table.invoiceId),
    uniqueIndex("robokassa_payments_idempotency_key_uq").on(table.idempotencyKey),
    uniqueIndex("robokassa_payments_order_pending_uq")
      .on(table.orderId)
      .where(sql`${table.paymentStatus} = 'pending'`),
    index("robokassa_payments_order_id_idx").on(table.orderId),
    check("robokassa_payments_amount_positive", sql`${table.amountRub} > 0`),
    check(
      "robokassa_payments_status_valid",
      sql`${table.paymentStatus} IN ('pending', 'succeeded', 'cancelled', 'partially_refunded', 'refunded')`,
    ),
    check(
      "robokassa_payments_refund_range",
      sql`${table.refundedAmountRub} >= 0 AND ${table.refundedAmountRub} <= ${table.amountRub}`,
    ),
  ],
);

export const robokassaRefunds = pgTable(
  "robokassa_refunds",
  {
    id: uuid("id").primaryKey(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => robokassaPayments.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    requestFingerprint: text("request_fingerprint").notNull(),
    requestId: text("request_id"),
    amountRub: integer("amount_rub").notNull(),
    status: text("status").notNull().default("pending"),
    fiscalReceiptId: text("fiscal_receipt_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("robokassa_refunds_idempotency_key_uq").on(table.idempotencyKey),
    uniqueIndex("robokassa_refunds_request_fingerprint_uq").on(table.requestFingerprint),
    uniqueIndex("robokassa_refunds_request_id_uq").on(table.requestId),
    index("robokassa_refunds_payment_id_idx").on(table.paymentId),
    check("robokassa_refunds_amount_positive", sql`${table.amountRub} > 0`),
    check(
      "robokassa_refunds_status_valid",
      sql`${table.status} IN ('pending', 'succeeded', 'failed')`,
    ),
  ],
);

/** One closing fiscal receipt per payment; no personal data. Created at runtime by the API. */
export const robokassaFinalReceipts = pgTable(
  "robokassa_final_receipts",
  {
    paymentId: uuid("payment_id")
      .primaryKey()
      .references(() => robokassaPayments.id, { onDelete: "restrict" }),
    orderId: uuid("order_id").notNull(),
    receiptId: text("receipt_id").notNull().unique("robokassa_final_receipts_receipt_id_key"),
    status: text("status").notNull(),
    reasonCode: text("reason_code"),
    attempts: integer("attempts").notNull().default(0),
    checks: integer("checks").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    fnNumber: text("fn_number"),
    fiscalDocumentNumber: text("fiscal_document_number"),
    fiscalDocumentAttribute: text("fiscal_document_attribute"),
    fiscalDate: text("fiscal_date"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "robokassa_final_receipts_status_valid",
      sql`${table.status} IN ('queued','sending','submitted','registered','failed','unknown','blocked')`,
    ),
  ],
);

export const robokassaFinalReceiptEvents = pgTable("robokassa_final_receipt_events", {
  id: serial("id").primaryKey(),
  paymentId: uuid("payment_id").notNull(),
  status: text("status").notNull(),
  reasonCode: text("reason_code"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
