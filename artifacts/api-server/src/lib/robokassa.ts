import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type RobokassaHashAlgorithm = "MD5" | "SHA1" | "SHA256" | "SHA384" | "SHA512";

/** Unset means SHA256. Live payments accept nothing else; null means payments stay unavailable. */
export function resolveRobokassaHashAlgorithm(
  value: string | undefined,
  testMode: boolean,
): RobokassaHashAlgorithm | null {
  const algorithm = (value?.trim() || "SHA256").toUpperCase();
  if (!["MD5", "SHA1", "SHA256", "SHA384", "SHA512"].includes(algorithm)) return null;
  if (!testMode && algorithm !== "SHA256") return null;
  return algorithm as RobokassaHashAlgorithm;
}
export type RobokassaPaymentMethod = "card" | "sbp";

const hashAlgorithms: Record<RobokassaHashAlgorithm, string> = {
  MD5: "md5",
  SHA1: "sha1",
  SHA256: "sha256",
  SHA384: "sha384",
  SHA512: "sha512",
};

export type RobokassaConfig = {
  merchantLogin: string;
  password1: string;
  password2: string;
  password3?: string;
  hashAlgorithm: RobokassaHashAlgorithm;
  testMode: boolean;
};

export type RobokassaOperationStatus =
  | "awaiting_payment"
  | "cancelled"
  | "held"
  | "settling"
  | "returned_to_buyer"
  | "security_review"
  | "succeeded"
  | "unknown";

export type RobokassaReceiptItem = {
  name: string;
  quantity: number;
  sumRub: number;
  paymentObject: "commodity" | "service";
  tax: string;
};

const receiptTaxSystems = new Set(["osn", "usn_income", "usn_income_outcome", "esn", "patent"]);
const receiptTaxRates = new Set([
  "none",
  "vat0",
  "vat5",
  "vat7",
  "vat10",
  "vat20",
  "vat22",
  "vat105",
  "vat107",
  "vat110",
  "vat120",
  "vat122",
]);

export function validateRobokassaFiscalSettings(settings: { taxSystem: string; tax: string }) {
  if (!receiptTaxSystems.has(settings.taxSystem) || !receiptTaxRates.has(settings.tax)) {
    throw new Error("Robokassa receipt settings are missing or unsupported.");
  }
  return settings;
}

export function robokassaFiscalSettingsFromEnv(
  env: Record<string, string | undefined> = process.env,
) {
  return validateRobokassaFiscalSettings({
    taxSystem: env.ROBOKASSA_RECEIPT_SNO?.trim() || "usn_income",
    tax: env.ROBOKASSA_RECEIPT_TAX?.trim() || "none",
  });
}

function digest(value: string, algorithm: RobokassaHashAlgorithm): string {
  return createHash(hashAlgorithms[algorithm]).update(value, "utf8").digest("hex").toUpperCase();
}

function sortedShopParameters(parameters: Record<string, string> = {}): string[] {
  return Object.entries(parameters)
    .map(([key, value]) => {
      if (!/^Shp_[A-Za-z0-9_]+$/.test(key)) {
        throw new Error(`Invalid Robokassa custom parameter: ${key}`);
      }
      return [key, String(value)] as const;
    })
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`);
}

export function formatRobokassaAmount(amountRub: number): string {
  if (!Number.isSafeInteger(amountRub) || amountRub <= 0) {
    throw new Error("Robokassa amount must be a positive whole number of rubles.");
  }
  return amountRub.toFixed(2);
}

export function buildRobokassaReceipt(
  items: RobokassaReceiptItem[],
  settings: { taxSystem: string; tax: string },
): string {
  validateRobokassaFiscalSettings(settings);
  if (items.length === 0) throw new Error("A fiscal receipt must contain at least one item.");
  const normalizedItems = items.map((item) => {
    if (
      !item.name.trim()
      || item.name.length > 128
      || !Number.isSafeInteger(item.quantity)
      || item.quantity < 1
      || !Number.isSafeInteger(item.sumRub)
      || item.sumRub <= 0
      || (item.paymentObject !== "commodity" && item.paymentObject !== "service")
    ) {
      throw new Error("A Robokassa receipt item is invalid.");
    }
    const tax = item.tax || settings.tax;
    if (!receiptTaxRates.has(tax)) throw new Error("A Robokassa receipt item has an unsupported tax rate.");
    return {
      name: item.name,
      quantity: item.quantity,
      sum: item.sumRub,
      payment_method: "full_prepayment",
      payment_object: item.paymentObject,
      tax,
    };
  });
  return JSON.stringify({ sno: settings.taxSystem, items: normalizedItems });
}

export function createRobokassaPaymentForm(input: {
  config: Pick<RobokassaConfig, "merchantLogin" | "password1" | "hashAlgorithm" | "testMode">;
  invoiceId: number;
  amountRub: number;
  description: string;
  receiptJson: string;
  email?: string;
  paymentMethod?: RobokassaPaymentMethod;
  returnUrls?: { successUrl: string; failUrl: string };
  shopParameters?: Record<string, string>;
}) {
  if (!Number.isSafeInteger(input.invoiceId) || input.invoiceId <= 0) {
    throw new Error("Robokassa invoice ID must be a positive integer.");
  }
  const outSum = formatRobokassaAmount(input.amountRub);
  const encodedReceipt = encodeURIComponent(input.receiptJson);
  const shopParameters = input.shopParameters ?? {};
  const useDirectSbp = input.paymentMethod === "sbp"
    && !input.config.testMode
    && !input.returnUrls;
  const returnUrlParts: string[] = [];
  const returnUrlFields: Record<string, string> = {};
  if (input.returnUrls) {
    const { successUrl, failUrl } = input.returnUrls;
    for (const value of [successUrl, failUrl]) {
      const url = new URL(value);
      if (
        url.protocol !== "https:"
        || !["altamo.store", "www.altamo.store", "api.altamo.store"].includes(url.hostname)
        || url.username
        || url.password
      ) {
        throw new Error("Robokassa return URLs must use HTTPS on an ALTAMO domain.");
      }
    }
    returnUrlParts.push(successUrl, "GET", failUrl, "GET");
    returnUrlFields.SuccessUrl2 = successUrl;
    returnUrlFields.SuccessUrl2Method = "GET";
    returnUrlFields.FailUrl2 = failUrl;
    returnUrlFields.FailUrl2Method = "GET";
  }
  const signatureParts = [
    input.config.merchantLogin,
    outSum,
    String(input.invoiceId),
    encodedReceipt,
    ...returnUrlParts,
    input.config.password1,
    ...sortedShopParameters(shopParameters),
  ];
  const fields: Record<string, string> = {
    MerchantLogin: input.config.merchantLogin,
    OutSum: outSum,
    ...(useDirectSbp ? { InvoiceID: String(input.invoiceId) } : { InvId: String(input.invoiceId) }),
    Description: input.description.slice(0, 100),
    Receipt: encodedReceipt,
    SignatureValue: digest(signatureParts.join(":"), input.config.hashAlgorithm),
    ...returnUrlFields,
  };
  if (input.paymentMethod === "card") {
    fields.IncCurrLabel = "BankCard";
    fields.PaymentMethods = "BankCard";
    fields.Culture = "ru";
  } else if (input.paymentMethod === "sbp") {
    fields.IncCurrLabel = "SBP";
    if (!useDirectSbp) fields.PaymentMethods = "SBP";
    fields.Culture = "ru";
  }
  if (input.email) fields.Email = input.email;
  if (input.config.testMode) fields.IsTest = "1";
  for (const [key, value] of Object.entries(shopParameters)) fields[key] = value;
  return {
    action: useDirectSbp
      ? "https://auth.robokassa.ru/Merchant/Payment/DirectPayment"
      : "https://auth.robokassa.ru/Merchant/Index.aspx",
    method: "POST" as const,
    fields,
  };
}

export function verifyRobokassaResultSignature(
  payload: Record<string, unknown>,
  password2: string,
  algorithm: RobokassaHashAlgorithm,
): boolean {
  const outSum = payload.OutSum;
  const invoiceId = payload.InvId;
  const signature = payload.SignatureValue;
  if (
    typeof outSum !== "string"
    || typeof invoiceId !== "string"
    || typeof signature !== "string"
    || !/^\d+(?:\.\d{1,6})?$/.test(outSum)
    || !/^\d+$/.test(invoiceId)
    || !/^[\dA-Fa-f]+$/.test(signature)
  ) {
    return false;
  }
  const shopParameters = Object.fromEntries(
    Object.entries(payload)
      .filter(([key, value]) => /^Shp_[A-Za-z0-9_]+$/.test(key) && typeof value === "string")
      .map(([key, value]) => [key, value as string]),
  );
  const expected = digest(
    [outSum, invoiceId, password2, ...sortedShopParameters(shopParameters)].join(":"),
    algorithm,
  );
  const expectedBytes = Buffer.from(expected.toUpperCase(), "ascii");
  const receivedBytes = Buffer.from(signature.toUpperCase(), "ascii");
  return expectedBytes.length === receivedBytes.length
    && timingSafeEqual(expectedBytes, receivedBytes);
}

export function verifyRobokassaReturnSignature(
  payload: Record<string, unknown>,
  password1: string,
  algorithm: RobokassaHashAlgorithm,
): boolean {
  const outSum = payload.OutSum;
  const invoiceId = payload.InvId ?? payload.InvID;
  const signature = payload.SignatureValue;
  if (
    typeof outSum !== "string"
    || typeof invoiceId !== "string"
    || typeof signature !== "string"
    || !/^\d+(?:\.\d{1,6})?$/.test(outSum)
    || !/^\d+$/.test(invoiceId)
    || !/^[\dA-Fa-f]+$/.test(signature)
  ) {
    return false;
  }
  const shopParameters = Object.fromEntries(
    Object.entries(payload)
      .filter(([key, value]) => /^Shp_[A-Za-z0-9_]+$/.test(key) && typeof value === "string")
      .map(([key, value]) => [key, value as string]),
  );
  const expected = digest(
    [outSum, invoiceId, password1, ...sortedShopParameters(shopParameters)].join(":"),
    algorithm,
  );
  const expectedBytes = Buffer.from(expected.toUpperCase(), "ascii");
  const receivedBytes = Buffer.from(signature.toUpperCase(), "ascii");
  return expectedBytes.length === receivedBytes.length
    && timingSafeEqual(expectedBytes, receivedBytes);
}

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function createRobokassaJwt(
  payload: Record<string, unknown>,
  secret: string,
  algorithm: "HS256" | "HS384" | "HS512" = "HS256",
): string {
  if (!secret) throw new Error("Robokassa JWT secret is required.");
  const header = base64UrlJson({ typ: "JWT", alg: algorithm });
  const body = base64UrlJson(payload);
  const signingInput = `${header}.${body}`;
  const digestAlgorithm = algorithm.toLowerCase().replace("hs", "sha");
  const signature = createHmac(digestAlgorithm, secret).update(signingInput).digest("base64url");
  return `${signingInput}.${signature}`;
}

export function createRobokassaRefundJwt(
  payload: Record<string, unknown>,
  password3: string,
): string {
  return createRobokassaJwt(payload, password3);
}

export function createRobokassaFiscalJwt(
  payload: Record<string, unknown>,
  merchantLogin: string,
  password1: string,
): string {
  return createRobokassaJwt(payload, `${merchantLogin}:${password1}`);
}

export function createRobokassaSecondReceiptRequest(
  payload: Record<string, unknown>,
  password1: string,
  algorithm: RobokassaHashAlgorithm,
): string {
  if (!password1) throw new Error("Robokassa Password #1 is required for receipt registration.");
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64").replace(/=+$/, "");
  const signature = createHash(hashAlgorithms[algorithm])
    .update(`${body}${password1}`, "utf8")
    .digest("base64")
    .replace(/=+$/, "");
  return `${body}.${signature}`;
}

export function buildRobokassaFinalReceiptPayload(input: {
  merchantId: string;
  id: string;
  originId: string;
  shopUrl: string;
  sno: string;
  items: Array<RobokassaReceiptItem>;
  email?: string;
  phone?: string;
}) {
  validateRobokassaFiscalSettings({ taxSystem: input.sno, tax: input.items[0]?.tax ?? "" });
  const shop = new URL(input.shopUrl);
  if (
    !input.merchantId.trim()
    || !/^\d+$/.test(input.id)
    || !/^\d+$/.test(input.originId)
    || input.id === input.originId
    || shop.protocol !== "https:"
    || !["altamo.store", "www.altamo.store"].includes(shop.hostname)
    || (!input.email && !input.phone)
    || input.items.length === 0
  ) {
    throw new Error("Robokassa final receipt data is incomplete or invalid.");
  }
  const items = input.items.map((item) => {
    const tax = item.tax || input.items[0].tax;
    if (
      !item.name.trim()
      || item.name.length > 128
      || !Number.isSafeInteger(item.quantity)
      || item.quantity < 1
      || !Number.isSafeInteger(item.sumRub)
      || item.sumRub <= 0
      || !receiptTaxRates.has(tax)
    ) {
      throw new Error("Robokassa final receipt item is invalid.");
    }
    return {
      name: item.name,
      quantity: item.quantity,
      sum: item.sumRub,
      tax,
      payment_method: "full_payment",
      payment_object: item.paymentObject,
    };
  });
  const total = items.reduce((sum, item) => sum + item.sum, 0);
  if (!Number.isSafeInteger(total) || total <= 0) {
    throw new Error("Robokassa final receipt total is invalid.");
  }
  return {
    merchantId: input.merchantId,
    id: input.id,
    originId: input.originId,
    operation: "sell",
    sno: input.sno,
    url: shop.origin,
    total,
    items,
    client: {
      ...(input.email ? { email: input.email } : {}),
      ...(input.phone ? { phone: input.phone } : {}),
    },
    payments: [{ type: 2, sum: total }],
  };
}

function xmlTagContent(xml: string, tagName: string): string | null {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = xml.match(new RegExp(`<(?:(?:[A-Za-z0-9_]+):)?${escaped}\\b[^>]*>([\\s\\S]*?)<\\/(?:(?:[A-Za-z0-9_]+):)?${escaped}>`, "i"));
  return match?.[1]?.replace(/<[^>]+>/g, "").trim() ?? null;
}

export function parseRobokassaOperationState(xml: string) {
  const resultXml = xml.match(/<(?:(?:[A-Za-z0-9_]+):)?Result\b[^>]*>([\s\S]*?)<\/(?:(?:[A-Za-z0-9_]+):)?Result>/i)?.[1];
  const stateXml = xml.match(/<(?:(?:[A-Za-z0-9_]+):)?State\b[^>]*>([\s\S]*?)<\/(?:(?:[A-Za-z0-9_]+):)?State>/i)?.[1];
  const resultCode = Number(resultXml ? xmlTagContent(resultXml, "Code") : NaN);
  if (!Number.isInteger(resultCode)) throw new Error("Robokassa returned an unreadable operation status.");
  if (resultCode !== 0) {
    const description = resultXml ? xmlTagContent(resultXml, "Description") : null;
    throw new Error(`Robokassa status request failed (${resultCode})${description ? `: ${description}` : ""}`);
  }
  const stateCodeRaw = stateXml ? xmlTagContent(stateXml, "Code") : null;
  const stateCode = stateCodeRaw === null ? null : Number(stateCodeRaw);
  const operationId = xmlTagContent(xml, "OpKey");
  return {
    resultCode,
    stateCode: Number.isInteger(stateCode) ? stateCode : null,
    operationId,
  };
}

export function robokassaOperationStatusFromCode(stateCode: number | null): RobokassaOperationStatus {
  switch (stateCode) {
    case 5: return "awaiting_payment";
    case 10: return "cancelled";
    case 20: return "held";
    case 50: return "settling";
    case 60: return "returned_to_buyer";
    case 80: return "security_review";
    case 100: return "succeeded";
    default: return "unknown";
  }
}

export function robokassaRefundStatusFromProviderLabel(label: string): "pending" | "succeeded" | "failed" {
  switch (label.toLowerCase()) {
    case "finished": return "succeeded";
    case "processing": return "pending";
    case "canceled":
    case "cancelled": return "failed";
    default: throw new Error("Robokassa returned an unknown refund status.");
  }
}

export function robokassaRefundAmountMatches(value: unknown, expectedRub: number): boolean {
  return typeof value === "number"
    && Number.isFinite(value)
    && Number.isSafeInteger(expectedRub)
    && expectedRub > 0
    && Math.abs(value - expectedRub) < 0.005;
}

export function isRobokassaResultAlreadyApplied(paymentStatus: string): boolean {
  return ["succeeded", "partially_refunded", "refunded"].includes(paymentStatus);
}

export async function getRobokassaOperationState(input: {
  merchantLogin: string;
  invoiceId: number;
  password2: string;
  hashAlgorithm: RobokassaHashAlgorithm;
  fetcher?: typeof fetch;
}) {
  const signature = digest(
    `${input.merchantLogin}:${input.invoiceId}:${input.password2}`,
    input.hashAlgorithm,
  );
  const url = new URL("https://auth.robokassa.ru/Merchant/WebService/Service.asmx/OpStateExt");
  url.searchParams.set("MerchantLogin", input.merchantLogin);
  url.searchParams.set("InvoiceID", String(input.invoiceId));
  url.searchParams.set("Signature", signature);
  const response = await (input.fetcher ?? fetch)(url, { method: "GET" });
  if (!response.ok) throw new Error(`Robokassa status endpoint returned HTTP ${response.status}.`);
  return parseRobokassaOperationState(await response.text());
}

export function rubleAmountFromRobokassa(value: string): number | null {
  if (!/^\d+(?:\.\d{1,6})?$/.test(value)) return null;
  const [rubles, fractional = ""] = value.split(".");
  if (/[1-9]/.test(fractional.slice(2))) return null;
  const amountKopecks = Number(rubles) * 100 + Number(fractional.slice(0, 2).padEnd(2, "0"));
  return Number.isSafeInteger(amountKopecks) && amountKopecks % 100 === 0
    ? amountKopecks / 100
    : null;
}
