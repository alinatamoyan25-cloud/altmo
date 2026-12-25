#!/usr/bin/env node
// Isolated Robokassa live-secret signing daemon for the Russian Yandex Cloud VM.
//
// Security boundaries:
// - Installed in immutable /usr/local/libexec/altamo/robokassa-signer.mjs (root:root 0750),
//   completely outside Git-synced /opt/altamo.
// - Runs as dedicated system user `altamo-pay` (NOT `altamo`, NOT `altamo-deploy`, NOT `root`).
// - Only `altamo-pay` can read /etc/altamo/robokassa-live.env (root:altamo-pay 0640).
// - Listens ONLY on local Unix domain socket /run/altamo-pay/signer.sock (altamo-pay:altamo 0660).
// - Exposes ONLY narrow cryptographic signing/verification endpoints and NEVER returns raw passwords.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const SOCKET_PATH = process.env.ROBOKASSA_SIGNER_SOCKET || "/run/altamo-pay/signer.sock";
const MAX_BODY_BYTES = 64 * 1024;

const HASH_ALGORITHMS = {
  MD5: "md5",
  SHA1: "sha1",
  SHA256: "sha256",
  SHA384: "sha384",
  SHA512: "sha512",
};

function getPassword(name) {
  const value = process.env[name];
  return typeof value === "string" && value.length > 0 ? value : "";
}

function getAlgorithm(raw) {
  const alg = String(raw || process.env.ROBOKASSA_HASH_ALGORITHM || "SHA256").toUpperCase();
  if (!HASH_ALGORITHMS[alg]) {
    throw new Error("Unsupported hash algorithm.");
  }
  return alg;
}

function digestHexUpper(value, algorithm) {
  return createHash(HASH_ALGORITHMS[algorithm]).update(value, "utf8").digest("hex").toUpperCase();
}

function sortedShopParameters(parameters = {}) {
  if (!parameters || typeof parameters !== "object" || Array.isArray(parameters)) {
    throw new Error("Invalid shopParameters.");
  }
  return Object.entries(parameters)
    .map(([key, value]) => {
      if (!/^Shp_[A-Za-z0-9_]+$/.test(key)) {
        throw new Error(`Invalid Robokassa custom parameter: ${key}`);
      }
      return [key, String(value)];
    })
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`);
}

function base64UrlJson(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function createJwt(payload, secret, algorithm = "HS256") {
  if (!secret) throw new Error("JWT secret is not configured.");
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Invalid JWT payload.");
  }
  const allowed = { HS256: "sha256", HS384: "sha384", HS512: "sha512" };
  const digestAlg = allowed[algorithm];
  if (!digestAlg) throw new Error("Unsupported JWT algorithm.");
  const header = base64UrlJson({ typ: "JWT", alg: algorithm });
  const body = base64UrlJson(payload);
  const signingInput = `${header}.${body}`;
  const sig = createHmac(digestAlg, secret).update(signingInput).digest("base64url");
  return `${signingInput}.${sig}`;
}

function verifySignaturePayload(payload, password, algorithm, allowInvIDAlias) {
  if (!password) throw new Error("Required Robokassa password is not configured.");
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  const outSum = payload.OutSum;
  const invoiceId = allowInvIDAlias ? (payload.InvId ?? payload.InvID) : payload.InvId;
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
      .filter(([key, value]) => /^Shp_[A-Za-z0-9_]+$/.test(key) && typeof value === "string"),
  );
  const expected = digestHexUpper(
    [outSum, invoiceId, password, ...sortedShopParameters(shopParameters)].join(":"),
    algorithm,
  );
  const expectedBytes = Buffer.from(expected, "ascii");
  const receivedBytes = Buffer.from(signature.toUpperCase(), "ascii");
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes);
}

const RECEIPT_ID = /^[1-9]\d{0,18}$/;

function hasExactKeys(value, keys) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).sort().join() === [...keys].sort().join();
}

function isOwnShop(merchantId) {
  return merchantId === (process.env.ROBOKASSA_MERCHANT_LOGIN || "altamo");
}

function receiptStatus(value) {
  if (!hasExactKeys(value, ["merchantId", "id"]) || !isOwnShop(value.merchantId)) return null;
  if (typeof value.id !== "string" || !RECEIPT_ID.test(value.id)) return null;
  return { merchantId: value.merchantId, id: value.id };
}

function rubles(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 99_999_999;
}

function closingReceipt(value) {
  const keys = ["merchantId", "id", "originId", "operation", "sno", "url", "total", "items", "client", "payments"];
  if (!hasExactKeys(value, keys) || !isOwnShop(value.merchantId)) return null;
  const { id, originId, total, items, client, payments } = value;
  if (
    typeof id !== "string" || typeof originId !== "string"
    || !RECEIPT_ID.test(id) || !RECEIPT_ID.test(originId) || id === originId
    || value.operation !== "sell" || value.sno !== "usn_income" || value.url !== "https://altamo.store"
    || !Array.isArray(items) || items.length < 1 || items.length > 100 || !rubles(total)
  ) return null;
  const cleanItems = [];
  for (const item of items) {
    if (
      !hasExactKeys(item, ["name", "quantity", "sum", "tax", "payment_method", "payment_object"])
      || typeof item.name !== "string" || !item.name.trim() || item.name.length > 128
      || !rubles(item.quantity) || !rubles(item.sum)
      || item.tax !== "none" || item.payment_method !== "full_payment"
      || (item.payment_object !== "commodity" && item.payment_object !== "service")
    ) return null;
    const { name, quantity, sum, tax, payment_method, payment_object } = item;
    cleanItems.push({ name, quantity, sum, tax, payment_method, payment_object });
  }
  if (cleanItems.reduce((sum, item) => sum + item.sum, 0) !== total) return null;
  const contact = hasExactKeys(client, ["email"]) ? "email" : hasExactKeys(client, ["phone"]) ? "phone" : null;
  if (!contact || typeof client[contact] !== "string" || !client[contact] || client[contact].length > 254) return null;
  if (
    !Array.isArray(payments) || payments.length !== 1 || !hasExactKeys(payments[0], ["type", "sum"])
    || payments[0].type !== 2 || payments[0].sum !== total
  ) return null;
  return {
    merchantId: value.merchantId, id, originId, operation: "sell", sno: "usn_income",
    url: "https://altamo.store", total, items: cleanItems,
    client: { [contact]: client[contact] }, payments: [{ type: 2, sum: total }],
  };
}

/** base64(JSON) + "." + base64(hex SHA256(body + Password#1)), both without "=". */
function signReceiptBody(payload, password1) {
  const unpadded = (text) => Buffer.from(text, "utf8").toString("base64").replace(/=+$/, "");
  const encoded = unpadded(JSON.stringify(payload));
  const hex = createHash("sha256").update(`${encoded}${password1}`, "utf8").digest("hex");
  return `${encoded}.${unpadded(hex)}`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Request body too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

export function createSignerServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://localhost");
      if (req.method === "GET" && url.pathname === "/health") {
        const hasPassword1 = Boolean(getPassword("ROBOKASSA_PASSWORD_1"));
        const hasPassword2 = Boolean(getPassword("ROBOKASSA_PASSWORD_2"));
        const hasPassword3 = Boolean(getPassword("ROBOKASSA_PASSWORD_3"));
        sendJson(res, 200, {
          ok: true,
          liveConfigured: hasPassword1 && hasPassword2,
          hasPassword1,
          hasPassword2,
          hasPassword3,
          receiptVersion: 2,
        });
        return;
      }

      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const body = await readJsonBody(req);

      if (url.pathname === "/sign-payment") {
        const password1 = getPassword("ROBOKASSA_PASSWORD_1");
        if (!password1) {
          sendJson(res, 503, { error: "ROBOKASSA_PASSWORD_1 is not configured." });
          return;
        }
        const merchantLogin = String(body.merchantLogin || "").trim();
        const outSum = String(body.outSum || "");
        const invoiceId = String(body.invoiceId || "");
        const encodedReceipt = String(body.encodedReceipt || "");
        const returnUrlParts = Array.isArray(body.returnUrlParts)
          ? body.returnUrlParts.map(String)
          : [];
        const algorithm = getAlgorithm(body.hashAlgorithm);
        if (
          !merchantLogin
          || !/^\d+(?:\.\d{1,2})?$/.test(outSum)
          || !/^\d+$/.test(invoiceId)
          || !encodedReceipt
        ) {
          sendJson(res, 400, { error: "Invalid payment signing parameters." });
          return;
        }
        const parts = [
          merchantLogin,
          outSum,
          invoiceId,
          encodedReceipt,
          ...returnUrlParts,
          password1,
          ...sortedShopParameters(body.shopParameters || {}),
        ];
        sendJson(res, 200, { signature: digestHexUpper(parts.join(":"), algorithm) });
        return;
      }

      if (url.pathname === "/verify-result") {
        const password2 = getPassword("ROBOKASSA_PASSWORD_2");
        if (!password2) {
          sendJson(res, 503, { error: "ROBOKASSA_PASSWORD_2 is not configured." });
          return;
        }
        const algorithm = getAlgorithm(body.hashAlgorithm);
        const valid = verifySignaturePayload(body.payload, password2, algorithm, false);
        sendJson(res, 200, { valid });
        return;
      }

      if (url.pathname === "/verify-return") {
        const password1 = getPassword("ROBOKASSA_PASSWORD_1");
        if (!password1) {
          sendJson(res, 503, { error: "ROBOKASSA_PASSWORD_1 is not configured." });
          return;
        }
        const algorithm = getAlgorithm(body.hashAlgorithm);
        const valid = verifySignaturePayload(body.payload, password1, algorithm, true);
        sendJson(res, 200, { valid });
        return;
      }

      if (url.pathname === "/sign-opstate") {
        const password2 = getPassword("ROBOKASSA_PASSWORD_2");
        if (!password2) {
          sendJson(res, 503, { error: "ROBOKASSA_PASSWORD_2 is not configured." });
          return;
        }
        const merchantLogin = String(body.merchantLogin || "").trim();
        const invoiceId = String(body.invoiceId || "");
        const algorithm = getAlgorithm(body.hashAlgorithm);
        if (!merchantLogin || !/^\d+$/.test(invoiceId)) {
          sendJson(res, 400, { error: "Invalid OpState parameters." });
          return;
        }
        sendJson(res, 200, {
          signature: digestHexUpper(`${merchantLogin}:${invoiceId}:${password2}`, algorithm),
        });
        return;
      }

      // Closing receipt: only the two documented shapes, rebuilt field by field.
      if (url.pathname === "/sign-closing-receipt" || url.pathname === "/sign-receipt-status") {
        const password1 = getPassword("ROBOKASSA_PASSWORD_1");
        if (!password1) {
          sendJson(res, 503, { error: "ROBOKASSA_PASSWORD_1 is not configured." });
          return;
        }
        const payload = url.pathname === "/sign-closing-receipt"
          ? closingReceipt(body.payload)
          : receiptStatus(body.payload);
        if (!payload) {
          sendJson(res, 400, { error: "Invalid receipt payload." });
          return;
        }
        sendJson(res, 200, { body: signReceiptBody(payload, password1) });
        return;
      }

      if (url.pathname === "/sign-fiscal-jwt") {
        const password1 = getPassword("ROBOKASSA_PASSWORD_1");
        if (!password1) {
          sendJson(res, 503, { error: "ROBOKASSA_PASSWORD_1 is not configured." });
          return;
        }
        const merchantLogin = String(body.merchantLogin || "").trim();
        if (!merchantLogin) {
          sendJson(res, 400, { error: "merchantLogin is required." });
          return;
        }
        const jwt = createJwt(body.payload, `${merchantLogin}:${password1}`);
        sendJson(res, 200, { jwt });
        return;
      }

      if (url.pathname === "/sign-refund-jwt") {
        const password3 = getPassword("ROBOKASSA_PASSWORD_3");
        if (!password3) {
          sendJson(res, 503, { error: "ROBOKASSA_PASSWORD_3 is not configured." });
          return;
        }
        const jwt = createJwt(body.payload, password3);
        sendJson(res, 200, { jwt });
        return;
      }

      sendJson(res, 404, { error: "Not found." });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : "Signer request failed." });
    }
  });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  const socketDir = path.dirname(SOCKET_PATH);
  fs.mkdirSync(socketDir, { recursive: true, mode: 0o750 });
  if (fs.existsSync(SOCKET_PATH)) {
    fs.unlinkSync(SOCKET_PATH);
  }
  const server = createSignerServer();
  server.listen(SOCKET_PATH, () => {
    fs.chmodSync(SOCKET_PATH, 0o660);
    console.log(`[robokassa-signer] Listening on Unix socket ${SOCKET_PATH}`);
  });
  const shutdown = () => {
    server.close(() => {
      try {
        if (fs.existsSync(SOCKET_PATH)) fs.unlinkSync(SOCKET_PATH);
      } catch {
        // ignore
      }
      process.exit(0);
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
