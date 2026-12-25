import { existsSync } from "node:fs";
import {
  ORDER_EMAIL_TEMPLATES,
  PICKUP_METHOD,
  orderEmailIntro,
  orderEmailSubject,
  renderOrderEmailHtml,
  type OrderEmailKind,
} from "../email/order-email-templates.ts";
import { CATALOG_PRODUCT_NAMES, CATALOG_UNIT_PRICES_RUB } from "./catalog-prices.ts";

export type OrderEmailJob = {
  id: string;
  notificationType: string;
  orderId: string;
  email: string;
  fullName: string;
  deliveryMethod: string;
  deliveryCostRub: number;
  itemsSubtotalRub: number;
  totalAmountRub: number;
  trackingNumber: string | null;
  items: Array<{ productId: string; quantity: number }>;
};

const KINDS: Record<string, OrderEmailKind> = {
  paid_confirmation: "paid",
  shipped: "shipped",
  pickup_ready: "pickup",
};

// Widths of email-assets/text at the desktop size (scripts/generate-email-assets.mjs).
const TEXT_IMAGE_WIDTHS: Record<string, number> = { "heading-paid": 308, "heading-pickup": 245, "heading-shipped": 324, "slogan": 148 };

export function buildOrderEmail(job: OrderEmailJob, mailbox: string, assetDirectory: string) {
  const kind = KINDS[job.notificationType];
  if (!kind) throw new Error("ORDER_EMAIL_UNKNOWN_TYPE");
  // Never send "on its way" for a pickup, or "ready for pickup" for a delivery.
  if (kind !== "paid" && (kind === "pickup") !== (job.deliveryMethod === "pickup")) {
    throw new Error("ORDER_EMAIL_DELIVERY_MISMATCH");
  }
  const images = new Map<string, { filename: string; path: string; cid: string }>();
  const embed = (file: string, cid: string) => {
    images.set(cid, { filename: file.split("/").pop()!, path: `${assetDirectory}/${file}`, cid });
    return `cid:${cid}`;
  };
  const logo = embed("logo-light.png", "logo@altamo.store");
  const darkLogo = embed("logo-dark.png", "logo-dark@altamo.store");
  const lines = kind !== "paid" ? [] : job.items.map((item) => {
    const name = CATALOG_PRODUCT_NAMES[item.productId];
    const unitPrice = CATALOG_UNIT_PRICES_RUB[item.productId];
    if (!name || !unitPrice) throw new Error("ORDER_EMAIL_UNKNOWN_PRODUCT");
    // A product added without a prepared cover still gets its letter, just without the photo.
    const photo = `products/${item.productId}.jpg`;
    const imageUrl = existsSync(`${assetDirectory}/${photo}`) ? embed(photo, `product-${item.productId}@altamo.store`) : "";
    return { productId: item.productId, name, imageUrl, quantity: item.quantity, unitPrice };
  });
  // Order rows do not keep unit prices, so refuse to show lines that no longer add up.
  if (kind === "paid" && lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) !== job.itemsSubtotalRub) {
    throw new Error("ORDER_EMAIL_PRICE_CHANGED");
  }
  const orderNumber = job.orderId.slice(0, 8).toUpperCase();
  const fulfilmentMethod = job.deliveryMethod === "pickup" ? PICKUP_METHOD : "Доставка в пределах МКАД";
  const html = renderOrderEmailHtml(kind, {
    orderNumber,
    customerName: job.fullName,
    fulfilmentMethod,
    totalPaid: job.totalAmountRub,
    deliveryCost: job.deliveryCostRub,
    deliveryPayment: "with_order",
    trackingNumber: job.trackingNumber ?? undefined,
    lines,
  }, logo, {
    darkLogoUrl: darkLogo,
    textImages: (name) => ({
      light: embed(`text/${name}-light.png`, `${name}-light@altamo.store`),
      dark: embed(`text/${name}-dark.png`, `${name}-dark@altamo.store`),
      width: TEXT_IMAGE_WIDTHS[name],
    }),
  });
  const template = ORDER_EMAIL_TEMPLATES[kind];

  return {
    from: `ALTAMO <${mailbox}>`,
    to: job.email,
    replyTo: mailbox,
    // Stable per queue row, so any repeat is recognisable in mail logs.
    messageId: `<order-${job.id}@altamo.store>`,
    subject: orderEmailSubject(kind, orderNumber),
    text: [
      `№ ${orderNumber}`,
      template.heading,
      orderEmailIntro(kind, fulfilmentMethod),
      ...lines.map((line) => `${line.name} × ${line.quantity}`),
      kind === "paid" ? `Итого оплачено: ${job.totalAmountRub} ₽` : "",
      kind === "shipped" && job.trackingNumber ? `Номер отправления СДЭК: ${job.trackingNumber}` : "",
    ].filter(Boolean).join("\n\n"),
    html,
    attachments: [...images.values()],
  };
}

/** Tells the owner that a paid order arrived. No customer data: contacts stay in the order list. */
export function buildOwnerOrderNotice(job: OrderEmailJob, mailbox: string) {
  const orderNumber = job.orderId.slice(0, 8).toUpperCase();
  return {
    from: `ALTAMO <${mailbox}>`,
    to: mailbox,
    messageId: `<owner-${job.id}@altamo.store>`,
    subject: `Новый оплаченный заказ № ${orderNumber}`,
    text: [
      `Оплачен заказ № ${orderNumber} на ${job.totalAmountRub} ₽.`,
      job.items.map((item) => `${CATALOG_PRODUCT_NAMES[item.productId] ?? item.productId} × ${item.quantity}`).join("\n"),
      job.deliveryMethod === "pickup" ? "Получение: самовывоз." : "Получение: курьер в пределах МКАД.",
      "Контакты и адрес: https://altamo.store/owner/inventory",
    ].join("\n\n"),
  };
}
