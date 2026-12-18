import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type RobokassaHashAlgorithm = "MD5" | "SHA1" | "SHA256" | "SHA384" | "SHA512";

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

export type RobokassaReceiptItem = {
  name: string;
  quantity: number;
  sumRub: number;
  paymentObject: "commodity" | "service";
  tax: string;
};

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
  if (!settings.taxSystem.trim() || !settings.tax.trim()) {
    throw new Error("Robokassa fiscal tax settings are required.");
  }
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
    return {
      name: item.name,
      quantity: item.quantity,
      sum: item.sumRub,
      payment_method: "full_payment",
      payment_object: item.paymentObject,
      tax: item.tax || settings.tax,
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
  shopParameters?: Record<string, string>;
}) {
  if (!Number.isSafeInteger(input.invoiceId) || input.invoiceId <= 0) {
    throw new Error("Robokassa invoice ID must be a positive integer.");
  }
  const outSum = formatRobokassaAmount(input.amountRub);
  const encodedReceipt = encodeURIComponent(input.receiptJson);
  const shopParameters = input.shopParameters ?? {};
  const signatureParts = [
    input.config.merchantLogin,
    outSum,
    String(input.invoiceId),
    encodedReceipt,
    input.config.password1,
    ...sortedShopParameters(shopParameters),
  ];
  const fields: Record<string, string> = {
    MerchantLogin: input.config.merchantLogin,
    OutSum: outSum,
    InvId: String(input.invoiceId),
    Description: input.description.slice(0, 100),
    Receipt: input.receiptJson,
    SignatureValue: digest(signatureParts.join(":"), input.config.hashAlgorithm),
  };
  if (input.email) fields.Email = input.email;
  if (input.config.testMode) fields.IsTest = "1";
  for (const [key, value] of Object.entries(shopParameters)) fields[key] = value;
  return {
    action: "https://auth.robokassa.ru/Merchant/Index.aspx",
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
    || !/^\d+(?:\.\d{1,2})?$/.test(outSum)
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
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const [rubles, kopecks = ""] = value.split(".");
  const amountKopecks = Number(rubles) * 100 + Number(kopecks.padEnd(2, "0"));
  return Number.isSafeInteger(amountKopecks) && amountKopecks % 100 === 0
    ? amountKopecks / 100
    : null;
}
