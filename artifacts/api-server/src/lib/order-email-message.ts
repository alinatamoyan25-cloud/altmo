import { existsSync } from "node:fs";
import {
  ORDER_EMAIL_TEMPLATES,
  PICKUP_METHOD,
  orderEmailIntro,
  orderEmailSubject,
  renderOrderEmailHtml,
  type OrderEmailKind,
  paidOrderEmailTheme,
  type OrderEmailAppearance,
} from "../email/order-email-templates.ts";
import { PHOTO_CONTACT_METHODS, PHOTO_MESSENGERS } from "./photo-contact.ts";
import { CATALOG_PRODUCT_NAMES, CATALOG_UNIT_PRICES_RUB } from "./catalog-prices.ts";

export type OrderEmailJob = {
  id: string;
  notificationType: string;
  orderId: string;
  email: string;
  fullName: string;
  phone?: string;
  deliveryMethod: string;
  deliveryCostRub: number;
  deliveryCostStatus?: string | null;
  deliveryPaymentStatus?: string | null;
  contactMethod?: string | null;
  messenger?: string | null;
  itemsSubtotalRub: number;
  totalAmountRub: number;
  trackingNumber: string | null;
  paymentSucceededAt?: Date;
  items: Array<{ productId: string; quantity: number }>;
  additionalPhotosRequested?: boolean;
  photoRequest?: {
    contactMethod: string;
    contactValue: string;
    messenger: string | null;
    message: string | null;
  } | null;
};

const KINDS: Record<string, OrderEmailKind> = {
  paid_confirmation: "paid",
  shipped: "shipped",
  pickup_ready: "pickup",
};

// Widths of email-assets/text at the desktop size (scripts/generate-email-assets.mjs).
const TEXT_IMAGE_WIDTHS: Record<string, number> = { "heading-paid": 308, "heading-pickup": 245, "heading-shipped": 324, "slogan": 148 };

function preferredContactLabel(job: OrderEmailJob): string | undefined {
  if (job.contactMethod === "email") return "По электронной почте";
  if (job.contactMethod !== "phone") return undefined;
  const messenger = job.messenger === "telegram" ? "Telegram" : job.messenger === "max" ? "MAX" : "";
  return ["По номеру телефона", messenger, job.phone?.trim()].filter(Boolean).join(" · ");
}

function deliveryLabel(method: string): string {
  switch (method) {
    case "pickup": return PICKUP_METHOD;
    case "outside_mkad": return "Доставка за МКАД";
    case "russia_cdek": return "Доставка по России · СДЭК";
    default: return "Курьер по Москве в пределах МКАД";
  }
}

export function buildOrderEmail(job: OrderEmailJob, mailbox: string, assetDirectory: string) {
  const kind = KINDS[job.notificationType];
  if (!kind) throw new Error("ORDER_EMAIL_UNKNOWN_TYPE");
  // Never send "on its way" for a pickup, or "ready for pickup" for a delivery.
  if (kind !== "paid" && (kind === "pickup") !== (job.deliveryMethod === "pickup")) {
    throw new Error("ORDER_EMAIL_DELIVERY_MISMATCH");
  }
  if (kind === "paid" && !job.paymentSucceededAt) {
    throw new Error("ORDER_EMAIL_PAYMENT_TIME_REQUIRED");
  }
  const appearance: OrderEmailAppearance = kind === "paid"
    ? paidOrderEmailTheme(job.paymentSucceededAt!)
    : "auto";
  const images = new Map<string, { filename: string; path: string; cid: string }>();
  const embed = (file: string, cid: string) => {
    images.set(cid, { filename: file.split("/").pop()!, path: `${assetDirectory}/${file}`, cid });
    return `cid:${cid}`;
  };
  const logo = appearance === "dark" ? "" : embed("logo-light.png", "logo@altamo.store");
  const darkLogo = appearance === "light"
    ? ""
    : embed(appearance === "dark" ? "logo-paid-dark.png" : "logo-dark.png", "logo-dark@altamo.store");
  const displayLogo = appearance === "dark" ? darkLogo : logo;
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
  const fulfilmentMethod = deliveryLabel(job.deliveryMethod);
  const deliveryNotAgreed = job.deliveryCostStatus === "not_agreed"
    && job.deliveryPaymentStatus === "unpaid_separately";
  const contactPreference = preferredContactLabel(job);
  const html = renderOrderEmailHtml(kind, {
    orderNumber,
    customerName: job.fullName,
    fulfilmentMethod,
    totalPaid: job.totalAmountRub,
    deliveryCost: deliveryNotAgreed ? null : job.deliveryCostRub,
    deliveryPayment: deliveryNotAgreed ? "separately" : "with_order",
    contactPreference,
    trackingNumber: job.trackingNumber ?? undefined,
    lines,
  }, displayLogo, {
    appearance,
    darkLogoUrl: appearance === "auto" ? darkLogo : undefined,
    textImages: (name, selectedAppearance) => ({
      light: selectedAppearance === "dark" ? "" : embed(`text/${name}-light.png`, `${name}-light@altamo.store`),
      dark: selectedAppearance === "light"
        ? ""
        : embed(
          `text/${selectedAppearance === "dark" && kind === "paid" ? `${name}-fixed-dark` : `${name}-dark`}.png`,
          `${name}-dark@altamo.store`,
        ),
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
      contactPreference ? `Удобный способ связи: ${contactPreference}` : "",
      deliveryNotAgreed ? "Стоимость доставки не согласована и оплачивается отдельно; она не включена в оплату товаров." : "",
      kind === "paid" ? `Итого оплачено: ${job.totalAmountRub} ₽` : "",
      kind === "shipped" && job.trackingNumber ? `Номер отправления СДЭК: ${job.trackingNumber}` : "",
    ].filter(Boolean).join("\n\n"),
    html,
    attachments: [...images.values()],
  };
}

/** The extra-photo wish as the owner needs it: when, where to send, what to show. */
function photoWish(job: OrderEmailJob): string[] {
  if (!job.additionalPhotosRequested) return [];
  const request = job.photoRequest;
  const lines = [`Нужны дополнительные фотографии перед ${job.deliveryMethod === "pickup" ? "самовывозом" : "отправкой"}.`];
  if (!request) return lines;
  const messenger = PHOTO_MESSENGERS.find(([id]) => id === request.messenger)?.[1];
  const method = PHOTO_CONTACT_METHODS.find(([id]) => id === request.contactMethod)?.[1] ?? request.contactMethod;
  lines.push(`Куда прислать: ${messenger ?? method}, ${request.contactValue}`);
  if (request.message) lines.push(`Пожелание: ${request.message.replace(/[\r\n]+/g, " ")}`);
  return [lines.join("\n")];
}

/**
 * Tells the owner that a paid order arrived. The only customer data is the
 * contact given for extra photos; everything else stays in the order list.
 */
export function buildOwnerOrderNotice(job: OrderEmailJob, mailbox: string) {
  const orderNumber = job.orderId.slice(0, 8).toUpperCase();
  const fulfilmentMethod = deliveryLabel(job.deliveryMethod);
  const contactPreference = preferredContactLabel(job);
  const deliveryNotAgreed = job.deliveryCostStatus === "not_agreed"
    && job.deliveryPaymentStatus === "unpaid_separately";
  return {
    from: `ALTAMO <${mailbox}>`,
    to: mailbox,
    messageId: `<owner-${job.id}@altamo.store>`,
    subject: `Новый оплаченный заказ № ${orderNumber}`,
    text: [
      `Оплачен заказ № ${orderNumber} на ${job.totalAmountRub} ₽.`,
      job.items.map((item) => `${CATALOG_PRODUCT_NAMES[item.productId] ?? item.productId} × ${item.quantity}`).join("\n"),
      `Получение: ${fulfilmentMethod}.`,
      contactPreference ? `Удобный способ связи: ${contactPreference}.` : "",
      deliveryNotAgreed ? "Стоимость доставки не согласована; оплачивается отдельно и пока не оплачена." : "",
      ...photoWish(job),
      "Контакты и адрес: https://altamo.store/owner/inventory",
    ].join("\n\n"),
  };
}
