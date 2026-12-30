/** Database, signer and Robokassa wiring for the closing fiscal receipt. */
import { and, asc, desc, eq, inArray, lte, or, sql } from "drizzle-orm";
import {
  db,
  inventoryOrders,
  orderCustomerDetails,
  robokassaFinalReceiptEvents,
  robokassaFinalReceipts,
  robokassaPayments,
  robokassaRefunds,
} from "@workspace/db";
import {
  STALE_SENDING_MS,
  evaluateFinalReceipt,
  processFinalReceipt,
  type FinalReceiptDeps,
  type FinalReceiptGateway,
  type FinalReceiptRow,
  type FinalReceiptSnapshot,
  type FinalReceiptStore,
  STATUS_CONTENT_TYPE,
  StatusFailure,
} from "./final-receipt";
import { logger } from "./logger";
import { piiCollectionEnabled } from "./processing-gates";
import { parseRobokassaOperationState } from "./robokassa";
import {
  getRobokassaSignerHealth,
  robokassaSignerSocketPath,
  signerSignClosingReceipt,
  signerSignOpState,
  signerSignReceiptStatus,
} from "./robokassa-signer-client";

type Executor = Pick<typeof db, "execute" | "select" | "insert" | "update">;

let schemaReady: Promise<void> | null = null;

/** Additive tables only; the server's auto-update does not run migrations. */
export function ensureFinalReceiptSchema(): Promise<void> {
  schemaReady ??= db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(74192065)`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS robokassa_final_receipts (
      payment_id uuid PRIMARY KEY REFERENCES robokassa_payments(id) ON DELETE RESTRICT,
      order_id uuid NOT NULL,
      receipt_id text NOT NULL UNIQUE,
      status text NOT NULL,
      reason_code text,
      attempts integer NOT NULL DEFAULT 0,
      checks integer NOT NULL DEFAULT 0,
      next_attempt_at timestamptz,
      fn_number text,
      fiscal_document_number text,
      fiscal_document_attribute text,
      fiscal_date text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT robokassa_final_receipts_status_valid CHECK (status IN
        ('queued','sending','submitted','registered','failed','unknown','blocked'))
    )`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS robokassa_final_receipt_events (
      id serial PRIMARY KEY,
      payment_id uuid NOT NULL,
      status text NOT NULL,
      reason_code text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  }).catch((error: unknown) => {
    schemaReady = null;
    throw error;
  });
  return schemaReady;
}

async function audit(tx: Executor, row: { paymentId: string; orderId: string; receiptId: string }, status: string, reasonCode: string | null) {
  await tx.insert(robokassaFinalReceiptEvents).values({ paymentId: row.paymentId, status, reasonCode });
  logger.info({ orderId: row.orderId, receiptId: row.receiptId, status, reasonCode }, "Closing receipt state");
}

/** Idempotent: one closing receipt per payment, with one stable receipt number. */
export async function enqueueFinalReceipt(tx: Executor, orderId: string): Promise<string | null> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(74192064)`);
  const [payment] = await tx
    .select()
    .from(robokassaPayments)
    .where(and(
      eq(robokassaPayments.orderId, orderId),
      inArray(robokassaPayments.paymentStatus, ["succeeded", "partially_refunded", "refunded"]),
    ))
    .orderBy(desc(robokassaPayments.createdAt))
    .limit(1);
  if (!payment) return null;
  const [existing] = await tx
    .select()
    .from(robokassaFinalReceipts)
    .where(eq(robokassaFinalReceipts.paymentId, payment.id))
    .limit(1);
  if (existing) return payment.id;

  let receiptId = payment.fiscalReceiptId;
  // A number reserved earlier may already have been sent: reconcile, never resend blindly.
  const status = receiptId ? "unknown" : "queued";
  if (!receiptId) {
    // The invoice sequence keeps receipt numbers distinct from every InvId.
    const result = await tx.execute(
      sql`SELECT nextval(pg_get_serial_sequence('robokassa_payments', 'invoice_id'))::text AS id`,
    );
    receiptId = String((result.rows[0] as { id: string }).id);
    await tx.update(robokassaPayments)
      .set({ fiscalReceiptId: receiptId, updatedAt: new Date() })
      .where(eq(robokassaPayments.id, payment.id));
  }
  const row = { paymentId: payment.id, orderId, receiptId };
  await tx.insert(robokassaFinalReceipts).values({ ...row, status, nextAttemptAt: new Date() });
  await audit(tx, row, status, "HANDOVER_CONFIRMED");
  return payment.id;
}

/** Called inside the order transaction when the owner marks the goods as handed over. */
export async function recordHandover(tx: Executor, orderId: string) {
  if (!piiCollectionEnabled()) return;
  await ensureFinalReceiptSchema();
  await enqueueFinalReceipt(tx, orderId);
}

async function readSnapshot(tx: Executor, paymentId: string): Promise<FinalReceiptSnapshot | null> {
  const [found] = await tx
    .select({ payment: robokassaPayments, order: inventoryOrders, details: orderCustomerDetails })
    .from(robokassaPayments)
    .innerJoin(inventoryOrders, eq(inventoryOrders.id, robokassaPayments.orderId))
    .innerJoin(orderCustomerDetails, eq(orderCustomerDetails.orderId, robokassaPayments.orderId))
    .where(eq(robokassaPayments.id, paymentId))
    .limit(1);
  if (!found) return null;
  const refunds = await tx
    .select({ id: robokassaRefunds.id })
    .from(robokassaRefunds)
    .where(and(eq(robokassaRefunds.paymentId, paymentId), inArray(robokassaRefunds.status, ["pending", "succeeded"])))
    .limit(1);
  const { payment, order, details } = found;
  return {
    orderStatus: order.orderStatus,
    reservationStatus: order.status,
    paymentStatus: payment.paymentStatus,
    detailsPaymentStatus: details.paymentStatus,
    amountRub: payment.amountRub,
    totalAmountRub: details.totalAmountRub,
    refundedAmountRub: payment.refundedAmountRub,
    hasOpenOrDoneRefund: refunds.length > 0,
    invoiceId: payment.invoiceId,
    receiptJson: payment.receiptJson,
    email: details.email,
    phone: details.phone,
  };
}

async function readRow(tx: Executor, paymentId: string): Promise<FinalReceiptRow | null> {
  const [row] = await tx
    .select()
    .from(robokassaFinalReceipts)
    .where(eq(robokassaFinalReceipts.paymentId, paymentId))
    .limit(1);
  return (row as FinalReceiptRow | undefined) ?? null;
}

export const finalReceiptStore: FinalReceiptStore = {
  get: (paymentId) => readRow(db, paymentId),
  snapshot: (paymentId) => readSnapshot(db, paymentId),
  claim: (paymentId) => db.transaction(async (tx) => {
    // Same locks as order status changes and refunds, so neither can slip in.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(74192063)`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(74192064)`);
    const row = await readRow(tx, paymentId);
    const snapshot = await readSnapshot(tx, paymentId);
    if (!row || row.status !== "queued" || !snapshot || !evaluateFinalReceipt(snapshot).ok) return false;
    await tx.update(robokassaFinalReceipts)
      .set({ status: "sending", reasonCode: null, attempts: row.attempts + 1, nextAttemptAt: new Date(), updatedAt: new Date() })
      .where(eq(robokassaFinalReceipts.paymentId, paymentId));
    await audit(tx, row, "sending", null);
    return true;
  }),
  transition: (paymentId, from, patch, expectedChecks) => db.transaction(async (tx) => {
    const before = await readRow(tx, paymentId);
    if (!before) return false;
    const updated = await tx.update(robokassaFinalReceipts)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(
        eq(robokassaFinalReceipts.paymentId, paymentId),
        eq(robokassaFinalReceipts.status, from),
        eq(robokassaFinalReceipts.checks, expectedChecks),
      ))
      .returning({ paymentId: robokassaFinalReceipts.paymentId });
    if (updated.length !== 1) return false;
    if (before.status !== patch.status || before.reasonCode !== patch.reasonCode) {
      await audit(tx, before, patch.status, patch.reasonCode);
    }
    return true;
  }),
};

export function closingReceiptEnabled() {
  return process.env.ROBOKASSA_SECOND_RECEIPT_ENABLED === "true";
}

async function post(url: string, body: string, contentType = "text/plain; charset=utf-8") {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": contentType },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  return { ok: response.ok, status: response.status, body: await response.json().catch(() => null) as unknown };
}

function signerSocket() {
  const socket = robokassaSignerSocketPath();
  if (!socket) throw new Error("Isolated signer is not configured.");
  return socket;
}

const merchantLogin = () => process.env.ROBOKASSA_MERCHANT_LOGIN?.trim() ?? "";

/** Maps the local signer's fixed error texts to codes; the text itself is never passed on. */
function signerFailureCode(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message === "Invalid receipt payload.") return "SIGNER_REJECTED_PAYLOAD";
  if (message === "Not found.") return "SIGNER_NO_ROUTE";
  if (message.endsWith("is not configured.")) return "SIGNER_NOT_CONFIGURED";
  if (message.includes("timed out")) return "SIGNER_TIMEOUT";
  return "SIGNER_ERROR";
}

/** Signing happens only in the isolated signer; this process never sees a live password. */
export const finalReceiptGateway: FinalReceiptGateway = {
  merchantId: merchantLogin,
  async notReady() {
    // Independent of accepting new payments: already paid orders still need their receipt.
    if (process.env.NODE_ENV !== "production" || !piiCollectionEnabled() || process.env.ROBOKASSA_TEST_MODE === "true") {
      return "PAYMENTS_NOT_LIVE";
    }
    if (!closingReceiptEnabled()) return "DISABLED";
    if (!merchantLogin() || !robokassaSignerSocketPath()) return "NOT_CONFIGURED";
    const health = await getRobokassaSignerHealth();
    if (!health?.ok || !health.liveConfigured) return "SIGNER_UNAVAILABLE";
    return health.receiptVersion === 2 ? null : "SIGNER_UPDATE_REQUIRED";
  },
  async operationState(invoiceId) {
    const signature = await signerSignOpState(signerSocket(), {
      merchantLogin: merchantLogin(), invoiceId, hashAlgorithm: "SHA256",
    });
    const url = new URL("https://auth.robokassa.ru/Merchant/WebService/Service.asmx/OpStateExt");
    url.searchParams.set("MerchantLogin", merchantLogin());
    url.searchParams.set("InvoiceID", String(invoiceId));
    url.searchParams.set("Signature", signature);
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error("Operation status is unavailable.");
    return parseRobokassaOperationState(await response.text()).stateCode;
  },
  signAttach: (payload) => signerSignClosingReceipt(signerSocket(), payload),
  sendAttach: (body) => post("https://ws.roboxchange.com/RoboFiscal/Receipt/Attach", body),
  async status(invoiceId) {
    let body: string;
    try {
      body = await signerSignReceiptStatus(signerSocket(), {
        merchantId: merchantLogin(),
        id: String(invoiceId),
      });
    } catch (error) {
      throw new StatusFailure(signerFailureCode(error));
    }
    if (typeof body !== "string" || !body) throw new StatusFailure("SIGNER_BAD_REPLY");
    try {
      return await post("https://ws.roboxchange.com/RoboFiscal/Receipt/Status", body, STATUS_CONTENT_TYPE);
    } catch (error) {
      const name = (error as { name?: unknown } | null)?.name;
      throw new StatusFailure(name === "TimeoutError" || name === "AbortError" ? "NETWORK_TIMEOUT" : "NETWORK_ERROR");
    }
  },
};

export const finalReceiptDeps: FinalReceiptDeps = { store: finalReceiptStore, gateway: finalReceiptGateway };

export function finalReceiptView(row: typeof robokassaFinalReceipts.$inferSelect) {
  return {
    receiptId: row.receiptId,
    status: row.status,
    reasonCode: row.reasonCode,
    fnNumber: row.fnNumber,
    fiscalDocumentNumber: row.fiscalDocumentNumber,
    fiscalDocumentAttribute: row.fiscalDocumentAttribute,
    fiscalDate: row.fiscalDate,
    updatedAt: row.updatedAt,
  };
}

export async function finalReceiptsByOrder(orderIds: string[]) {
  if (!piiCollectionEnabled() || orderIds.length === 0) return new Map<string, ReturnType<typeof finalReceiptView>>();
  await ensureFinalReceiptSchema();
  const rows = await db.select().from(robokassaFinalReceipts).where(inArray(robokassaFinalReceipts.orderId, orderIds));
  return new Map(rows.map((row) => [row.orderId, finalReceiptView(row)]));
}

let running = false;
let again = false;

export async function runFinalReceiptQueue(): Promise<void> {
  if (!piiCollectionEnabled()) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    await ensureFinalReceiptSchema();
    const now = new Date();
    const due = await db
      .select({ paymentId: robokassaFinalReceipts.paymentId })
      .from(robokassaFinalReceipts)
      .where(or(
        and(
          inArray(robokassaFinalReceipts.status, ["queued", "submitted", "unknown", "failed"]),
          lte(robokassaFinalReceipts.nextAttemptAt, now),
        ),
        and(
          eq(robokassaFinalReceipts.status, "sending"),
          lte(robokassaFinalReceipts.updatedAt, new Date(now.getTime() - STALE_SENDING_MS)),
        ),
      ))
      .orderBy(asc(robokassaFinalReceipts.nextAttemptAt))
      .limit(10);
    for (const { paymentId } of due) await processFinalReceipt(finalReceiptDeps, paymentId);
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    logger.error({ code: typeof code === "string" ? code : "UNKNOWN" }, "Closing receipt queue failed");
  } finally {
    running = false;
    if (again) {
      again = false;
      void runFinalReceiptQueue();
    }
  }
}

export function startFinalReceiptWorker(intervalMs = 60_000) {
  if (!piiCollectionEnabled()) return;
  // After a restart, resume queued work and reconcile sent/failed receipts using Status only.
  void ensureFinalReceiptSchema()
    .then(async () => {
      const now = new Date();
      await db.update(robokassaFinalReceipts)
        .set({ nextAttemptAt: now, checks: 0 })
        .where(eq(robokassaFinalReceipts.status, "queued"));
      await db.update(robokassaFinalReceipts)
        .set({ nextAttemptAt: now })
        .where(inArray(robokassaFinalReceipts.status, ["submitted", "unknown", "failed"]));
    })
    .then(() => runFinalReceiptQueue())
    .catch(() => logger.error("Closing receipt queue could not start"));
  setInterval(() => void runFinalReceiptQueue(), intervalMs).unref();
}
