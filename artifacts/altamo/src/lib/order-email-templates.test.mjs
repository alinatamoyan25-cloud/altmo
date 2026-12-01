import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createPreviewOrderData, renderOrderEmailHtml } from "./order-email-templates.ts";

const order = {
  orderNumber: "ALT-240318",
  customerName: "Анна",
  fulfilmentMethod: "СДЭК",
  totalPaid: 6783.45,
  deliveryCost: 783.45,
  trackingNumber: "1450 7812 6394",
  lines: [{ productId: "example", name: "Чайная пара", imageUrl: "/photo.jpg", quantity: 1, unitPrice: 6000 }],
};
const logo = "/logo.webp";
const closing = "Если у вас возникнут вопросы, просто ответьте на это письмо. Мы всегда рады помочь.";

test("all templates use a single status/number row, exact statuses and the common closing", () => {
  for (const [kind, status] of [["paid", "ОПЛАТА ПОЛУЧЕНА"], ["shipped", "ЗАКАЗ ОТПРАВЛЕН"], ["pickup", "ГОТОВ К ВЫДАЧЕ"]]) {
    const html = renderOrderEmailHtml(kind, order, logo);
    assert.match(html, new RegExp(`<tr>\\s*<td[^>]*class="email-status"[\\s\\S]*?>${status}</td>\\s*<td[^>]*class="email-number"[^>]*>№&nbsp;ALT-240318</td>\\s*</tr>`));
    assert.match(html, /class="email-number"[^>]*color:#27241f[^>]*font-weight:600[^>]*white-space:nowrap/);
    assert.ok(html.includes(closing));
    assert.ok(!html.includes("Не указана в заказе"));
    assert.ok(!html.includes("Это демонстрационный макет письма"));
    assert.ok(!html.includes("Заказ №"));
  }
});

test("paid emails require real order amounts and never recalculate shipping", () => {
  for (const missing of [null, undefined, NaN, Infinity, -1]) {
    assert.throws(() => renderOrderEmailHtml("paid", { ...order, totalPaid: missing }, logo), /ORDER_EMAIL_PAYMENT_DATA_REQUIRED/);
    assert.throws(() => renderOrderEmailHtml("paid", { ...order, deliveryCost: missing }, logo), /ORDER_EMAIL_PAYMENT_DATA_REQUIRED/);
  }
  const html = renderOrderEmailHtml("paid", order, logo);
  assert.ok(html.includes("6 783,45 ₽"));
  assert.ok(html.includes("783,45 ₽"));
  assert.ok(html.indexOf("Состав заказа") < html.indexOf("Способ получения"));
  assert.match(html, /font-weight:600;">Итого оплачено/);
  assert.match(html, /font-size:28px;font-weight:500;white-space:nowrap;">6 783,45 ₽/);
  assert.ok(renderOrderEmailHtml("paid", { ...order, deliveryCost: 0 }, logo).includes("Бесплатно"));
  const source = readFileSync(new URL("./order-email-templates.ts", import.meta.url), "utf8");
  assert.ok(!source.includes("1500"));
  assert.ok(!source.includes("50000"));
});

test("preview mode alone permits missing amounts without inventing payments", () => {
  const preview = createPreviewOrderData([]);
  assert.equal(preview.totalPaid, null);
  assert.equal(preview.deliveryCost, null);
  assert.throws(() => renderOrderEmailHtml("paid", preview, logo));
  const html = renderOrderEmailHtml("paid", preview, logo, { mode: "preview" });
  assert.ok(html.includes("Это демонстрационный макет письма"));
  assert.ok(html.includes("—"));
  assert.ok(!html.includes("Не указана в заказе"));
  assert.ok(!html.includes("Бесплатно"));
});

test("tracking is a real branded link and pickup mentions contacting the customer only once", () => {
  const shipped = renderOrderEmailHtml("shipped", order, logo);
  assert.match(shipped, /href="https:\/\/www.cdek.ru\/ru\/tracking\?order_id=145078126394" target="_blank"/);
  assert.match(shipped, /color:#504532 !important/);
  const pickup = renderOrderEmailHtml("pickup", order, logo);
  assert.ok(pickup.includes("Ваш заказ готов"));
  assert.equal((pickup.match(/свяжется/g) ?? []).length, 1);
});

test("email HTML includes responsive sizing, branded font weights, fallbacks and uncropped images", () => {
  const html = renderOrderEmailHtml("paid", order, logo);
  assert.ok(html.includes("fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@300;500"));
  assert.ok(html.includes("family=Forum"));
  assert.ok(html.includes("subset=cyrillic,latin"));
  assert.ok(html.includes("Palatino Linotype"));
  assert.ok(html.includes("max-width:640px"));
  assert.ok(html.includes("padding:16px 12px !important"));
  assert.ok(html.includes("padding-left:22px !important"));
  assert.match(html, /class="email-title"[^>]*font-weight:300/);
  assert.match(html, /src="\/photo.jpg" width="76"[^>]*height:auto/);
  assert.ok(html.includes("Красота, пережившая время"));
});

test("order data stays escaped", () => {
  const html = renderOrderEmailHtml("paid", { ...order, customerName: "<script>alert(1)</script>" }, logo);
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});
