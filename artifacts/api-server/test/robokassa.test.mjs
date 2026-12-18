import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import test from "node:test";
import {
  buildRobokassaReceipt,
  createRobokassaFiscalJwt,
  createRobokassaPaymentForm,
  createRobokassaRefundJwt,
  parseRobokassaOperationState,
  rubleAmountFromRobokassa,
  verifyRobokassaResultSignature,
} from "../src/lib/robokassa.ts";

test("payment form signs the URL-encoded receipt and marks only sandbox payments as test", () => {
  const receiptJson = JSON.stringify({
    sno: "osn",
    items: [{
      name: "Чайная пара",
      quantity: 1,
      sum: 100,
      payment_method: "full_payment",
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
    /tax settings are required/,
  );
  assert.equal(
    buildRobokassaReceipt(
      [{ name: "Товар", quantity: 2, sumRub: 500, paymentObject: "commodity", tax: "none" }],
      { taxSystem: "osn", tax: "none" },
    ),
    '{"sno":"osn","items":[{"name":"Товар","quantity":2,"sum":500,"payment_method":"full_payment","payment_object":"commodity","tax":"none"}]}',
  );
});

test("result notification signatures are checked with Password #2 and Shp parameters", () => {
  const payload = { OutSum: "100.00", InvId: "15", Shp_order: "order-15" };
  payload.SignatureValue = createHash("sha256")
    .update("100.00:15:password_2:Shp_order=order-15", "utf8")
    .digest("hex");
  assert.equal(verifyRobokassaResultSignature(payload, "password_2", "SHA256"), true);
  assert.equal(verifyRobokassaResultSignature({ ...payload, OutSum: "101.00" }, "password_2", "SHA256"), false);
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
  assert.equal(rubleAmountFromRobokassa("100.50"), null);
  assert.throws(() => parseRobokassaOperationState("<bad/>"), /unreadable operation status/);
});
