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
  /** Set explicitly from the order; an unknown cost never implies separate payment. */
  deliveryPayment?: "with_order" | "separately";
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
    eyebrow: "ОПЛАТА ПОЛУЧЕНА",
    heading: "Спасибо за покупку",
    intro: "Ваш заказ оплачен. Мы бережно упакуем выбранные вами редкости и сообщим, когда они отправятся к вам.",
  },
  shipped: {
    kind: "shipped",
    label: "Заказ отправлен",
    subject: "Ваш заказ уже в пути",
    eyebrow: "ЗАКАЗ ОТПРАВЛЕН",
    heading: "Ваш заказ уже в пути",
    intro: "Выбранные вами редкости отправились к вам. Отследить их путешествие можно по номеру отправления ниже.",
  },
  pickup: {
    kind: "pickup",
    label: "Готов к самовывозу",
    subject: "Заказ готов к самовывозу",
    eyebrow: "ГОТОВ К ВЫДАЧЕ",
    heading: "Ваш заказ готов",
    intro: "Ваш заказ собран и ждёт вас. Менеджер свяжется с вами, чтобы согласовать удобное время получения.",
  },
};

const BODY_FONT = "'Forum','Palatino Linotype','Book Antiqua',Georgia,serif";
const HEADING_FONT = "'Cormorant Garamond',Baskerville,'Palatino Linotype',Georgia,serif";
// Forum has no lining-figure alternates. Use the branded Cormorant alternates
// for numeric values, and lining-figure system fonts when web fonts are unavailable.
const FIGURES_STYLE = "font-family:'Cormorant Garamond','Times New Roman',Times,serif;font-variant-numeric:lining-nums tabular-nums;font-feature-settings:'lnum' 1,'tnum' 1;";
const CLOSING_TEXT = "Если у вас возникнут вопросы, просто ответьте на это письмо. Мы всегда рады помочь.";

export type OrderEmailRenderOptions = {
  /** Only the administrative preview may display missing amounts as placeholders. */
  mode?: "customer" | "preview";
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
  // Mail transports may attach images inline instead of exposing a Preview URL.
  if (/^cid:[a-z0-9][a-z0-9._@+-]*$/i.test(value.trim())) return escapeEmailText(value.trim());
  const escaped = escapeEmailText(value.trim());
  return /^(https?:\/\/|\/|data:image\/)/i.test(value.trim()) ? escaped : "";
}

function rubles(value: number): string {
  return `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value)} ₽`;
}

function money(value: number): string {
  return `<span class="email-figures" style="${FIGURES_STYLE}">${rubles(value)}</span>`;
}

function productRows(lines: OrderEmailLine[]): string {
  return lines.map(line => {
    const name = escapeEmailText(line.name);
    const image = safeImageUrl(line.imageUrl);
    const qty = Math.max(0, Math.floor(line.quantity));
    const lineTotal = line.unitPrice * qty;
    return `
      <tr>
        <td class="email-product-photo" style="padding:13px 0;border-bottom:1px solid #e4ded3;width:88px;vertical-align:top;">
          ${image ? `<img src="${image}" width="76" alt="${name}" style="display:block;width:76px;max-width:100%;height:auto;background-color:#f3eee5;border:0;" />` : ""}
        </td>
        <td class="email-product-details" style="padding:13px 10px;border-bottom:1px solid #e4ded3;vertical-align:top;color:#27241f;font-family:${BODY_FONT};font-size:16px;line-height:1.45;overflow-wrap:anywhere;">
          <strong class="email-product-name" style="font-family:${HEADING_FONT};font-size:18px;font-weight:500;">${name}</strong><br />
          <span style="color:#6b6458;font-size:14px;">${money(line.unitPrice)} × ${qty}</span>
        </td>
        <td class="email-product-price" align="right" style="padding:13px 0;border-bottom:1px solid #e4ded3;vertical-align:top;white-space:nowrap;color:#27241f;font-family:${BODY_FONT};font-size:15px;line-height:1.5;">${money(lineTotal)}</td>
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
  options: OrderEmailRenderOptions = {},
): string {
  const isPreview = options.mode === "preview";
  if (kind === "paid" && !isPreview && (
    typeof data.totalPaid !== "number" || !Number.isFinite(data.totalPaid) || data.totalPaid < 0
    || (data.deliveryPayment !== "separately" && (
      typeof data.deliveryCost !== "number" || !Number.isFinite(data.deliveryCost) || data.deliveryCost < 0
    ))
  )) {
    throw new Error("ORDER_EMAIL_PAYMENT_DATA_REQUIRED: provide the actual paid total and delivery cost, or explicitly mark delivery as paid separately.");
  }
  const template = ORDER_EMAIL_TEMPLATES[kind];
  const orderNumber = escapeEmailText(data.orderNumber);
  const customerName = escapeEmailText(data.customerName);
  const fulfilment = escapeEmailText(data.fulfilmentMethod);
  const logo = safeImageUrl(logoUrl);
  const itemsSubtotal = data.lines.reduce((sum, line) => sum + line.unitPrice * Math.max(0, Math.floor(line.quantity)), 0);
  const deliveryLabel = data.deliveryPayment === "separately"
    ? "Оплачивается отдельно"
    : data.deliveryCost == null
    ? "—"
    : data.deliveryCost === 0 ? "Бесплатно" : money(data.deliveryCost);
  const totalPaidLabel = data.totalPaid == null ? "—" : money(data.totalPaid);
  const trackingUrl = `https://www.cdek.ru/ru/tracking?order_id=${encodeURIComponent(data.trackingNumber?.replace(/\s+/g, "") ?? "")}`;
  const tracking = kind === "shipped" && data.trackingNumber?.trim()
    ? `<tr><td style="padding:0 0 18px;"><div style="padding:13px 18px;background-color:#f3eee5;border-left:2px solid #504532;"><div style="margin-bottom:7px;color:#6b6458;font-family:${BODY_FONT};font-size:12px;letter-spacing:1.2px;text-transform:uppercase;">Номер отправления СДЭК</div><a class="email-figures" href="${escapeEmailText(trackingUrl)}" target="_blank" rel="noopener noreferrer" style="color:#504532 !important;text-decoration:none;${FIGURES_STYLE}font-size:20px;font-weight:500;letter-spacing:.4px;overflow-wrap:anywhere;">${escapeEmailText(data.trackingNumber.trim())}</a></div></td></tr>`
    : "";
  const paidDetails = kind === "paid"
    ? `<tr><td style="padding:0 0 18px;"><div style="padding:12px 0;border-bottom:1px solid #e4ded3;color:#6b6458;font-family:${BODY_FONT};font-size:14px;line-height:1.6;">Способ получения: <strong style="color:#27241f;font-family:${HEADING_FONT};font-size:16px;font-weight:500;">${fulfilment}</strong></div></td></tr>
       <tr><td style="padding:0 0 14px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="color:#625d53;font-family:${BODY_FONT};font-size:15px;line-height:1.5;">
         <tr><td style="padding:0 8px 9px 0;">Стоимость изделий</td><td align="right" style="padding-bottom:9px;white-space:nowrap;">${money(itemsSubtotal)}</td></tr>
         <tr><td style="padding:0 8px 16px 0;">Доставка</td><td align="right" style="padding-bottom:16px;">${deliveryLabel}</td></tr>
         <tr><td style="padding:12px 8px 0 0;border-top:1px solid #e4ded3;color:#504532;font-weight:600;">Итого оплачено</td><td align="right" style="padding-top:12px;border-top:1px solid #e4ded3;color:#27241f;font-family:${HEADING_FONT};font-size:28px;font-weight:500;white-space:nowrap;">${totalPaidLabel}</td></tr>
       </table></td></tr>`
    : "";
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no" />
  <title>${escapeEmailText(template.subject)} · ALTAMO</title>
  <!--[if !mso]><!-->
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@300;500&amp;family=Forum&amp;display=swap&amp;subset=cyrillic,latin" rel="stylesheet" />
  <!--<![endif]-->
  <style>
    a[x-apple-data-detectors], #MessageViewBody a, u + #body a { color:inherit !important; text-decoration:none !important; }
    @media only screen and (max-width:640px) {
      .email-outer { padding:16px 12px !important; }
      .email-shell { width:100% !important; }
      .email-pad { padding-left:22px !important; padding-right:22px !important; }
      .email-title { font-size:32px !important; line-height:1.08 !important; }
    }
    @media only screen and (max-width:380px) {
      .email-status { font-size:10px !important; letter-spacing:.2px !important; }
      .email-number { font-size:14px !important; padding-left:8px !important; }
    }
    @media only screen and (max-width:340px) {
      .email-product-photo { width:82px !important; }
      .email-product-details { padding-left:6px !important; padding-right:6px !important; }
      .email-product-name { font-size:16px !important; }
      .email-product-price { font-size:14px !important; }
    }
  </style>
  <!--[if mso]><style>body,table,td,div,p,a,span { font-family:Georgia,'Times New Roman',serif !important; } .email-figures { font-family:'Times New Roman',Times,serif !important; }</style><![endif]-->
</head>
<body id="body" style="margin:0;padding:0;background-color:#eee9df;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#eee9df;">
    <tr><td class="email-outer" align="center" style="padding:24px 16px;">
      <!--[if mso]><table role="presentation" width="640" align="center" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
      <table role="presentation" class="email-shell" width="640" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:640px;background-color:#fbf9f4;">
        <tr><td class="email-pad" align="center" style="padding:23px 48px 18px;border-bottom:1px solid #e4ded3;">
          ${logo ? `<img src="${logo}" width="128" alt="ALTAMO" style="display:block;width:128px;height:auto;max-height:58px;object-fit:contain;border:0;" />` : `<div style="color:#27241f;font-family:Georgia,serif;font-size:24px;letter-spacing:5px;">ALTAMO</div>`}
        </td></tr>
        <tr><td class="email-pad" style="padding:32px 48px 13px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:12px;">
            <tr>
              <td class="email-status" align="left" style="color:#726a59;font-family:${BODY_FONT};font-size:11px;font-weight:400;letter-spacing:.6px;white-space:nowrap;">${escapeEmailText(template.eyebrow)}</td>
              <td class="email-number" align="right" style="padding-left:12px;color:#27241f;font-family:${HEADING_FONT};font-size:16px;font-weight:600;white-space:nowrap;font-variant-numeric:oldstyle-nums;font-feature-settings:'onum' 1;">№&nbsp;${orderNumber}</td>
            </tr>
          </table>
          <div class="email-title" style="margin:0 0 12px;color:#27241f;font-family:${HEADING_FONT};font-size:38px;font-weight:300;line-height:1.08;">${escapeEmailText(template.heading)}</div>
          <div style="color:#625d53;font-family:${BODY_FONT};font-size:16px;font-weight:400;line-height:1.55;">Здравствуйте, ${customerName}.<br />${escapeEmailText(template.intro)}</div>
        </td></tr>
        ${kind === "paid" ? `<tr><td class="email-pad" style="padding:4px 48px 0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td colspan="3" style="padding:13px 0 5px;color:#504532;font-family:${BODY_FONT};font-size:12px;letter-spacing:1.2px;text-transform:uppercase;">Состав заказа</td></tr>${productRows(data.lines)}</table></td></tr>` : ""}
        ${kind === "paid" ? `<tr><td class="email-pad" style="padding:12px 48px 0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${paidDetails}</table></td></tr>` : ""}
        <tr><td class="email-pad" style="padding:19px 48px 0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            ${tracking}
            <tr><td style="padding:12px 0 27px;border-top:1px solid #e4ded3;color:#6b6458;font-family:${BODY_FONT};font-size:14px;line-height:1.55;">
              ${CLOSING_TEXT}
            </td></tr>
          </table>
        </td></tr>
        <tr><td align="center" style="padding:18px 24px;background-color:#27241f;color:#e9e3d8;font-family:${HEADING_FONT};font-size:20px;font-weight:500;line-height:1.5;">
          Красота, пережившая время
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
      ${isPreview ? `<div style="padding-top:12px;color:#746d60;font-family:${BODY_FONT};font-size:12px;">Это демонстрационный макет письма</div>` : ""}
    </td></tr>
  </table>
</body>
</html>`;
}

export function createPreviewOrderData(
  products: Product[],
  amounts: Pick<OrderEmailPreviewData, "deliveryCost" | "totalPaid" | "deliveryPayment"> = {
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
    deliveryPayment: amounts.deliveryPayment,
    trackingNumber: "1450 7812 6394",
    lines,
  };
}
