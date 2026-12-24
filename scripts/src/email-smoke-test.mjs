/**
 * Manual test only. No API, database access, order hooks, or automatic sending.
 * node scripts/src/email-smoke-test.mjs [--prepare | --verify | --send]
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ORDER_EMAIL_TEMPLATES, orderEmailSubject, renderOrderEmailHtml } from "../../artifacts/api-server/src/email/order-email-templates.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const output = path.join(root, ".local/email-smoke-tests");
const action = process.argv[2] ?? "--prepare";
if (!["--prepare", "--verify", "--send"].includes(action) || process.argv.length > 3) {
  throw new Error("Use --prepare, --verify or --send. Sending is never the default.");
}
mkdirSync(output, { recursive: true });
const payloadPath = path.join(output, "payload.json");
const transport = path.join(root, "scripts/src/email-smoke-test.py");

if (action !== "--verify") {
  const assets = [
    { filename: "logo.png", source: "../artifacts/altamo/public/email-assets/logo-light.png", cid: "logo@altamo.test", width: "512x", subtype: "png" },
    { filename: "logo-dark.png", source: "../artifacts/altamo/public/email-assets/logo-dark.png", cid: "logo-dark@altamo.test", width: "512x", subtype: "png" },
    { filename: "product-1.jpg", source: "IMG_9057_1795204633081_3x4.jpeg", cid: "product-1@altamo.test", width: "456x", subtype: "jpeg" },
    { filename: "product-2.jpg", source: "IMG_9102_1795205280000_3x4.jpeg", cid: "product-2@altamo.test", width: "456x", subtype: "jpeg" },
  ].map(asset => {
    const destination = path.join(output, asset.filename);
    // Derivatives for MIME only; catalog images remain untouched.
    execFileSync("magick", [
      path.join(root, "attached_assets", asset.source), "-auto-orient",
      "-colorspace", "sRGB", "-resize", asset.width, "-strip", "-quality", "88", destination,
    ], { stdio: "pipe" });
    return { path: destination, cid: asset.cid, subtype: asset.subtype, filename: asset.filename };
  });
  const fixture = {
    orderNumber: "ALT-240318", customerName: "Анна",
    fulfilmentMethod: "Доставка СДЭК", totalPaid: 46000,
    deliveryCost: null, deliveryPayment: "separately",
    trackingNumber: "1450 7812 6394",
    lines: [
      { productId: "smtp-test-1", name: "Чайная пара · Burgenland", imageUrl: "cid:product-1@altamo.test", quantity: 1, unitPrice: 6000 },
      { productId: "smtp-test-2", name: "Чайник · Burgenland", imageUrl: "cid:product-2@altamo.test", quantity: 2, unitPrice: 20000 },
    ],
  };
  const messages = ["paid", "shipped", "pickup"].map(kind => {
    const template = ORDER_EMAIL_TEMPLATES[kind];
    const data = kind === "pickup" ? { ...fixture, fulfilmentMethod: "Самовывоз" } : fixture;
    const html = renderOrderEmailHtml(kind, data, "cid:logo@altamo.test", { darkLogoUrl: "cid:logo-dark@altamo.test" });
    writeFileSync(path.join(output, `${kind}.html`), html);
    return {
      kind, subject: `[ТЕСТ ALTAMO — без реального заказа] ${orderEmailSubject(kind, data.orderNumber)}`,
      html, text: [
        "Тест оформления ALTAMO. Реального заказа и платежа нет.",
        `№ ${data.orderNumber}`, template.heading, template.intro,
        kind === "paid" ? "Тестовая оплаченная сумма: 46 000 ₽. Доставка оплачивается отдельно." : "",
        kind === "shipped" ? "https://www.cdek.ru/ru/tracking?order_id=145078126394" : "",
        "Если у вас возникнут вопросы, просто ответьте на это письмо. Мы всегда рады помочь.",
        "Красота, пережившая время",
      ].filter(Boolean).join("\n\n"),
      assets: kind === "paid" ? assets : assets.slice(0, 2),
    };
  });
  writeFileSync(payloadPath, JSON.stringify(messages));
}
execFileSync("python", [transport, action, output], { stdio: "inherit" });
