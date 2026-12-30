import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildClosingReceipt,
  evaluateFinalReceipt,
  parseAttachReply,
  parseStatusReply,
  processFinalReceipt,
  recoverFinalReceipt,
  StatusFailure,
  STATUS_CONTENT_TYPE,
} from "../src/lib/final-receipt.ts";

const line = (name, quantity, sum, payment_object = "commodity") =>
  ({ name, quantity, sum, payment_method: "full_prepayment", payment_object, tax: "none" });

const paid = (overrides = {}) => ({
  orderStatus: "received",
  reservationStatus: "completed",
  paymentStatus: "succeeded",
  detailsPaymentStatus: "succeeded",
  amountRub: 5490,
  totalAmountRub: 5490,
  refundedAmountRub: 0,
  hasOpenOrDoneRefund: false,
  invoiceId: 920,
  receiptJson: JSON.stringify({ sno: "usn_income", items: [line("Чайник", 2, 5000), line("Доставка", 1, 490, "service")] }),
  email: "buyer@example.test",
  phone: "+7 (999) 000-00-00",
  ...overrides,
});

function harness({ snapshot = paid(), row = {}, ...gateway } = {}) {
  const state = {
    snapshot,
    row: { paymentId: "p", orderId: "o", receiptId: "921", status: "queued", reasonCode: null, attempts: 0, checks: 0, updatedAt: new Date(0), ...row },
    sent: [],
    statusCalls: 0,
    statusInvoiceIds: [],
  };
  const store = {
    get: async () => ({ ...state.row }),
    snapshot: async () => state.snapshot,
    claim: async () => {
      if (state.row.status !== "queued" || !evaluateFinalReceipt(state.snapshot).ok) return false;
      state.row = { ...state.row, status: "sending", attempts: state.row.attempts + 1 };
      return true;
    },
    transition: async (_id, from, patch, expectedChecks) => {
      if (state.row.status !== from || state.row.checks !== expectedChecks) return false;
      state.row = { ...state.row, ...patch };
      return true;
    },
  };
  const deps = {
    store,
    gateway: {
      merchantId: () => "altamo",
      notReady: async () => null,
      operationState: async () => 100,
      signAttach: async (payload) => JSON.stringify(payload),
      sendAttach: async (body) => { state.sent.push(JSON.parse(body)); return { ok: true, body: { ResultCode: "0" } }; },
      status: async (invoiceId) => {
        state.statusCalls += 1;
        state.statusInvoiceIds.push(invoiceId);
        return { ok: true, body: { Code: "0", Statuses: [] } };
      },
      ...gateway,
    },
    now: () => new Date(10_000_000),
  };
  return { state, deps };
}

test("closing receipt offsets the stored prepayment: same lines, full_payment, payments type 2", async () => {
  const { state, deps } = harness();
  await processFinalReceipt(deps, "p");
  assert.equal(state.row.status, "submitted");
  assert.deepEqual(state.sent, [{
    merchantId: "altamo",
    id: "921",
    originId: "920",
    operation: "sell",
    sno: "usn_income",
    url: "https://altamo.store",
    total: 5490,
    items: [
      { name: "Чайник", quantity: 2, sum: 5000, tax: "none", payment_method: "full_payment", payment_object: "commodity" },
      { name: "Доставка", quantity: 1, sum: 490, tax: "none", payment_method: "full_payment", payment_object: "service" },
    ],
    client: { email: "buyer@example.test" },
    payments: [{ type: 2, sum: 5490 }],
  }]);
  assert.throws(() => buildClosingReceipt({ merchantId: "altamo", id: "1", originId: "1", items: [], client: { email: "a@b.test" } }));
});

test("no receipt for payment, shipment, cancellation, refunds or inconsistent data", async () => {
  const cases = {
    ORDER_NOT_HANDED_OVER: [{ orderStatus: "paid", reservationStatus: "reserved" }, { orderStatus: "shipped" }, { orderStatus: "cancelled" }],
    REFUNDED: [{ paymentStatus: "refunded" }],
    REFUND_PRESENT: [{ paymentStatus: "partially_refunded" }, { refundedAmountRub: 1 }, { hasOpenOrDoneRefund: true }],
    PAYMENT_NOT_CONFIRMED: [{ paymentStatus: "pending" }, { paymentStatus: "cancelled" }],
    AMOUNT_MISMATCH: [{ amountRub: 5491 }, { totalAmountRub: 1 }],
    FIRST_RECEIPT_INVALID: [{ receiptJson: "x" }, { receiptJson: JSON.stringify({ sno: "osn", items: [line("A", 1, 5490)] }) }],
  };
  for (const [reason, variants] of Object.entries(cases)) {
    for (const variant of variants) {
      const { state, deps } = harness({ snapshot: paid(variant) });
      await processFinalReceipt(deps, "p");
      assert.equal(state.row.status, "blocked", reason);
      assert.equal(state.row.reasonCode, reason);
      assert.equal(state.sent.length, 0);
    }
  }
});

test("a return seen at Robokassa blocks; an unconfirmed or unready state waits without sending", async () => {
  for (const [override, status, reason] of [
    [{ operationState: async () => 60 }, "blocked", "PAYMENT_RETURNED"],
    [{ operationState: async () => 50 }, "queued", "PAYMENT_STATE_UNCONFIRMED"],
    [{ operationState: async () => { throw new Error("x"); } }, "queued", "PREPARATION_FAILED"],
    [{ notReady: async () => "SIGNER_UPDATE_REQUIRED" }, "queued", "SIGNER_UPDATE_REQUIRED"],
  ]) {
    const { state, deps } = harness(override);
    await processFinalReceipt(deps, "p");
    assert.deepEqual([state.row.status, state.row.reasonCode, state.sent.length], [status, reason, 0]);
  }
});

test("parallel processing sends exactly once", async () => {
  const { state, deps } = harness();
  await Promise.all([processFinalReceipt(deps, "p"), processFinalReceipt(deps, "p"), recoverFinalReceipt(deps, "p", "check")]);
  await processFinalReceipt(deps, "p");
  assert.equal(state.sent.length, 1);
});

test("a lost answer is reconciled by status and never resent automatically", async () => {
  let sends = 0;
  const { state, deps } = harness({ sendAttach: async () => { sends += 1; throw new Error("timeout"); } });
  await processFinalReceipt(deps, "p");
  assert.equal(state.row.status, "unknown");
  for (let i = 0; i < 5; i += 1) await processFinalReceipt(deps, "p");
  assert.equal(sends, 1);
  assert.equal(state.statusCalls, 5);
  assert.deepEqual(state.statusInvoiceIds, [920, 920, 920, 920, 920]);
  assert.equal(state.row.status, "unknown");

  deps.gateway.status = async () => ({ ok: true, body: { Code: "0", Statuses: [{ Code: "Done", FnNumber: "1", FiscalDocumentNumber: "2", FiscalDocumentAttribute: "3", FiscalDate: "d" }] } });
  assert.deepEqual(await recoverFinalReceipt(deps, "p", "retry", true), { ok: true });
  assert.equal(sends, 1);
  assert.equal(state.row.status, "registered");
  assert.equal(state.row.fiscalDocumentNumber, "2");
});

test("manual status checks use the original InvId, persist the result, and never Attach", async () => {
  const { state, deps } = harness({
    row: { status: "submitted" },
    status: async (invoiceId) => {
      state.statusCalls += 1;
      state.statusInvoiceIds.push(invoiceId);
      return { ok: true, body: { Code: "0", Statuses: [{ Code: "Done" }, { Code: "Wait" }] } };
    },
  });

  assert.deepEqual(await recoverFinalReceipt(deps, "p", "check"), {
    ok: true,
    statusCheck: { kind: "pending" },
    statusSaved: true,
  });
  assert.deepEqual(state.statusInvoiceIds, [920]);
  assert.equal(state.row.receiptId, "921");
  assert.equal(state.row.status, "submitted");
  assert.equal(state.row.checks, 1);
  assert.equal(state.sent.length, 0);

  // A check on a not-yet-submitted state cannot trigger Attach or change it.
  const queued = harness({ row: { status: "queued" } });
  const queuedBefore = { ...queued.state.row };
  assert.deepEqual(await recoverFinalReceipt(queued.deps, "p", "check"), {
    ok: false,
    reason: "NOT_SUBMITTED",
  });
  assert.equal(queued.state.statusCalls, 0);
  assert.deepEqual(queued.state.row, queuedBefore);
  assert.equal(queued.state.sent.length, 0);
});

test("Code 1000 is unavailable, persists no fiscal failure, and never sends Attach", async () => {
  const { state, deps } = harness({
    row: { status: "submitted", reasonCode: "STATUS_UNAVAILABLE" },
    status: async (invoiceId) => {
      state.statusInvoiceIds.push(invoiceId);
      return { ok: true, body: { Code: "1000", Description: "redacted", Statuses: null } };
    },
  });
  assert.deepEqual(await recoverFinalReceipt(deps, "p", "check"), {
    ok: true,
    statusCheck: { kind: "error", detail: "ROBOKASSA_1000" },
    statusSaved: true,
  });
  assert.deepEqual(state.statusInvoiceIds, [920]);
  assert.equal(state.row.status, "submitted");
  assert.equal(state.row.reasonCode, "STATUS_UNAVAILABLE");
  assert.equal(state.row.checks, 1);
  assert.equal(state.sent.length, 0);
  assert.equal(parseStatusReply({
    ok: true,
    body: { Code: "1000", Description: "redacted", Statuses: null },
  }).kind, "error");
});

test("an interrupted send becomes unknown, not queued", async () => {
  const { state, deps } = harness({ row: { status: "sending" } });
  await processFinalReceipt(deps, "p");
  assert.deepEqual([state.row.status, state.sent.length], ["unknown", 0]);
});

test("manual retry needs confirmation and a readable status, and keeps the same receipt number", async () => {
  const { state, deps } = harness({ row: { status: "failed" } });
  assert.deepEqual(await recoverFinalReceipt(deps, "p", "retry"), { ok: false, reason: "CONFIRMATION_REQUIRED" });
  const working = deps.gateway.status;
  deps.gateway.status = async () => { throw new Error("x"); };
  assert.deepEqual(await recoverFinalReceipt(deps, "p", "retry", true), { ok: false, reason: "STATUS_UNAVAILABLE", detail: "INTERNAL_ERROR" });
  assert.equal(state.sent.length, 0);
  deps.gateway.status = working;
  assert.deepEqual(await recoverFinalReceipt(deps, "p", "retry", true), { ok: true });
  assert.deepEqual([state.sent.length, state.sent[0].id, state.row.status], [1, "921", "submitted"]);
});

test("a refund that appears before retry keeps the receipt from being sent", async () => {
  const { state, deps } = harness({ row: { status: "failed" }, snapshot: paid({ hasOpenOrDoneRefund: true }) });
  await recoverFinalReceipt(deps, "p", "retry", true);
  assert.deepEqual([state.row.status, state.row.reasonCode, state.sent.length], ["blocked", "REFUND_PRESENT", 0]);
});

test("provider replies are classified conservatively", () => {
  assert.equal(parseAttachReply({ ok: true, body: { ResultCode: "0" } }), "accepted");
  assert.equal(parseAttachReply({ ok: true, body: { ResultCode: "3" } }), "rejected");
  assert.equal(parseAttachReply({ ok: false, body: null }), "unknown");
  assert.equal(parseAttachReply({ ok: true, body: {} }), "unknown");
  const status = (body, ok = true) => parseStatusReply({ ok, body }).kind;
  assert.equal(status({ Code: "0", Statuses: [{ Code: "Wait" }] }), "pending");
  assert.equal(status({ Code: "0", Statuses: [{ Code: "Fail" }] }), "failed");
  assert.equal(status({ Code: "0", Statuses: [{ Code: "Done" }, { Code: "Wait" }] }), "pending");
  assert.equal(status({ Code: "0", Statuses: [{ Code: "Done" }, { Code: "Fail" }] }), "failed");
  assert.equal(status({ Code: "0", Statuses: [] }), "empty");
  assert.equal(status({ Code: "1001", Statuses: null }), "error");
  assert.equal(status({}, false), "error");
});

test("only the final Statuses entry can confirm the closing receipt", () => {
  const parsed = parseStatusReply({
    ok: true,
    body: {
      Code: "0",
      Statuses: [
        { Code: "Done", FnNumber: "first-fn", FiscalDocumentNumber: "first-fd" },
        { Code: "Done", FnNumber: "second-fn", FiscalDocumentNumber: "second-fd" },
      ],
    },
  });
  assert.deepEqual(parsed, {
    kind: "registered",
    requisites: {
      fnNumber: "second-fn",
      fiscalDocumentNumber: "second-fd",
      fiscalDocumentAttribute: null,
      fiscalDate: null,
    },
  });
  assert.deepEqual(parseStatusReply({
    ok: true,
    body: { Code: "0", Statuses: [{ Code: "Done" }, { Code: "unrecognized" }] },
  }), { kind: "error", detail: "FORMAT_UNKNOWN_STATUS" });
});

test("a confirmed final receipt is saved and clears a stale status error", async () => {
  const { state, deps } = harness({
    row: { status: "submitted", reasonCode: "STATUS_UNAVAILABLE", checks: 4 },
    status: async (invoiceId) => {
      state.statusInvoiceIds.push(invoiceId);
      return {
        ok: true,
        body: {
          Code: "0",
          Statuses: [
            { Code: "Done", FiscalDocumentNumber: "first-receipt" },
            {
              Code: "Done",
              FnNumber: "fn-final",
              FiscalDocumentNumber: "fd-final",
              FiscalDocumentAttribute: "fp-final",
              FiscalDate: "2026-12-30",
            },
          ],
        },
      };
    },
  });

  const result = await recoverFinalReceipt(deps, "p", "check");
  assert.equal(result.ok, true);
  assert.equal(result.statusSaved, true);
  assert.equal(result.statusCheck?.kind, "registered");
  assert.deepEqual(state.statusInvoiceIds, [920]);
  assert.equal(state.row.status, "registered");
  assert.equal(state.row.reasonCode, null);
  assert.equal(state.row.checks, 5);
  assert.equal(state.row.fiscalDocumentNumber, "fd-final");
  assert.equal(state.row.fiscalDocumentAttribute, "fp-final");
  assert.equal(state.sent.length, 0);
});

test("an automatic status-only reconciliation can repair an old failed state", async () => {
  const { state, deps } = harness({
    row: { status: "failed", reasonCode: "PROVIDER_REJECTED", checks: 2 },
    status: async (invoiceId) => {
      state.statusInvoiceIds.push(invoiceId);
      return {
        ok: true,
        body: {
          Code: "0",
          Statuses: [
            { Code: "Done", FiscalDocumentNumber: "final-fd" },
          ],
        },
      };
    },
  });

  await processFinalReceipt(deps, "p");
  assert.deepEqual(state.statusInvoiceIds, [920]);
  assert.equal(state.row.status, "registered");
  assert.equal(state.row.reasonCode, null);
  assert.equal(state.row.fiscalDocumentNumber, "final-fd");
  assert.equal(state.sent.length, 0);
});

test("a temporary status outage keeps a failed receipt eligible for safe recheck", async () => {
  const { state, deps } = harness({
    row: { status: "failed", reasonCode: "PROVIDER_REJECTED", checks: 2 },
    status: async () => { throw new Error("temporary outage"); },
  });

  await processFinalReceipt(deps, "p");
  assert.equal(state.row.status, "failed");
  assert.equal(state.row.reasonCode, "PROVIDER_REJECTED");
  assert.equal(state.row.checks, 3);
  assert.ok(state.row.nextAttemptAt instanceof Date);
  assert.equal(state.sent.length, 0);
});

test("a temporary error cannot downgrade a confirmed registered receipt", async () => {
  const { state, deps } = harness({
    row: { status: "registered", reasonCode: null, checks: 3 },
    status: async () => {
      state.statusCalls += 1;
      throw new Error("temporary outage");
    },
  });

  assert.deepEqual(await recoverFinalReceipt(deps, "p", "check"), {
    ok: false,
    reason: "ALREADY_REGISTERED",
  });
  assert.equal(state.statusCalls, 0);
  assert.equal(state.row.status, "registered");
  assert.equal(state.sent.length, 0);
});

test("concurrent manual checks share one provider read and one database reconciliation", async () => {
  let release;
  const statusPromise = new Promise((resolve) => { release = resolve; });
  const { state, deps } = harness({
    row: { status: "submitted", reasonCode: "STATUS_UNAVAILABLE" },
    status: async () => {
      state.statusCalls += 1;
      await statusPromise;
      return { ok: true, body: { Code: "0", Statuses: [{ Code: "Done", FiscalDocumentNumber: "fd" }] } };
    },
  });

  const first = recoverFinalReceipt(deps, "p", "check");
  const second = recoverFinalReceipt(deps, "p", "check");
  await new Promise((resolve) => setImmediate(resolve));
  release();
  const results = await Promise.all([first, second]);
  assert.equal(state.statusCalls, 1);
  assert.deepEqual(results.map((result) => result.statusSaved), [true, true]);
  assert.equal(state.row.status, "registered");
  assert.equal(state.row.reasonCode, null);
  assert.equal(state.sent.length, 0);
});

test("a failed status query yields a safe code, never provider text, and sends nothing", async () => {
  const cases = [
    [async () => ({ ok: false, status: 502, body: null }), "HTTP_502"],
    [async () => ({ ok: true, status: 200, body: null }), "FORMAT_NOT_JSON"],
    [async () => ({ ok: true, status: 200, body: { Code: "1001", Description: "private text", Statuses: null } }), "ROBOKASSA_1001"],
    [async () => ({ ok: true, status: 200, body: { Code: "private text" } }), "FORMAT_NO_CODE"],
    [async () => ({ ok: true, status: 200, body: { Code: "0", Statuses: [{ Code: "private text" }] } }), "FORMAT_UNKNOWN_STATUS"],
    [async () => { throw new StatusFailure("SIGNER_TIMEOUT"); }, "SIGNER_TIMEOUT"],
    [async () => { throw new Error("private text"); }, "INTERNAL_ERROR"],
  ];
  for (const [status, detail] of cases) {
    const { state, deps } = harness({ row: { status: "submitted" }, status });
    const result = await recoverFinalReceipt(deps, "p", "check");
    assert.deepEqual(result, {
      ok: true,
      statusCheck: { kind: "error", detail },
      statusSaved: true,
    });
    assert.deepEqual([state.row.status, state.sent.length], ["submitted", 0]);
  }
});

test("status query uses the content type of the official Robokassa SDKs", () => {
  assert.equal(STATUS_CONTENT_TYPE, "application/json; charset=utf-8");
});
