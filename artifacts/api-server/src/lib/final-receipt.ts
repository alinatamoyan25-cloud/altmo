/**
 * Closing ("second") fiscal receipt: pure rules and state machine.
 * No value imports, so tests run it without a database, network or secrets.
 * https://docs.robokassa.ru/ru/second-receipt.html
 */

export type FinalReceiptStatus =
  | "queued" // nothing has been sent; safe to send
  | "sending" // Attach is in flight
  | "submitted" // Robokassa accepted the request, registration pending
  | "registered" // the fiscal document exists
  | "failed" // Robokassa reported an error
  | "unknown" // sent, outcome unknown: only status checks until reconciled
  | "blocked"; // must not be fiscalised automatically

export type ReceiptRequisites = {
  fnNumber: string | null;
  fiscalDocumentNumber: string | null;
  fiscalDocumentAttribute: string | null;
  fiscalDate: string | null;
};

export type FinalReceiptRow = {
  paymentId: string;
  orderId: string;
  receiptId: string;
  status: FinalReceiptStatus;
  reasonCode: string | null;
  attempts: number;
  checks: number;
  updatedAt: Date;
} & Partial<ReceiptRequisites>;

export type FinalReceiptSnapshot = {
  orderStatus: string | null;
  reservationStatus: string;
  paymentStatus: string;
  detailsPaymentStatus: string;
  amountRub: number;
  totalAmountRub: number;
  refundedAmountRub: number;
  hasOpenOrDoneRefund: boolean;
  invoiceId: number;
  /** The receipt stored when the payment was created; never rebuilt from the catalog. */
  receiptJson: string;
  email: string;
  phone: string;
};

export type ClosingReceiptItem = {
  name: string;
  quantity: number;
  sum: number;
  tax: "none";
  payment_method: "full_payment";
  payment_object: "commodity" | "service";
};

export type ReceiptClient = { email: string } | { phone: string };

export type Evaluation =
  | { ok: true; items: ClosingReceiptItem[]; client: ReceiptClient }
  | { ok: false; reason: string };

export function evaluateFinalReceipt(snapshot: FinalReceiptSnapshot): Evaluation {
  const no = (reason: string): Evaluation => ({ ok: false, reason });
  if (snapshot.orderStatus !== "received" || snapshot.reservationStatus !== "completed") {
    return no("ORDER_NOT_HANDED_OVER");
  }
  if (snapshot.paymentStatus === "refunded" || snapshot.detailsPaymentStatus === "refunded") return no("REFUNDED");
  if (
    snapshot.paymentStatus === "partially_refunded"
    || snapshot.refundedAmountRub > 0
    || snapshot.hasOpenOrDoneRefund
  ) return no("REFUND_PRESENT");
  if (snapshot.paymentStatus !== "succeeded" || snapshot.detailsPaymentStatus !== "succeeded") {
    return no("PAYMENT_NOT_CONFIRMED");
  }

  let receipt: { sno?: unknown; items?: unknown };
  try {
    receipt = JSON.parse(snapshot.receiptJson) as typeof receipt;
  } catch {
    return no("FIRST_RECEIPT_INVALID");
  }
  if (receipt?.sno !== "usn_income" || !Array.isArray(receipt.items) || receipt.items.length === 0) {
    return no("FIRST_RECEIPT_INVALID");
  }
  const items: ClosingReceiptItem[] = [];
  for (const raw of receipt.items as Array<Record<string, unknown>>) {
    if (
      !raw
      || typeof raw.name !== "string" || !raw.name.trim() || raw.name.length > 128
      || !Number.isSafeInteger(raw.quantity) || (raw.quantity as number) < 1
      || !Number.isSafeInteger(raw.sum) || (raw.sum as number) <= 0
      || raw.tax !== "none"
      || raw.payment_method !== "full_prepayment"
      || (raw.payment_object !== "commodity" && raw.payment_object !== "service")
    ) return no("FIRST_RECEIPT_INVALID");
    items.push({
      name: raw.name,
      quantity: raw.quantity as number,
      sum: raw.sum as number,
      tax: "none",
      payment_method: "full_payment",
      payment_object: raw.payment_object,
    });
  }
  const total = items.reduce((sum, item) => sum + item.sum, 0);
  if (total !== snapshot.amountRub || total !== snapshot.totalAmountRub) return no("AMOUNT_MISMATCH");

  const email = snapshot.email.trim();
  let phone = snapshot.phone.replace(/\D/g, "");
  if (phone.length === 10) phone = `7${phone}`;
  if (phone.length === 11 && phone.startsWith("8")) phone = `7${phone.slice(1)}`;
  if (email) return { ok: true, items, client: { email } };
  if (phone.length === 11) return { ok: true, items, client: { phone } };
  return no("NO_BUYER_CONTACT");
}

export function buildClosingReceipt(input: {
  merchantId: string;
  id: string;
  originId: string;
  items: ClosingReceiptItem[];
  client: ReceiptClient;
}) {
  if (!input.merchantId || !/^\d+$/.test(input.id) || !/^\d+$/.test(input.originId) || input.id === input.originId) {
    throw new Error("Closing receipt identifiers are invalid.");
  }
  const total = input.items.reduce((sum, item) => sum + item.sum, 0);
  return {
    merchantId: input.merchantId,
    id: input.id,
    originId: input.originId,
    operation: "sell",
    sno: "usn_income",
    url: "https://altamo.store",
    total,
    items: input.items,
    client: input.client,
    payments: [{ type: 2, sum: total }], // offsets the advance; no money moves
  };
}

/** Content type the official Robokassa SDKs send with Receipt/Status. */
export const STATUS_CONTENT_TYPE = "application/json; charset=utf-8";

export type ProviderReply = { ok: boolean; body: unknown; status?: number };

/** Why a status query failed, as a fixed code: never provider text, secrets or personal data. */
export class StatusFailure extends Error {
  detail: string;
  constructor(detail: string) {
    super(detail);
    this.detail = detail;
  }
}

export function parseAttachReply(reply: ProviderReply): "accepted" | "rejected" | "unknown" {
  const raw = (reply.body as { ResultCode?: unknown } | null)?.ResultCode;
  const code = raw === undefined || raw === null ? "" : String(raw);
  if (code === "3" || code === "1000") return "rejected";
  if (reply.ok && (code === "0" || code === "1" || code === "2")) return "accepted";
  return "unknown";
}

export type StatusReply =
  | { kind: "registered"; requisites: ReceiptRequisites }
  | { kind: "pending" | "failed" | "empty" }
  | { kind: "error"; detail: string };

export function parseStatusReply(reply: ProviderReply): StatusReply {
  const body = reply.body as { Code?: unknown; Statuses?: unknown } | null;
  const error = (detail: string): StatusReply => ({ kind: "error", detail });
  if (!reply.ok) return error(`HTTP_${Number.isInteger(reply.status) ? reply.status : "ERROR"}`);
  if (!body || typeof body !== "object") return error("FORMAT_NOT_JSON");
  const requestCode = String(body.Code);
  if (requestCode !== "0") return error(/^\d{1,5}$/.test(requestCode) ? `ROBOKASSA_${requestCode}` : "FORMAT_NO_CODE");
  const statuses = Array.isArray(body.Statuses) ? body.Statuses as Array<Record<string, unknown>> : [];
  if (statuses.length === 0) return { kind: "empty" };
  const finalStatus = statuses.at(-1);
  if (!finalStatus || typeof finalStatus !== "object" || Array.isArray(finalStatus)) {
    return error("FORMAT_UNKNOWN_STATUS");
  }
  const code = String(finalStatus.Code).toLowerCase();
  if (code === "done" || code === "2") {
    const text = (value: unknown) => typeof value === "string" && value.length <= 64 ? value : null;
    return {
      kind: "registered",
      requisites: {
        fnNumber: text(finalStatus.FnNumber),
        fiscalDocumentNumber: text(finalStatus.FiscalDocumentNumber),
        fiscalDocumentAttribute: text(finalStatus.FiscalDocumentAttribute),
        fiscalDate: text(finalStatus.FiscalDate),
      },
    };
  }
  if (["wait", "1", "none", "0"].includes(code)) return { kind: "pending" };
  if (["fail", "3", "notprovided", "4"].includes(code)) return { kind: "failed" };
  return error("FORMAT_UNKNOWN_STATUS");
}

export type FinalReceiptPatch = {
  status: FinalReceiptStatus;
  reasonCode: string | null;
  nextAttemptAt: Date | null;
  checks?: number;
} & Partial<ReceiptRequisites>;

export interface FinalReceiptStore {
  get(paymentId: string): Promise<FinalReceiptRow | null>;
  snapshot(paymentId: string): Promise<FinalReceiptSnapshot | null>;
  /** Atomically re-checks the order and moves queued -> sending. */
  claim(paymentId: string): Promise<boolean>;
  /** Compare-and-set by state and check counter; records an audit event on state/reason changes. */
  transition(
    paymentId: string,
    from: FinalReceiptStatus,
    patch: FinalReceiptPatch,
    expectedChecks: number,
  ): Promise<boolean>;
}

export interface FinalReceiptGateway {
  merchantId(): string;
  /** A reason code while sending is not possible, otherwise null. */
  notReady(): Promise<string | null>;
  operationState(invoiceId: number): Promise<number | null>;
  /** Signs only; nothing is sent to the provider. */
  signAttach(payload: ReturnType<typeof buildClosingReceipt>): Promise<string>;
  sendAttach(body: string): Promise<ProviderReply>;
  /** Receipt/Status is keyed by the original payment InvId, not the closing receipt ID. */
  status(invoiceId: number): Promise<ProviderReply>;
}

export type FinalReceiptDeps = {
  store: FinalReceiptStore;
  gateway: FinalReceiptGateway;
  now?: () => Date;
};

export const STALE_SENDING_MS = 2 * 60_000;
const MAX_AUTOMATIC_CHECKS = 48;

function later(deps: FinalReceiptDeps, step: number) {
  const now = (deps.now ?? (() => new Date()))().getTime();
  return new Date(now + Math.min(3600, 30 * 2 ** Math.min(step, 10)) * 1000);
}

async function submit(deps: FinalReceiptDeps, row: FinalReceiptRow) {
  const { store, gateway } = deps;
  const wait = (reasonCode: string) => store.transition(row.paymentId, "queued", {
    status: "queued",
    reasonCode,
    checks: row.checks + 1,
    nextAttemptAt: later(deps, row.checks),
  }, row.checks);
  const block = (reasonCode: string) =>
    store.transition(
      row.paymentId,
      "queued",
      { status: "blocked", reasonCode, nextAttemptAt: null },
      row.checks,
    );

  const reason = await gateway.notReady();
  if (reason) return wait(reason);
  const snapshot = await store.snapshot(row.paymentId);
  if (!snapshot) return block("PAYMENT_NOT_CONFIRMED");
  const evaluation = evaluateFinalReceipt(snapshot);
  if (!evaluation.ok) return block(evaluation.reason);

  let body: string;
  try {
    const state = await gateway.operationState(snapshot.invoiceId);
    if (state === 60 || state === 10) return block("PAYMENT_RETURNED");
    if (state !== 100) return wait("PAYMENT_STATE_UNCONFIRMED");
    body = await gateway.signAttach(buildClosingReceipt({
      merchantId: gateway.merchantId(),
      id: row.receiptId,
      originId: String(snapshot.invoiceId),
      items: evaluation.items,
      client: evaluation.client,
    }));
  } catch {
    return wait("PREPARATION_FAILED");
  }
  if (!(await store.claim(row.paymentId))) return false;

  let outcome: "accepted" | "rejected" | "unknown";
  try {
    outcome = parseAttachReply(await gateway.sendAttach(body));
  } catch {
    outcome = "unknown";
  }
  const next: Record<typeof outcome, FinalReceiptPatch> = {
    accepted: { status: "submitted", reasonCode: null, checks: 0, nextAttemptAt: later(deps, 0) },
    rejected: { status: "failed", reasonCode: "PROVIDER_REJECTED", nextAttemptAt: null },
    unknown: { status: "unknown", reasonCode: "OUTCOME_UNKNOWN", checks: 0, nextAttemptAt: later(deps, 1) },
  };
  return store.transition(row.paymentId, "sending", next[outcome], row.checks);
}

async function readStatus(deps: FinalReceiptDeps, row: FinalReceiptRow): Promise<StatusReply> {
  try {
    const snapshot = await deps.store.snapshot(row.paymentId);
    if (!snapshot) return { kind: "error", detail: "PAYMENT_NOT_FOUND" };
    return parseStatusReply(await deps.gateway.status(snapshot.invoiceId));
  } catch (error) {
    return { kind: "error", detail: error instanceof StatusFailure ? error.detail : "INTERNAL_ERROR" };
  }
}

/** Status query only: never sends a receipt. */
async function reconcile(deps: FinalReceiptDeps, row: FinalReceiptRow, reply: StatusReply) {
  const move = (patch: FinalReceiptPatch) =>
    deps.store.transition(row.paymentId, row.status, patch, row.checks);
  if (reply.kind === "registered") {
    return move({
      status: "registered",
      reasonCode: null,
      checks: row.checks + 1,
      nextAttemptAt: null,
      ...reply.requisites,
    });
  }
  if (reply.kind === "failed") {
    return move({
      status: "failed",
      reasonCode: "PROVIDER_FAILED",
      checks: row.checks + 1,
      nextAttemptAt: null,
    });
  }
  const checks = row.checks + 1;
  const exhausted = checks >= MAX_AUTOMATIC_CHECKS;
  const nextAttemptAt = exhausted ? null : later(deps, checks);
  if (reply.kind === "pending") {
    return move({
      status: "submitted",
      reasonCode: exhausted ? "NEEDS_MANUAL_CHECK" : null,
      checks,
      nextAttemptAt: exhausted ? null : later(deps, checks),
    });
  }
  return move({
    status: row.status,
    reasonCode: exhausted ? "NEEDS_MANUAL_CHECK" : row.reasonCode ?? "STATUS_UNAVAILABLE",
    checks,
    nextAttemptAt,
  });
}

const statusChecksInFlight = new Map<string, Promise<{ reply: StatusReply; saved: boolean }>>();

async function checkAndReconcile(deps: FinalReceiptDeps, row: FinalReceiptRow) {
  const existing = statusChecksInFlight.get(row.paymentId);
  if (existing) return existing;

  const check = (async () => {
    const reply = await readStatus(deps, row);
    const saved = await reconcile(deps, row, reply);
    return { reply, saved };
  })();
  statusChecksInFlight.set(row.paymentId, check);
  try {
    return await check;
  } finally {
    if (statusChecksInFlight.get(row.paymentId) === check) {
      statusChecksInFlight.delete(row.paymentId);
    }
  }
}

/** One automatic step for one receipt. */
export async function processFinalReceipt(deps: FinalReceiptDeps, paymentId: string) {
  const row = await deps.store.get(paymentId);
  if (!row) return;
  if (row.status === "queued") {
    await submit(deps, row);
  } else if (row.status === "sending") {
    const age = (deps.now ?? (() => new Date()))().getTime() - row.updatedAt.getTime();
    // A restart interrupted the request: it may have arrived, so never resend blindly.
    if (age > STALE_SENDING_MS) {
      await deps.store.transition(paymentId, "sending", {
        status: "unknown", reasonCode: "OUTCOME_UNKNOWN", checks: 0, nextAttemptAt: later(deps, 0),
      }, row.checks);
    }
  } else if (row.status === "submitted" || row.status === "unknown" || row.status === "failed") {
    if (await deps.gateway.notReady()) return;
    await checkAndReconcile(deps, row);
  }
}

export type ManualResult =
  | { ok: true; statusCheck?: StatusReply; statusSaved?: boolean }
  | { ok: false; reason: string; detail?: string; statusCheck?: StatusReply };

/** Owner-initiated check or retry. A retry always asks Robokassa for the status first. */
export async function recoverFinalReceipt(
  deps: FinalReceiptDeps,
  paymentId: string,
  action: "check" | "retry",
  confirmedAbsent = false,
): Promise<ManualResult> {
  const row = await deps.store.get(paymentId);
  if (!row) return { ok: false, reason: "NOT_FOUND" };
  if (action === "check") {
    if (row.status === "registered") {
      return { ok: false, reason: "ALREADY_REGISTERED" };
    }
    if (row.status === "queued" || row.status === "sending" || row.status === "blocked") {
      return { ok: false, reason: "NOT_SUBMITTED" };
    }
    const notReady = await deps.gateway.notReady();
    if (notReady) return { ok: false, reason: notReady };
    const result = await checkAndReconcile(deps, row);
    return { ok: true, statusCheck: result.reply, statusSaved: result.saved };
  }
  const requeue = async (from: FinalReceiptStatus) => {
    const moved = await deps.store.transition(paymentId, from, {
      status: "queued", reasonCode: null, checks: 0, nextAttemptAt: (deps.now ?? (() => new Date()))(),
    }, row.checks);
    if (moved) await processFinalReceipt(deps, paymentId);
  };

  if (row.status === "queued") {
    await processFinalReceipt(deps, paymentId);
    return { ok: true };
  }
  if (row.status === "blocked") {
    const snapshot = await deps.store.snapshot(paymentId);
    const evaluation = snapshot ? evaluateFinalReceipt(snapshot) : null;
    if (!evaluation?.ok) return { ok: false, reason: evaluation?.reason ?? "PAYMENT_NOT_CONFIRMED" };
    await requeue("blocked");
    return { ok: true };
  }
  if (row.status === "registered") return { ok: true };
  if (row.status === "sending") {
    await processFinalReceipt(deps, paymentId);
    return { ok: true };
  }
  const notReady = await deps.gateway.notReady();
  if (notReady) return { ok: false, reason: notReady };
  if (action === "retry" && row.status !== "submitted") {
    if (!confirmedAbsent) return { ok: false, reason: "CONFIRMATION_REQUIRED" };
    const reply = await readStatus(deps, row);
    if (reply.kind === "error") return { ok: false, reason: "STATUS_UNAVAILABLE", detail: reply.detail };
    if (reply.kind === "registered" || reply.kind === "pending") {
      await reconcile(deps, row, reply);
    } else {
      await requeue(row.status);
    }
    return { ok: true };
  }
  const reply = await readStatus(deps, row);
  await reconcile(deps, row, reply);
  return reply.kind === "error"
    ? { ok: false, reason: "STATUS_UNAVAILABLE", detail: reply.detail }
    : { ok: true };
}
