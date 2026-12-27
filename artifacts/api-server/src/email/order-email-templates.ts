/** Structural subset of the catalog product, so the API can reuse this renderer. */
type Product = { id: string; name: string; price: number | null; images: string[] };

export type OrderEmailKind = "paid" | "shipped" | "pickup";
export type OrderEmailTheme = "light" | "dark";
export type OrderEmailAppearance = OrderEmailTheme | "auto";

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
  contactPreference?: string;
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

/** Use this same subject in the SMTP header, HTML document and admin preview. */
export function orderEmailSubject(kind: OrderEmailKind, orderNumber: string): string {
  if (!orderNumber.trim() || /[\u0000-\u001f\u007f]/.test(orderNumber)) {
    throw new Error("ORDER_EMAIL_INVALID_ORDER_NUMBER");
  }
  return `${ORDER_EMAIL_TEMPLATES[kind].subject} · № ${orderNumber.trim()}`;
}

const BODY_FONT = "'Forum','Palatino Linotype','Book Antiqua',Georgia,serif";
const HEADING_FONT = "'Cormorant Garamond',Baskerville,'Palatino Linotype',Georgia,serif";
// Forum has no lining-figure alternates. Use the branded Cormorant alternates
// for numeric values, and lining-figure system fonts when web fonts are unavailable.
const FIGURES_STYLE = "font-family:'Cormorant Garamond','Times New Roman',Times,serif;font-variant-numeric:lining-nums tabular-nums;font-feature-settings:'lnum' 1,'tnum' 1;";
const CLOSING_TEXT = "Если у вас возникнут вопросы, просто ответьте на это письмо. Мы всегда рады помочь.";

export type OrderEmailRenderOptions = {
  /** Only the administrative preview may display missing amounts as placeholders. */
  mode?: "customer" | "preview";
  /** Fixed themes ignore email-client time and dark-mode preferences. */
  appearance?: OrderEmailAppearance;
  /** Matching transparent logo for clients supporting dark-mode CSS. */
  darkLogoUrl?: string;
  /**
   * The display lines as images in the brand typeface, for mail apps that do not
   * load web fonts. Without it the same lines are live text.
   */
  textImages?: (name: string, appearance: OrderEmailAppearance) => EmailTextImage;
};

/** Size is in CSS pixels at the desktop type size. */
export type EmailTextImage = { light: string; dark: string; width: number };

export const PICKUP_METHOD = "Самовывоз";
const PAID_PICKUP_INTRO = "Ваш заказ оплачен. Мы бережно упакуем выбранные вами редкости и сообщим, когда они будут готовы к самовывозу.";

/** A buyer who collects the order must not be told that it will be sent. */
export function orderEmailIntro(kind: OrderEmailKind, fulfilmentMethod: string): string {
  return kind === "paid" && fulfilmentMethod === PICKUP_METHOD ? PAID_PICKUP_INTRO : ORDER_EMAIL_TEMPLATES[kind].intro;
}

const SLOGAN = "Красота, пережившая время";
// Narrow screens use 32 px headings instead of 38 px.
const NARROW = 32 / 38;
const moscowPaymentTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Moscow",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

type EmailPalette = {
  pageBackground: string;
  shellBackground: string;
  photoBackground: string;
  ink: string;
  copy: string;
  secondary: string;
  status: string;
  accent: string;
  divider: string;
};

const EMAIL_PALETTES: Record<OrderEmailTheme, EmailPalette> = {
  light: {
    pageBackground: "#eee9df",
    shellBackground: "#fbf9f4",
    photoBackground: "#f3eee5",
    ink: "#27241f",
    copy: "#625d53",
    secondary: "#6b6458",
    status: "#726a59",
    accent: "#504532",
    divider: "#e4ded3",
  },
  dark: {
    pageBackground: "#151413",
    shellBackground: "#151413",
    photoBackground: "#151413",
    ink: "#DDD5C8",
    copy: "#DDD5C8",
    secondary: "#A89F92",
    status: "#A89F92",
    accent: "#DDD5C8",
    divider: "#403c36",
  },
};

/** Theme selection is based on the stored successful-payment timestamp, never send/open time. */
export function paidOrderEmailTheme(paymentSucceededAt: Date): OrderEmailTheme {
  if (!(paymentSucceededAt instanceof Date) || !Number.isFinite(paymentSucceededAt.getTime())) {
    throw new Error("ORDER_EMAIL_PAYMENT_TIME_REQUIRED");
  }
  const parts = moscowPaymentTimeFormatter.formatToParts(paymentSucceededAt);
  const hour = Number(parts.find(({ type }) => type === "hour")?.value);
  const minute = Number(parts.find(({ type }) => type === "minute")?.value);
  const minuteOfDay = hour * 60 + minute;
  return minuteOfDay >= 7 * 60 && minuteOfDay < 19 * 60 ? "light" : "dark";
}

// Geometry and typography stay identical; only colors change in dark mode.
const DARK_EMAIL_RULES: [string, string][] = [
  [".email-page,.email-background", "background-color:#1d1c19 !important;"],
  [".email-shell", "background-color:#272622 !important;"],
  [".email-title,.email-number,.email-product-details,.email-product-price,.email-ink", "color:#f0ebe2 !important;"],
  [".email-copy", "color:#d2cabe !important;"],
  [".email-secondary,.email-status,.email-slogan,.email-preview-note", "color:#bdb5a6 !important;"],
  [".email-accent,.email-tracking-link", "color:#d6c7af !important;"],
  [".email-divider,.email-product-photo,.email-product-details,.email-product-price", "border-color:#4b473f !important;"],
  [".email-tracking-panel", "background-color:#332f29 !important;border-color:#b9aa91 !important;"],
  [".email-logo-light", "display:none !important;"],
  [".email-logo-dark", "display:block !important;max-height:none !important;overflow:visible !important;"],
];

function darkEmailStyles(prefix = ""): string {
  return DARK_EMAIL_RULES.map(([selectors, declarations]) =>
    `${selectors.split(",").map(selector => `${prefix}${selector}`).join(",")} { ${declarations} }`,
  ).join("\n");
}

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

function productRows(lines: OrderEmailLine[], palette: EmailPalette, fixedTheme: boolean): string {
  return lines.map(line => {
    const name = escapeEmailText(line.name);
    const image = safeImageUrl(line.imageUrl);
    const qty = Math.max(0, Math.floor(line.quantity));
    const lineTotal = line.unitPrice * qty;
    return `
      <tr>
        <td class="email-product-photo" ${fixedTheme ? `bgcolor="${palette.shellBackground}"` : ""} style="padding:13px 0;border-bottom:1px solid ${palette.divider};width:88px;vertical-align:top;">
          ${image ? `<img src="${image}" width="76" alt="${name}" style="display:block;width:76px;max-width:100%;height:auto;background-color:${palette.photoBackground};border:0;" />` : ""}
        </td>
        <td class="email-product-details" ${fixedTheme ? `bgcolor="${palette.shellBackground}"` : ""} style="padding:13px 10px;border-bottom:1px solid ${palette.divider};vertical-align:top;color:${palette.ink};font-family:${BODY_FONT};font-size:16px;line-height:1.45;overflow-wrap:anywhere;">
          <strong class="email-product-name" style="font-family:${HEADING_FONT};font-size:18px;font-weight:500;">${name}</strong><br />
          <span class="email-secondary" style="color:${palette.secondary};font-size:14px;">${money(line.unitPrice)} × ${qty}</span>
        </td>
        <td class="email-product-price" ${fixedTheme ? `bgcolor="${palette.shellBackground}"` : ""} align="right" style="padding:13px 0;border-bottom:1px solid ${palette.divider};vertical-align:top;white-space:nowrap;color:${palette.ink};font-family:${BODY_FONT};font-size:15px;line-height:1.5;">${money(lineTotal)}</td>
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
  const appearance = options.appearance ?? "auto";
  const fixedTheme = appearance !== "auto";
  const palette = EMAIL_PALETTES[appearance === "auto" ? "light" : appearance];
  const bgcolor = (color: string) => fixedTheme ? `bgcolor="${color}"` : "";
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
  const contactPreference = data.contactPreference ? escapeEmailText(data.contactPreference) : "";
  const logo = safeImageUrl(logoUrl);
  const darkLogo = safeImageUrl(options.darkLogoUrl ?? "");
  const logoImageStyle = "display:block;width:128px;height:auto;max-height:58px;object-fit:contain;border:0;";
  const fixedThemeLogo = appearance === "dark" ? darkLogo || logo : logo;
  const logoImages = appearance === "auto"
    ? logo
      ? `<img${darkLogo ? ' class="email-logo-light"' : ""} src="${logo}" width="128" alt="ALTAMO" style="${logoImageStyle}" />
         ${darkLogo ? `<!--[if !mso]><!--><div class="email-logo-dark" style="display:none;max-height:0;overflow:hidden;mso-hide:all;"><img src="${darkLogo}" width="128" alt="ALTAMO" style="${logoImageStyle}" /></div><!--<![endif]-->` : ""}`
      : `<div class="email-ink" style="color:${palette.ink};font-family:Georgia,serif;font-size:24px;letter-spacing:5px;">ALTAMO</div>`
    : fixedThemeLogo
      ? `<img src="${fixedThemeLogo}" width="128" alt="ALTAMO" style="${logoImageStyle}" />`
      : `<div class="email-ink" style="color:${palette.ink};font-family:Georgia,serif;font-size:24px;letter-spacing:5px;">ALTAMO</div>`;
  const itemsSubtotal = data.lines.reduce((sum, line) => sum + line.unitPrice * Math.max(0, Math.floor(line.quantity)), 0);
  const deliveryLabel = data.deliveryPayment === "separately"
    ? "Не согласована — оплачивается отдельно"
    : data.deliveryCost == null
    ? "—"
    : data.deliveryCost === 0 ? "Бесплатно" : money(data.deliveryCost);
  const totalPaidLabel = data.totalPaid == null ? "—" : money(data.totalPaid);
  const trackingUrl = `https://www.cdek.ru/ru/tracking?order_id=${encodeURIComponent(data.trackingNumber?.replace(/\s+/g, "") ?? "")}`;
  const tracking = kind === "shipped" && data.trackingNumber?.trim()
    ? `<tr><td style="padding:0 0 18px;"><div class="email-tracking-panel" style="padding:13px 18px;background-color:#f3eee5;border-left:2px solid #504532;"><div class="email-secondary" style="margin-bottom:7px;color:#6b6458;font-family:${BODY_FONT};font-size:12px;letter-spacing:1.2px;text-transform:uppercase;">Номер отправления СДЭК</div><a class="email-figures email-tracking-link" href="${escapeEmailText(trackingUrl)}" target="_blank" rel="noopener noreferrer" style="color:#504532;text-decoration:none;${FIGURES_STYLE}font-size:20px;font-weight:500;letter-spacing:.4px;overflow-wrap:anywhere;">${escapeEmailText(data.trackingNumber.trim())}</a></div></td></tr>`
    : "";
  const paidDetails = kind === "paid"
    ? `<tr><td style="padding:0 0 18px;"><div class="email-secondary email-divider" style="padding:12px 0;border-bottom:1px solid ${palette.divider};color:${palette.secondary};font-family:${BODY_FONT};font-size:14px;line-height:1.6;">Способ получения: <strong class="email-ink" style="color:${palette.ink};font-family:${HEADING_FONT};font-size:16px;font-weight:500;">${fulfilment}</strong></div></td></tr>
        ${contactPreference ? `<tr><td style="padding:0 0 14px;"><div class="email-copy" style="color:${palette.copy};font-family:${BODY_FONT};font-size:14px;line-height:1.5;">Удобный способ связи: <strong class="email-ink" style="color:${palette.ink};font-weight:500;">${contactPreference}</strong></div></td></tr>` : ""}
       <tr><td style="padding:0 0 14px;"><table class="email-copy" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" ${bgcolor(palette.shellBackground)} style="color:${palette.copy};font-family:${BODY_FONT};font-size:15px;line-height:1.5;">
         <tr><td style="padding:0 8px 9px 0;">Стоимость товаров</td><td align="right" style="padding-bottom:9px;white-space:nowrap;">${money(itemsSubtotal)}</td></tr>
         <tr><td style="padding:0 8px 16px 0;">Доставка</td><td align="right" style="padding-bottom:16px;">${deliveryLabel}</td></tr>
          <tr><td class="email-divider email-accent" style="padding:12px 8px 0 0;border-top:1px solid ${palette.divider};color:${palette.accent};font-weight:600;">Итого оплачено</td><td class="email-divider email-ink" align="right" style="padding-top:12px;border-top:1px solid ${palette.divider};color:${palette.ink};font-family:${HEADING_FONT};font-size:28px;font-weight:500;white-space:nowrap;">${totalPaidLabel}</td></tr>
       </table></td></tr>`
    : "";
  /** Light image, plus the dark one swapped in by the same rules as the logo. */
  const textImage = (name: string, text: string, className: string, width: (desktop: number) => number, style: string) => {
    const art = options.textImages!(name, appearance);
    const tag = (src: string, theme: string) =>
      `<img class="${theme}${className}" src="${safeImageUrl(src)}" width="${Math.round(width(art.width))}" alt="${escapeEmailText(text)}" style="display:block;width:${Math.round(width(art.width))}px;max-width:100%;height:auto;border:0;${style}" />`;
    if (appearance !== "auto") {
      return tag(appearance === "dark" ? art.dark : art.light, "");
    }
    return `${tag(art.light, "email-logo-light ")}<!--[if !mso]><!--><div class="email-logo-dark" style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${tag(art.dark, "")}</div><!--<![endif]-->`;
  };
  const heading = options.textImages
    ? textImage(`heading-${kind}`, template.heading, "email-art-heading", width => width * NARROW, "margin-bottom:-3px;")
    : escapeEmailText(template.heading);
  const slogan = options.textImages
    ? textImage("slogan", SLOGAN, "email-art-slogan", width => width, "margin:0 auto;")
    : SLOGAN;
  const headingWidth = options.textImages ? Math.round(options.textImages(`heading-${kind}`, appearance).width) : 0;
  const colorScheme = appearance === "auto" ? "light dark" : appearance;
  const adaptiveDarkStyles = appearance === "auto"
    ? `@media (prefers-color-scheme:dark) {\n       ${darkEmailStyles()}\n     }\n     ${darkEmailStyles("[data-ogsc] ")}`
    : "";
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no" />
  <meta name="color-scheme" content="${colorScheme}" />
  <meta name="supported-color-schemes" content="${colorScheme}" />
  <title>${escapeEmailText(orderEmailSubject(kind, data.orderNumber))} · ALTAMO</title>
  <!--[if !mso]><!-->
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,500;1,300&amp;family=Forum&amp;display=swap&amp;subset=cyrillic,latin" rel="stylesheet" />
  <!--<![endif]-->
  <style>
    :root { color-scheme:${colorScheme}; supported-color-schemes:${colorScheme}; }
    a[x-apple-data-detectors]:not(.email-tracking-link), #MessageViewBody a:not(.email-tracking-link), u + #body a:not(.email-tracking-link) { color:inherit !important; text-decoration:none !important; }
    .email-tracking-link { color:${palette.accent} !important; text-decoration:none !important; }
    ${adaptiveDarkStyles}
    body, table, td, div { -webkit-text-size-adjust:100%; text-size-adjust:100%; }
    /* Inline styles are the phone layout, so apps that drop this block still fit a phone. */
    @media only screen and (min-width:641px) {
      .email-outer { padding:24px 16px !important; }
      .email-pad { padding-left:48px !important; padding-right:48px !important; }
      .email-title { font-size:38px !important; }${headingWidth ? `
      .email-art-heading { width:${headingWidth}px !important; }` : ""}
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
<body id="body" class="email-page" ${bgcolor(palette.pageBackground)} style="margin:0;padding:0;background-color:${palette.pageBackground};">
  <table class="email-background" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" ${bgcolor(palette.pageBackground)} style="background-color:${palette.pageBackground};">
    <tr><td class="email-outer" align="center" style="padding:16px 12px;">
      <!--[if mso]><table role="presentation" width="640" align="center" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
      <table role="presentation" class="email-shell" width="640" cellspacing="0" cellpadding="0" border="0" ${bgcolor(palette.shellBackground)} style="width:100%;max-width:640px;background-color:${palette.shellBackground};">
        <tr><td class="email-pad email-divider" ${bgcolor(palette.shellBackground)} align="center" style="padding:23px 22px 18px;border-bottom:1px solid ${palette.divider};">
          ${logoImages}
        </td></tr>
        <tr><td class="email-pad" ${bgcolor(palette.shellBackground)} style="padding:32px 22px 13px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" ${bgcolor(palette.shellBackground)} style="margin-bottom:12px;">
            <tr>
              <td class="email-status" align="left" style="color:${palette.status};font-family:${BODY_FONT};font-size:11px;font-weight:400;letter-spacing:.6px;white-space:nowrap;">${escapeEmailText(template.eyebrow)}</td>
              <td class="email-number" align="right" style="padding-left:12px;color:${palette.ink};font-family:${HEADING_FONT};font-size:16px;font-weight:600;white-space:nowrap;font-variant-numeric:oldstyle-nums;font-feature-settings:'onum' 1;">№&nbsp;${orderNumber}</td>
            </tr>
          </table>
          <div class="email-title" style="margin:0 0 12px;color:${palette.ink};font-family:${HEADING_FONT};font-size:32px;font-weight:300;line-height:1.08;">${heading}</div>
          <div class="email-copy" style="color:${palette.copy};font-family:${BODY_FONT};font-size:16px;font-weight:400;line-height:1.55;">Здравствуйте, ${customerName}.<br />${escapeEmailText(orderEmailIntro(kind, data.fulfilmentMethod))}</div>
        </td></tr>
        ${kind === "paid" ? `<tr><td class="email-pad" ${bgcolor(palette.shellBackground)} style="padding:4px 22px 0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" ${bgcolor(palette.shellBackground)}><tr><td class="email-accent" colspan="3" style="padding:13px 0 5px;color:${palette.accent};font-family:${BODY_FONT};font-size:12px;letter-spacing:1.2px;text-transform:uppercase;">Состав заказа</td></tr>${productRows(data.lines, palette, fixedTheme)}</table></td></tr>` : ""}
        ${kind === "paid" ? `<tr><td class="email-pad" ${bgcolor(palette.shellBackground)} style="padding:12px 22px 0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" ${bgcolor(palette.shellBackground)}>${paidDetails}</table></td></tr>` : ""}
        <tr><td class="email-pad" ${bgcolor(palette.shellBackground)} style="padding:19px 22px 0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" ${bgcolor(palette.shellBackground)}>
            ${tracking}
            <tr><td class="email-divider email-secondary" style="padding:12px 0 27px;border-top:1px solid ${palette.divider};color:${palette.secondary};font-family:${BODY_FONT};font-size:14px;line-height:1.55;">
              ${CLOSING_TEXT}
            </td></tr>
          </table>
        </td></tr>
        <tr><td class="email-slogan" ${bgcolor(palette.shellBackground)} align="center" style="padding:14px 24px 18px;color:${palette.secondary};font-family:${HEADING_FONT};font-size:13.6px;font-weight:300;font-style:italic;line-height:1.5;">
          ${slogan}
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
      ${isPreview ? `<div class="email-preview-note" style="padding-top:12px;color:${palette.secondary};font-family:${BODY_FONT};font-size:12px;">Это демонстрационный макет письма</div>` : ""}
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
