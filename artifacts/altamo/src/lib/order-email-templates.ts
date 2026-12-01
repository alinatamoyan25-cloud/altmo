import type { Product } from "@/data/products";

export type OrderEmailKind = "paid" | "shipped" | "pickup";

export type OrderEmailLine = {
  productId: string;
  name: string;
  imageUrl: string;
  quantity: number;
  unitPrice: number;
};

export type OrderEmailPreviewData = {
  orderNumber: string;
  customerName: string;
  fulfilmentMethod: string;
  /** Actual paid total saved with the order, never recomputed by the email template. */
  totalPaid: number | null;
  /** Actual delivery amount saved with the order; null means unknown, not free. */
  deliveryCost: number | null;
  trackingNumber?: string;
  lines: OrderEmailLine[];
};

export type OrderEmailTemplate = {
  kind: OrderEmailKind;
  label: string;
  subject: string;
  eyebrow: string;
  heading: string;
  intro: string;
};

export const ORDER_EMAIL_TEMPLATES: Record<OrderEmailKind, OrderEmailTemplate> = {
  paid: {
    kind: "paid",
    label: "Оплата подтверждена",
    subject: "Оплата заказа подтверждена",
    eyebrow: "Ваш заказ принят",
    heading: "Спасибо за покупку",
    intro: "Ваш заказ оплачен. Мы бережно упакуем выбранные вами редкости и сообщим, когда они отправятся к вам.",
  },
  shipped: {
    kind: "shipped",
    label: "Заказ отправлен",
    subject: "Ваш заказ уже в пути",
    eyebrow: "Посылка отправлена",
    heading: "Ваш заказ уже в пути",
    intro: "Выбранные вами редкости отправились к вам. Отследить их путешествие можно по номеру отправления ниже.",
  },
  pickup: {
    kind: "pickup",
    label: "Готов к самовывозу",
    subject: "Заказ готов к самовывозу",
    eyebrow: "Можно забирать",
    heading: "Заказ уже готов",
    intro: "Ваш заказ собран и ждёт вас. Менеджер свяжется с вами, чтобы согласовать удобное время получения.",
  },
};

export function escapeEmailText(value: string): string {
  return value.replace(/[&<>"']/g, character => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function safeImageUrl(value: string): string {
  const escaped = escapeEmailText(value.trim());
  return /^(https?:\/\/|\/|data:image\/)/i.test(value.trim()) ? escaped : "";
}

function rubles(value: number): string {
  return `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value)} ₽`;
}

function productRows(lines: OrderEmailLine[]): string {
  return lines.map(line => {
    const name = escapeEmailText(line.name);
    const image = safeImageUrl(line.imageUrl);
    const qty = Math.max(0, Math.floor(line.quantity));
    const lineTotal = line.unitPrice * qty;
    return `
      <tr>
        <td style="padding:16px 0;border-bottom:1px solid #e4ded3;width:76px;vertical-align:top;">
          ${image ? `<img src="${image}" width="64" height="76" alt="${name}" style="display:block;width:64px;height:76px;object-fit:contain;background-color:#f3eee5;border:0;" />` : ""}
        </td>
        <td style="padding:16px 12px;border-bottom:1px solid #e4ded3;vertical-align:top;color:#27241f;font-family:Arial,sans-serif;font-size:14px;line-height:1.5;">
          <strong style="font-weight:600;">${name}</strong><br />
          <span style="color:#777064;font-size:12px;">${rubles(line.unitPrice)} × ${qty}</span>
        </td>
        <td align="right" style="padding:16px 0;border-bottom:1px solid #e4ded3;vertical-align:top;white-space:nowrap;color:#27241f;font-family:Arial,sans-serif;font-size:14px;line-height:1.5;">${rubles(lineTotal)}</td>
      </tr>`;
  }).join("");
}

/**
 * Produces a complete, script-free HTML email using conservative table layout
 * and inline styles, with a small mobile media query for narrow clients.
 */
export function renderOrderEmailHtml(
  kind: OrderEmailKind,
  data: OrderEmailPreviewData,
  logoUrl: string,
): string {
  const template = ORDER_EMAIL_TEMPLATES[kind];
  const orderNumber = escapeEmailText(data.orderNumber);
  const customerName = escapeEmailText(data.customerName);
  const fulfilment = escapeEmailText(data.fulfilmentMethod);
  const logo = safeImageUrl(logoUrl);
  const itemsSubtotal = data.lines.reduce((sum, line) => sum + line.unitPrice * Math.max(0, Math.floor(line.quantity)), 0);
  const deliveryLabel = data.deliveryCost == null
    ? "Не указана в заказе"
    : data.deliveryCost === 0 ? "Бесплатно" : rubles(data.deliveryCost);
  const totalPaidLabel = data.totalPaid == null ? "Не указана в заказе" : rubles(data.totalPaid);
  const trackingUrl = `https://www.cdek.ru/ru/tracking?order_id=${encodeURIComponent(data.trackingNumber?.replace(/\s+/g, "") ?? "")}`;
  const tracking = kind === "shipped" && data.trackingNumber?.trim()
    ? `<tr><td style="padding:0 0 22px;"><div style="padding:16px 18px;background-color:#f3eee5;border-left:2px solid #504532;"><div style="margin-bottom:7px;color:#777064;font-family:Arial,sans-serif;font-size:10px;letter-spacing:1.5px;text-transform:uppercase;">Номер отправления СДЭК</div><a href="${escapeEmailText(trackingUrl)}" target="_blank" rel="noopener noreferrer" style="color:#504532 !important;text-decoration:none;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;letter-spacing:.4px;overflow-wrap:anywhere;">${escapeEmailText(data.trackingNumber.trim())}</a></div></td></tr>`
    : "";
  const paidDetails = kind === "paid"
    ? `<tr><td style="padding:0 0 22px;"><div style="padding:15px 0;border-top:1px solid #e4ded3;border-bottom:1px solid #e4ded3;color:#777064;font-family:Arial,sans-serif;font-size:12px;line-height:1.8;">Способ получения: <strong style="color:#27241f;font-weight:600;">${fulfilment}</strong></div></td></tr>
       <tr><td style="padding:0 0 18px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="color:#625d53;font-family:Arial,sans-serif;font-size:13px;line-height:1.6;">
         <tr><td style="padding:0 8px 9px 0;">Стоимость изделий</td><td align="right" style="padding-bottom:9px;white-space:nowrap;">${rubles(itemsSubtotal)}</td></tr>
         <tr><td style="padding:0 8px 16px 0;">Доставка</td><td align="right" style="padding-bottom:16px;">${deliveryLabel}</td></tr>
         <tr><td style="padding:14px 8px 0 0;border-top:1px solid #e4ded3;color:#504532;">Итого оплачено</td><td align="right" style="padding-top:14px;border-top:1px solid #e4ded3;color:#27241f;font-family:Georgia,serif;font-size:${data.totalPaid == null ? "15" : "22"}px;${data.totalPaid == null ? "" : "white-space:nowrap;"}">${totalPaidLabel}</td></tr>
       </table></td></tr>`
    : "";
  const pickupNote = kind === "pickup"
    ? `<tr><td style="padding:0 0 22px;"><div style="padding:18px;background-color:#f3eee5;color:#504532;font-family:Arial,sans-serif;font-size:13px;line-height:1.7;">Менеджер ALTAMO свяжется с вами и согласует время самовывоза. Адрес и время будут подтверждены отдельно.</div></td></tr>`
    : "";

  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no" />
  <title>${escapeEmailText(template.subject)} · ALTAMO</title>
  <style>
    a[x-apple-data-detectors], #MessageViewBody a, u + #body a { color:inherit !important; text-decoration:none !important; }
    @media only screen and (max-width:640px) {
      .email-outer { padding:16px 12px !important; }
      .email-shell { width:100% !important; }
      .email-pad { padding-left:22px !important; padding-right:22px !important; }
      .email-title { font-size:32px !important; line-height:1.08 !important; }
    }
  </style>
</head>
<body id="body" style="margin:0;padding:0;background-color:#eee9df;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#eee9df;">
    <tr><td class="email-outer" align="center" style="padding:30px 16px;">
      <!--[if mso]><table role="presentation" width="640" align="center" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
      <table role="presentation" class="email-shell" width="640" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:640px;background-color:#fbf9f4;">
        <tr><td class="email-pad" align="center" style="padding:29px 48px 22px;border-bottom:1px solid #e4ded3;">
          ${logo ? `<img src="${logo}" width="128" alt="ALTAMO" style="display:block;width:128px;height:auto;max-height:58px;object-fit:contain;border:0;" />` : `<div style="color:#27241f;font-family:Georgia,serif;font-size:24px;letter-spacing:5px;">ALTAMO</div>`}
        </td></tr>
        <tr><td class="email-pad" style="padding:40px 48px 16px;">
          <div style="margin-bottom:13px;color:#817966;font-family:Arial,sans-serif;font-size:10px;letter-spacing:1.4px;text-transform:uppercase;">
            <div>${escapeEmailText(template.eyebrow)}</div>
            <div style="margin-top:8px;letter-spacing:.6px;"><span style="white-space:nowrap;">Заказ №&nbsp;${orderNumber}</span></div>
          </div>
          <div class="email-title" style="margin:0 0 14px;color:#27241f;font-family:Georgia,'Times New Roman',serif;font-size:38px;font-weight:normal;line-height:1.08;">${escapeEmailText(template.heading)}</div>
          <div style="color:#625d53;font-family:Arial,sans-serif;font-size:14px;line-height:1.8;">Здравствуйте, ${customerName}.<br />${escapeEmailText(template.intro)}</div>
        </td></tr>
        ${kind === "paid" ? `<tr><td class="email-pad" style="padding:4px 48px 0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td colspan="3" style="padding:16px 0 5px;color:#504532;font-family:Arial,sans-serif;font-size:10px;letter-spacing:1.5px;text-transform:uppercase;">Состав заказа</td></tr>${productRows(data.lines)}</table></td></tr>` : ""}
        ${kind === "paid" ? `<tr><td class="email-pad" style="padding:12px 48px 0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${paidDetails}</table></td></tr>` : ""}
        <tr><td class="email-pad" style="padding:24px 48px 0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            ${tracking}
            ${pickupNote}
            <tr><td style="padding:14px 0 34px;border-top:1px solid #e4ded3;color:#777064;font-family:Arial,sans-serif;font-size:12px;line-height:1.7;">
              ${kind === "pickup" ? "По вопросам заказа ответьте на это письмо — мы будем рады помочь." : "Если у вас возникнут вопросы, просто ответьте на это письмо. Мы всегда рады помочь"}
            </td></tr>
          </table>
        </td></tr>
        <tr><td align="center" style="padding:22px 24px;background-color:#27241f;color:#e9e3d8;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.5;">
          Красота, пережившая время
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
      <div style="padding-top:15px;color:#8a8478;font-family:Arial,sans-serif;font-size:10px;">Это демонстрационный макет письма</div>
    </td></tr>
  </table>
</body>
</html>`;
}

export function createPreviewOrderData(
  products: Product[],
  amounts: Pick<OrderEmailPreviewData, "deliveryCost" | "totalPaid"> = {
    deliveryCost: null,
    totalPaid: null,
  },
): OrderEmailPreviewData {
  const picks = products.filter(product => product.price !== null && product.price > 0 && product.images[0]).slice(0, 2);
  const lines: OrderEmailLine[] = picks.map((product, index) => ({
    productId: product.id,
    name: product.name,
    imageUrl: product.images[0],
    quantity: index === 0 ? 1 : 2,
    unitPrice: product.price ?? 0,
  }));
  return {
    orderNumber: "ALT-240318",
    customerName: "Анна",
    fulfilmentMethod: "Доставка СДЭК",
    // Supply saved order amounts explicitly; preview must not invent shipping terms.
    totalPaid: amounts.totalPaid,
    deliveryCost: amounts.deliveryCost,
    trackingNumber: "1450 7812 6394",
    lines,
  };
}
