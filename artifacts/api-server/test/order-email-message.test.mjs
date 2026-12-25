import assert from "node:assert/strict";
import { existsSync } from "node:fs";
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

const assets = new URL("../email-assets", import.meta.url).pathname;

test("the paid letter carries product photos and brand lettering inline", () => {
  const message = buildOrderEmail(job, "info@altamo.store", assets);
  const referenced = new Set([...message.html.matchAll(/src="cid:([^"]+)"/g)].map((match) => match[1]));
  assert.deepEqual(referenced, new Set(message.attachments.map((file) => file.cid)));
  assert.ok(referenced.has(`product-${productId}@altamo.store`));
  assert.ok(referenced.has("heading-paid-light@altamo.store") && referenced.has("slogan-light@altamo.store"));
  for (const file of message.attachments) assert.ok(existsSync(file.path), file.path);
});

test("every sellable product has a letter photo", () => {
  const missing = Object.keys(CATALOG_UNIT_PRICES_RUB).filter((id) => !existsSync(`${assets}/products/${id}.jpg`));
  // 295 has no storefront photo yet; new products need scripts/generate-email-assets.mjs.
  assert.deepEqual(missing, ["295"]);
});

test("pickup letters never promise a shipment", () => {
  const pickup = buildOrderEmail(job, "info@altamo.store", assets);
  const courier = buildOrderEmail({ ...job, deliveryMethod: "moscow_mkad" }, "info@altamo.store", assets);
  const ready = buildOrderEmail({ ...job, notificationType: "pickup_ready" }, "info@altamo.store", assets);
  for (const message of [pickup, ready]) assert.doesNotMatch(message.text + message.html, /отправятся|отправились|в пути/);
  assert.match(pickup.text, /готовы к самовывозу/);
  assert.match(courier.text, /отправятся к вам/);
  assert.throws(() => buildOrderEmail({ ...job, notificationType: "shipped", trackingNumber: "1" }, "info@altamo.store", assets), /MISMATCH/);
  assert.throws(() => buildOrderEmail({ ...job, deliveryMethod: "moscow_mkad", notificationType: "pickup_ready" }, "info@altamo.store", assets), /MISMATCH/);
});

test("checkout photo contacts are validated and reach only the owner", async () => {
  const { buildOwnerOrderNotice } = await import("../src/lib/order-email-message.ts");
  const { parsePhotoContact } = await import("../src/lib/photo-contact.ts");
  const request = parsePhotoContact({ contactMethod: "phone", contactValue: " +7 900 000-00-00 ", messenger: "telegram", message: "клеймо" });
  assert.equal(request.contactValue, "+7 900 000-00-00");
  assert.equal(parsePhotoContact({ contactMethod: "phone", contactValue: "+7 900 000-00-00" }), null);
  assert.equal(parsePhotoContact({ contactMethod: "email", contactValue: "no-at" }), null);
  assert.equal(parsePhotoContact({ contactMethod: "email", contactValue: "a@test.invalid", messenger: "max" }).messenger, null);
  assert.equal(parsePhotoContact({ contactMethod: "phone", contactValue: "+7 900 000-00-00", messenger: "unknown" }), null);
  assert.equal(parsePhotoContact({ contactMethod: "email", contactValue: "a@test.invalid", message: "x".repeat(1001) }), null);
  assert.equal(parsePhotoContact({ contactMethod: "phone", contactValue: "+7 900 000-00-00", messenger: "telegram", message: "x\r\nПоддельная строка" }).message, "x\r\nПоддельная строка");
  const withRequest = { ...job, additionalPhotosRequested: true, photoRequest: request };
  const notice = buildOwnerOrderNotice(withRequest, "info@altamo.store").text;
  assert.match(notice, /перед самовывозом\.\nКуда прислать: Telegram, \+7 900 000-00-00\nПожелание: клеймо/);
  assert.doesNotMatch(buildOwnerOrderNotice({ ...withRequest, photoRequest: { ...request, message: "x\r\nПоддельная строка" } }, "info@altamo.store").text, /Пожелание: x\nПоддельная строка/);
  assert.doesNotMatch(buildOwnerOrderNotice({ ...withRequest, additionalPhotosRequested: false }, "info@altamo.store").text, /900|клеймо/);
  const buyer = buildOrderEmail(withRequest, "info@altamo.store", assets);
  assert.doesNotMatch(buyer.html + buyer.text, /клеймо|900 000/);
});
