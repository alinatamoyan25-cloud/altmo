import {
  ORDER_EMAIL_TEMPLATES,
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

export function buildOrderEmail(job: OrderEmailJob, mailbox: string, logoDirectory: string) {
  const kind = KINDS[job.notificationType];
  if (!kind) throw new Error("ORDER_EMAIL_UNKNOWN_TYPE");
  const lines = kind !== "paid" ? [] : job.items.map((item) => {
    const name = CATALOG_PRODUCT_NAMES[item.productId];
    const unitPrice = CATALOG_UNIT_PRICES_RUB[item.productId];
    if (!name || !unitPrice) throw new Error("ORDER_EMAIL_UNKNOWN_PRODUCT");
    return { productId: item.productId, name, imageUrl: "", quantity: item.quantity, unitPrice };
  });
  // Order rows do not keep unit prices, so refuse to show lines that no longer add up.
  if (kind === "paid" && lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) !== job.itemsSubtotalRub) {
    throw new Error("ORDER_EMAIL_PRICE_CHANGED");
  }
  const orderNumber = job.orderId.slice(0, 8).toUpperCase();
  const html = renderOrderEmailHtml(kind, {
    orderNumber,
    customerName: job.fullName,
    fulfilmentMethod: job.deliveryMethod === "pickup" ? "Самовывоз" : "Доставка в пределах МКАД",
    totalPaid: job.totalAmountRub,
    deliveryCost: job.deliveryCostRub,
    deliveryPayment: "with_order",
    trackingNumber: job.trackingNumber ?? undefined,
    lines,
  }, "cid:logo@altamo.store", { darkLogoUrl: "cid:logo-dark@altamo.store" });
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
      template.intro,
      ...lines.map((line) => `${line.name} × ${line.quantity}`),
      kind === "paid" ? `Итого оплачено: ${job.totalAmountRub} ₽` : "",
      kind === "shipped" && job.trackingNumber ? `Номер отправления СДЭК: ${job.trackingNumber}` : "",
    ].filter(Boolean).join("\n\n"),
    html,
    attachments: [
      { filename: "logo.png", path: `${logoDirectory}/logo-light.png`, cid: "logo@altamo.store" },
      { filename: "logo-dark.png", path: `${logoDirectory}/logo-dark.png`, cid: "logo-dark@altamo.store" },
    ],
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
