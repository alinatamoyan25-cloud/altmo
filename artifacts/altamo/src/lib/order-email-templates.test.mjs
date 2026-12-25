import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createPreviewOrderData, orderEmailSubject, renderOrderEmailHtml } from "../../../api-server/src/email/order-email-templates.ts";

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
  assert.match(html, /font-size:28px;font-weight:500;white-space:nowrap;"><span class="email-figures"[^>]*>6 783,45 ₽/);
  assert.ok(renderOrderEmailHtml("paid", { ...order, deliveryCost: 0 }, logo).includes("Бесплатно"));
  const source = readFileSync(new URL("../../../api-server/src/email/order-email-templates.ts", import.meta.url), "utf8");
  assert.ok(!source.includes("1500"));
  assert.ok(!source.includes("50000"));
});

test("separate delivery payment is explicit and never added to the captured payment", () => {
  const separate = { ...order, totalPaid: 5789.12, deliveryCost: null, deliveryPayment: "separately" };
  const html = renderOrderEmailHtml("paid", separate, logo);
  assert.ok(html.includes("Оплачивается отдельно"));
  assert.ok(html.includes("5 789,12 ₽"));
  assert.match(html, /Итого оплачено<\/td><td[^>]*><span[^>]*>5 789,12 ₽<\/span>/);
  assert.ok(!html.includes("Бесплатно"));
  assert.ok(!html.includes("—"));
  assert.throws(() => renderOrderEmailHtml("paid", { ...separate, totalPaid: null }, logo), /ORDER_EMAIL_PAYMENT_DATA_REQUIRED/);
  assert.throws(() => renderOrderEmailHtml("paid", { ...separate, deliveryPayment: "with_order" }, logo), /ORDER_EMAIL_PAYMENT_DATA_REQUIRED/);
  assert.ok(createPreviewOrderData([], separate).deliveryPayment === "separately");
});

test("numeric styles distinguish the order reference from money and CDEK tracking", () => {
  for (const kind of ["paid", "shipped", "pickup"]) {
    const html = renderOrderEmailHtml(kind, order, logo);
    assert.match(html, /class="email-number"[^>]*font-variant-numeric:oldstyle-nums;font-feature-settings:'onum' 1/);
    assert.ok(html.includes(".email-figures { font-family:'Times New Roman',Times,serif !important; }"));
    if (kind !== "pickup") {
      assert.match(html, /class="email-figures[^"]*"[^>]*font-variant-numeric:lining-nums tabular-nums;font-feature-settings:'lnum' 1,'tnum' 1/);
    }
  }
});

test("the fulfilment block keeps spacing but does not repeat the product divider", () => {
  const html = renderOrderEmailHtml("paid", order, logo);
  const fulfilment = html.match(/<div class="email-secondary email-divider" style="([^"]*)">Способ получения:/);
  assert.ok(fulfilment);
  assert.ok(fulfilment[1].includes("padding:12px 0"));
  assert.ok(fulfilment[1].includes("border-bottom:1px solid #e4ded3"));
  assert.ok(!fulfilment[1].includes("border-top"));
  assert.ok(renderOrderEmailHtml("shipped", order, logo).includes("Отследить их путешествие можно по номеру отправления ниже."));
});

test("separate delivery wording is shown only for an explicit order instruction", () => {
  for (const deliveryCost of [0, 783.45]) {
    for (const deliveryPayment of [undefined, "with_order"]) {
      const html = renderOrderEmailHtml("paid", { ...order, deliveryCost, deliveryPayment }, logo);
      assert.ok(!html.includes("Оплачивается отдельно"));
    }
  }
  const unknown = renderOrderEmailHtml("paid", { ...order, deliveryCost: null }, logo, { mode: "preview" });
  assert.ok(!unknown.includes("Оплачивается отдельно"));
});

test("all templates support transparent light/dark logos and an understated unboxed slogan", () => {
  for (const kind of ["paid", "shipped", "pickup"]) {
    const html = renderOrderEmailHtml(kind, order, "cid:logo@altamo.test", { darkLogoUrl: "cid:logo-dark@altamo.test" });
    assert.ok(html.includes('<meta name="color-scheme" content="light dark"'));
    assert.ok(html.includes("@media (prefers-color-scheme:dark)"));
    assert.ok(html.includes('[data-ogsc] .email-shell'));
    assert.match(html, /class="email-logo-light" src="cid:logo@altamo.test" width="128"/);
    assert.match(html, /class="email-logo-dark" style="display:none;max-height:0;overflow:hidden;mso-hide:all;"/);
    assert.ok(html.includes('src="cid:logo-dark@altamo.test" width="128"'));
    const slogan = html.match(/<td class="email-slogan" align="center" style="([^"]*)">/);
    assert.ok(slogan);
    assert.ok(slogan[1].includes("font-size:13.6px"));
    assert.ok(slogan[1].includes("padding:14px 24px 18px"));
    assert.ok(slogan[1].includes("font-weight:300;font-style:italic"));
    assert.ok(!slogan[1].includes("background"));
    assert.ok(slogan[1].includes("Cormorant Garamond"));
    assert.ok(html.includes('color:#d6c7af !important;'));
    assert.ok(html.includes('border-color:#4b473f !important;'));
    assert.ok(html.includes("редкости") || kind === "pickup");
  }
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
  assert.ok(html.includes("fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,500;1,300"));
  assert.ok(html.includes("family=Forum"));
  assert.ok(html.includes("subset=cyrillic,latin"));
  assert.ok(html.includes("Palatino Linotype"));
  // Phone layout is inline; wider screens opt in, so stripped styles still fit a phone.
  assert.ok(html.includes("max-width:640px"));
  assert.ok(html.includes("padding:16px 12px;"));
  assert.ok(html.includes("min-width:641px"));
  assert.ok(html.includes("padding-left:48px !important"));
  assert.match(html, /class="email-title"[^>]*font-weight:300/);
  assert.match(html, /src="\/photo.jpg" width="76"[^>]*height:auto/);
  assert.ok(html.includes("Красота, пережившая время"));
});

test("each subject includes the order number and rejects header-injection characters", () => {
  for (const kind of ["paid", "shipped", "pickup"]) {
    assert.ok(orderEmailSubject(kind, "ALT-240318").endsWith(" · № ALT-240318"));
    assert.ok(renderOrderEmailHtml(kind, order, logo).includes(` · № ALT-240318 · ALTAMO</title>`));
    for (const invalid of ["", "   ", "ALT-123\r\nBcc: another@example.test", "ALT-\u0000"]) {
      assert.throws(() => orderEmailSubject(kind, invalid), /ORDER_EMAIL_INVALID_ORDER_NUMBER/);
    }
  }
});

test("the approved wording changes only the requested goods subtotal label", () => {
  const paid = renderOrderEmailHtml("paid", order, logo);
  assert.ok(paid.includes("Стоимость товаров"));
  assert.ok(!paid.includes("Стоимость изделий"));
  const shipped = renderOrderEmailHtml("shipped", order, logo);
  assert.ok(shipped.includes("Выбранные вами редкости отправились к вам. Отследить их путешествие можно по номеру отправления ниже."));
  assert.match(shipped, /<a[^>]+href="https:\/\/www.cdek.ru\/ru\/tracking\?order_id=145078126394"[^>]*>1450 7812 6394<\/a>/);
});

test("order data stays escaped", () => {
  const html = renderOrderEmailHtml("paid", { ...order, customerName: "<script>alert(1)</script>" }, logo);
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});

test("inline mail images accept safe Content-IDs, not arbitrary URI schemes", () => {
  const data = { ...order, lines: [{ ...order.lines[0], imageUrl: "cid:product-1@altamo.test" }] };
  const html = renderOrderEmailHtml("paid", data, "cid:logo@altamo.test");
  assert.ok(html.includes('src="cid:logo@altamo.test"'));
  assert.ok(html.includes('src="cid:product-1@altamo.test"'));
  const unsafe = renderOrderEmailHtml("paid", { ...data, lines: [{ ...data.lines[0], imageUrl: "javascript:alert(1)" }] }, 'cid:logo"onerror="alert(1)');
  assert.ok(!unsafe.includes('src="javascript:'));
  assert.ok(!unsafe.includes('onerror='));
});
