import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import test from "node:test";
import {
  buildRobokassaReceipt,
  createRobokassaFiscalJwt,
  createRobokassaPaymentForm,
  createRobokassaRefundJwt,
  isRobokassaResultAlreadyApplied,
  parseRobokassaOperationState,
  robokassaOperationStatusFromCode,
  robokassaRefundAmountMatches,
  robokassaRefundStatusFromProviderLabel,
  rubleAmountFromRobokassa,
  validateRobokassaFiscalSettings,
  verifyRobokassaResultSignature,
} from "../src/lib/robokassa.ts";

test("payment form signs the URL-encoded receipt and marks only sandbox payments as test", () => {
  const receiptJson = JSON.stringify({
    sno: "osn",
    items: [{
      name: "Чайная пара",
      quantity: 1,
      sum: 100,
      payment_method: "full_prepayment",
      payment_object: "commodity",
      tax: "none",
    }],
  });
  const form = createRobokassaPaymentForm({
    config: {
      merchantLogin: "Test1999",
      password1: "password_1",
      hashAlgorithm: "MD5",
      testMode: true,
    },
    invoiceId: 678678,
    amountRub: 100,
    description: "ALTAMO test order",
    receiptJson,
    email: "test@example.com",
  });
  const expectedSignature = createHash("md5")
    .update(`Test1999:100.00:678678:${encodeURIComponent(receiptJson)}:password_1`, "utf8")
    .digest("hex")
    .toUpperCase();

  assert.equal(form.action, "https://auth.robokassa.ru/Merchant/Index.aspx");
  assert.equal(form.fields.SignatureValue, expectedSignature);
  assert.equal(form.fields.IsTest, "1");
  assert.equal(form.fields.Receipt, receiptJson);
});

test("receipt builder rejects missing fiscal settings and preserves confirmed line totals", () => {
  assert.throws(
    () => buildRobokassaReceipt([{ name: "Товар", quantity: 1, sumRub: 100, paymentObject: "commodity", tax: "" }], { taxSystem: "", tax: "" }),
    /receipt settings are missing or unsupported/,
  );
  assert.throws(
    () => buildRobokassaReceipt([{ name: "Товар", quantity: 1, sumRub: 100, paymentObject: "commodity", tax: "" }], { taxSystem: "unknown", tax: "none" }),
    /receipt settings are missing or unsupported/,
  );
  assert.equal(
    buildRobokassaReceipt(
      [{ name: "Товар", quantity: 2, sumRub: 500, paymentObject: "commodity", tax: "none" }],
      { taxSystem: "osn", tax: "none" },
    ),
    '{"sno":"osn","items":[{"name":"Товар","quantity":2,"sum":500,"payment_method":"full_prepayment","payment_object":"commodity","tax":"none"}]}',
  );
  assert.deepEqual(validateRobokassaFiscalSettings({ taxSystem: "usn_income", tax: "vat22" }), {
    taxSystem: "usn_income",
    tax: "vat22",
  });
});

test("result notification signatures are checked with Password #2 and Shp parameters", () => {
  const payload = { OutSum: "100.00", InvId: "15", Shp_order: "order-15" };
  payload.SignatureValue = createHash("sha256")
    .update("100.00:15:password_2:Shp_order=order-15", "utf8")
    .digest("hex");
  assert.equal(verifyRobokassaResultSignature(payload, "password_2", "SHA256"), true);
  assert.equal(verifyRobokassaResultSignature({ ...payload, OutSum: "101.00" }, "password_2", "SHA256"), false);
  assert.equal(verifyRobokassaResultSignature({ ...payload, SignatureValue: "0".repeat(64) }, "password_2", "SHA256"), false);
  const productionPrecision = { OutSum: "100.000000", InvId: "15" };
  productionPrecision.SignatureValue = createHash("sha256")
    .update("100.000000:15:password_2", "utf8")
    .digest("hex");
  assert.equal(verifyRobokassaResultSignature(productionPrecision, "password_2", "SHA256"), true);
  assert.equal(isRobokassaResultAlreadyApplied("succeeded"), true);
  assert.equal(isRobokassaResultAlreadyApplied("pending"), false);
});

test("refund and fiscal JWTs use their distinct documented secrets", () => {
  const refund = createRobokassaRefundJwt({ OpKey: "123" }, "password_3");
  const fiscal = createRobokassaFiscalJwt({ Receipts: [] }, "Test1999", "password_1");
  const [refundHeader, refundPayload, refundSignature] = refund.split(".");
  const [fiscalHeader, fiscalPayload, fiscalSignature] = fiscal.split(".");

  assert.deepEqual(JSON.parse(Buffer.from(refundHeader, "base64url").toString()), { typ: "JWT", alg: "HS256" });
  assert.deepEqual(JSON.parse(Buffer.from(refundPayload, "base64url").toString()), { OpKey: "123" });
  assert.equal(
    refundSignature,
    createHmac("sha256", "password_3").update(`${refundHeader}.${refundPayload}`).digest("base64url"),
  );
  assert.equal(
    fiscalSignature,
    createHmac("sha256", "Test1999:password_1").update(`${fiscalHeader}.${fiscalPayload}`).digest("base64url"),
  );
});

test("operation status XML and whole-ruble amounts are parsed without trusting malformed input", () => {
  assert.deepEqual(
    parseRobokassaOperationState(
      `<OperationStateResponse xmlns="http://merchant.roboxchange.com/WebService/"><Result><Code>0</Code></Result><State><Code>100</Code></State><Info><OpKey>12345</OpKey></Info></OperationStateResponse>`,
    ),
    { resultCode: 0, stateCode: 100, operationId: "12345" },
  );
  assert.equal(rubleAmountFromRobokassa("100.00"), 100);
  assert.equal(rubleAmountFromRobokassa("100.000000"), 100);
  assert.equal(rubleAmountFromRobokassa("100.001000"), null);
  assert.equal(rubleAmountFromRobokassa("100.50"), null);
  assert.throws(() => parseRobokassaOperationState("<bad/>"), /unreadable operation status/);
});

test("Robokassa operation and refund states cover pending, failure, payment and refund", () => {
  assert.equal(robokassaOperationStatusFromCode(5), "awaiting_payment");
  assert.equal(robokassaOperationStatusFromCode(10), "cancelled");
  assert.equal(robokassaOperationStatusFromCode(20), "held");
  assert.equal(robokassaOperationStatusFromCode(50), "settling");
  assert.equal(robokassaOperationStatusFromCode(60), "returned_to_buyer");
  assert.equal(robokassaOperationStatusFromCode(80), "security_review");
  assert.equal(robokassaOperationStatusFromCode(100), "succeeded");
  assert.equal(robokassaOperationStatusFromCode(999), "unknown");
  assert.equal(robokassaRefundStatusFromProviderLabel("processing"), "pending");
  assert.equal(robokassaRefundStatusFromProviderLabel("finished"), "succeeded");
  assert.equal(robokassaRefundStatusFromProviderLabel("canceled"), "failed");
  assert.equal(robokassaRefundAmountMatches(100, 100), true);
  assert.equal(robokassaRefundAmountMatches(99, 100), false);
  assert.equal(robokassaRefundAmountMatches("100", 100), false);
  assert.throws(() => robokassaRefundStatusFromProviderLabel("unrecognized"));
});
