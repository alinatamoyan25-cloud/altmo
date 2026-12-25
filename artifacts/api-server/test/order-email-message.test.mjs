import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG_UNIT_PRICES_RUB } from "../src/lib/catalog-prices.ts";
import { buildOrderEmail } from "../src/lib/order-email-message.ts";

const [productId, price] = Object.entries(CATALOG_UNIT_PRICES_RUB)[0];
const job = {
  id: "11111111-1111-4111-8111-111111111111", notificationType: "paid_confirmation",
  orderId: "abcdef12-1111-4111-8111-111111111111", email: "buyer@test.invalid", fullName: "Тест <b>",
  deliveryMethod: "pickup", deliveryCostRub: 0, itemsSubtotalRub: price, totalAmountRub: price,
  trackingNumber: null, items: [{ productId, quantity: 1 }],
};

test("builds the approved letter with a stable message id and escaped data", () => {
  const message = buildOrderEmail(job, "info@altamo.store", "/logos");
  assert.equal(message.messageId, `<order-${job.id}@altamo.store>`);
  assert.match(message.subject, /ABCDEF12/);
  assert.ok(message.html.includes("Тест &lt;b&gt;"));
  assert.doesNotMatch(message.html, /<img[^>]+src=["']\s*["']/);
});

test("refuses a paid letter whose lines no longer match the paid sum", () => {
  assert.throws(() => buildOrderEmail({ ...job, itemsSubtotalRub: price + 1 }, "info@altamo.store", "/logos"), /PRICE_CHANGED/);
});

test("the owner notice names the order without customer data", async () => {
  const { buildOwnerOrderNotice } = await import("../src/lib/order-email-message.ts");
  const notice = buildOwnerOrderNotice({
    id: "n1", orderId: "abcdef12-0000-4000-8000-000000000000", deliveryMethod: "pickup", totalAmountRub: 4800,
    email: "buyer@example.test", fullName: "Synthetic Buyer", items: [{ productId: "76", quantity: 1 }],
  }, "info@altamo.store");
  assert.equal(notice.to, "info@altamo.store");
  assert.match(notice.subject, /ABCDEF12/);
  assert.match(notice.text, /Молочник/);
  assert.doesNotMatch(JSON.stringify(notice), /buyer@|Synthetic/);
});
