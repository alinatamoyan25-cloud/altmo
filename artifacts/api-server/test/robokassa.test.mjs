import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import test from "node:test";
import {
  buildRobokassaReceipt,
  buildRobokassaFinalReceiptPayload,
  createRobokassaFiscalJwt,
  createRobokassaPaymentForm,
  createRobokassaRefundJwt,
  createRobokassaSecondReceiptRequest,
  isRobokassaResultAlreadyApplied,
  parseRobokassaOperationState,
  robokassaOperationStatusFromCode,
  robokassaRefundAmountMatches,
  robokassaRefundStatusFromProviderLabel,
  robokassaFiscalSettingsFromEnv,
  rubleAmountFromRobokassa,
  validateRobokassaFiscalSettings,
  verifyRobokassaResultSignature,
  verifyRobokassaReturnSignature,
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
  // Robokassa rejects the payment (error 29) unless the posted value equals the signed one.
  assert.equal(form.fields.Receipt, encodeURIComponent(receiptJson));
});

test("payment form pre-selects BankCard on Index.aspx and routes live SBP via DirectPayment", () => {
  const receiptJson = JSON.stringify({
    sno: "usn_income",
    items: [{
      name: "Тарелка",
      quantity: 1,
      sum: 5500,
      payment_method: "full_prepayment",
      payment_object: "commodity",
      tax: "none",
    }],
  });

  const cardForm = createRobokassaPaymentForm({
    config: {
      merchantLogin: "altamo",
      password1: "live_pass_1",
      hashAlgorithm: "SHA256",
      testMode: false,
    },
    invoiceId: 1001,
    amountRub: 5500,
    description: "Оплата заказа ALTAMO",
    receiptJson,
    email: "buyer@example.com",
    paymentMethod: "card",
  });
  assert.equal(cardForm.action, "https://auth.robokassa.ru/Merchant/Index.aspx");
  assert.equal(cardForm.fields.IncCurrLabel, "BankCard");
  assert.equal(cardForm.fields.PaymentMethods, "BankCard");
  assert.equal(cardForm.fields.Culture, "ru");
  assert.equal(cardForm.fields.InvId, "1001");

  const sbpLiveForm = createRobokassaPaymentForm({
    config: {
      merchantLogin: "altamo",
      password1: "live_pass_1",
      hashAlgorithm: "SHA256",
      testMode: false,
    },
    invoiceId: 1002,
    amountRub: 5500,
    description: "Оплата заказа ALTAMO",
    receiptJson,
    email: "buyer@example.com",
    paymentMethod: "sbp",
  });
  assert.equal(sbpLiveForm.action, "https://auth.robokassa.ru/Merchant/Payment/DirectPayment");
  assert.equal(sbpLiveForm.fields.IncCurrLabel, "SBP");
  assert.equal(sbpLiveForm.fields.Culture, "ru");
  assert.equal(sbpLiveForm.fields.InvoiceID, "1002");
  assert.equal(sbpLiveForm.fields.InvId, undefined);

  const sbpTestForm = createRobokassaPaymentForm({
    config: {
      merchantLogin: "altamo",
      password1: "test_pass_1",
      hashAlgorithm: "SHA256",
      testMode: true,
    },
    invoiceId: 1003,
    amountRub: 5500,
    description: "Тестовый заказ ALTAMO",
    receiptJson,
    email: "test@example.com",
    paymentMethod: "sbp",
  });
  assert.equal(sbpTestForm.action, "https://auth.robokassa.ru/Merchant/Index.aspx");
  assert.equal(sbpTestForm.fields.IncCurrLabel, "SBP");
  assert.equal(sbpTestForm.fields.PaymentMethods, "SBP");
  assert.equal(sbpTestForm.fields.IsTest, "1");
});

test("payment form signs both documented secondary redirect URLs in the prescribed order", () => {
  const receiptJson = '{"items":[]}';
  const returnUrls = {
    successUrl: "https://api.altamo.store/api/storefront/payments/robokassa/return/success",
    failUrl: "https://api.altamo.store/api/storefront/payments/robokassa/return/fail",
  };
  const form = createRobokassaPaymentForm({
    config: {
      merchantLogin: "Test1999",
      password1: "password_1",
      hashAlgorithm: "SHA256",
      testMode: true,
    },
    invoiceId: 678679,
    amountRub: 12500,
    description: "ALTAMO test order",
    receiptJson,
    returnUrls,
  });
  const expectedSignature = createHash("sha256")
    .update([
      "Test1999",
      "12500.00",
      "678679",
      encodeURIComponent(receiptJson),
      returnUrls.successUrl,
      "GET",
      returnUrls.failUrl,
      "GET",
      "password_1",
    ].join(":"), "utf8")
    .digest("hex")
    .toUpperCase();
  assert.equal(form.fields.SignatureValue, expectedSignature);
  assert.equal(form.fields.SuccessUrl2, returnUrls.successUrl);
  assert.equal(form.fields.SuccessUrl2Method, "GET");
  assert.equal(form.fields.FailUrl2, returnUrls.failUrl);
  assert.equal(form.fields.FailUrl2Method, "GET");
  assert.equal(form.fields.IsTest, "1");
  assert.throws(() => createRobokassaPaymentForm({
    config: { merchantLogin: "Test1999", password1: "p", hashAlgorithm: "MD5", testMode: true },
    invoiceId: 1,
    amountRub: 1,
    description: "test",
    receiptJson,
    returnUrls: { successUrl: "http://altamo.store/payment/success", failUrl: "https://altamo.store/payment/fail" },
  }), /HTTPS on an ALTAMO domain/);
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
      { taxSystem: "usn_income", tax: "none" },
    ),
    '{"sno":"usn_income","items":[{"name":"Товар","quantity":2,"sum":500,"payment_method":"full_prepayment","payment_object":"commodity","tax":"none"}]}',
  );
  assert.deepEqual(robokassaFiscalSettingsFromEnv({}), {
    taxSystem: "usn_income",
    tax: "none",
  });
  assert.deepEqual(robokassaFiscalSettingsFromEnv({
    ROBOKASSA_RECEIPT_SNO: "usn_income",
    ROBOKASSA_RECEIPT_TAX: "vat22",
  }), {
    taxSystem: "usn_income",
    tax: "vat22",
  });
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

test("customer return signatures are verified with Password #1 without trusting redirects", () => {
  const payload = { OutSum: "250.00", InvId: "92", Shp_order: "order-92" };
  payload.SignatureValue = createHash("sha512")
    .update("250.00:92:password_1:Shp_order=order-92", "utf8")
    .digest("hex");
  assert.equal(verifyRobokassaReturnSignature(payload, "password_1", "SHA512"), true);
  assert.equal(verifyRobokassaReturnSignature({ ...payload, OutSum: "251.00" }, "password_1", "SHA512"), false);
  assert.equal(verifyRobokassaReturnSignature({
    OutSum: "250.00",
    InvID: "92",
    SignatureValue: createHash("sha512").update("250.00:92:password_1", "utf8").digest("hex"),
  }, "password_1", "SHA512"), true);
});

test("second receipt request signs a compact base64 payload using Password #1", () => {
  const payload = { merchantId: "altamo", id: "9201", originId: "920", operation: "sell" };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64").replace(/=+$/, "");
  const signature = createHash("sha256")
    .update(`${body}password_1`, "utf8")
    .digest("base64")
    .replace(/=+$/, "");
  assert.equal(createRobokassaSecondReceiptRequest(payload, "password_1", "SHA256"), `${body}.${signature}`);
});

test("final receipt describes full settlement while offsetting the advance", () => {
  const payload = buildRobokassaFinalReceiptPayload({
    merchantId: "altamo-fiscal",
    id: "9202",
    originId: "920",
    shopUrl: "https://altamo.store/payment/success",
    sno: "usn_income",
    items: [
      { name: "Чайник", quantity: 1, sumRub: 5000, paymentObject: "commodity", tax: "vat0" },
      { name: "Доставка", quantity: 1, sumRub: 490, paymentObject: "service", tax: "vat0" },
    ],
    email: "buyer@example.com",
    phone: "+79990000000",
  });
  assert.equal(payload.operation, "sell");
  assert.equal(payload.total, 5490);
  assert.equal(payload.items[0].payment_method, "full_payment");
  assert.equal(payload.items[1].payment_object, "service");
  assert.deepEqual(payload.payments, [{ type: 2, sum: 5490 }]);
  assert.throws(() => buildRobokassaFinalReceiptPayload({
    merchantId: "",
    id: "1",
    originId: "1",
    shopUrl: "http://altamo.store",
    sno: "usn_income",
    items: [],
  }));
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
