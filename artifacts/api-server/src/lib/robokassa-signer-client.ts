import http from "node:http";
import type { RobokassaHashAlgorithm } from "./robokassa";

export type RobokassaSignerHealth = {
  ok: boolean;
  liveConfigured: boolean;
  hasPassword1: boolean;
  hasPassword2: boolean;
  hasPassword3: boolean;
  /** Present once the signer signs closing receipts in the documented format. */
  receiptVersion?: number;
};

export function robokassaSignerSocketPath(): string | null {
  const socketPath = process.env.ROBOKASSA_SIGNER_SOCKET?.trim();
  return socketPath ? socketPath : null;
}

function requestSigner<T>(
  socketPath: string,
  method: "GET" | "POST",
  route: string,
  body?: Record<string, unknown>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        socketPath,
        path: route,
        method,
        headers: payload !== undefined
          ? {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Length": Buffer.byteLength(payload),
          }
          : {},
        timeout: 5000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let parsed: unknown = null;
          try {
            parsed = text ? JSON.parse(text) : null;
          } catch {
            // handled below
          }
          const statusCode = res.statusCode ?? 500;
          if (statusCode < 200 || statusCode >= 300) {
            const msg = parsed && typeof parsed === "object" && "error" in parsed
              ? String((parsed as { error?: unknown }).error)
              : `Robokassa signer returned HTTP ${statusCode}.`;
            reject(new Error(msg));
            return;
          }
          resolve(parsed as T);
        });
      },
    );
    req.on("timeout", () => {
      req.destroy(new Error("Robokassa signer timed out."));
    });
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

export async function getRobokassaSignerHealth(
  socketPath = robokassaSignerSocketPath(),
): Promise<RobokassaSignerHealth | null> {
  if (!socketPath) return null;
  try {
    return await requestSigner<RobokassaSignerHealth>(socketPath, "GET", "/health");
  } catch {
    return null;
  }
}

export async function signerSignPayment(
  socketPath: string,
  input: {
    merchantLogin: string;
    outSum: string;
    invoiceId: number;
    encodedReceipt: string;
    returnUrlParts?: string[];
    shopParameters?: Record<string, string>;
    hashAlgorithm: RobokassaHashAlgorithm;
  },
): Promise<string> {
  const result = await requestSigner<{ signature: string }>(socketPath, "POST", "/sign-payment", input);
  return result.signature;
}

export async function signerVerifyResult(
  socketPath: string,
  payload: Record<string, unknown>,
  hashAlgorithm: RobokassaHashAlgorithm,
): Promise<boolean> {
  const result = await requestSigner<{ valid: boolean }>(socketPath, "POST", "/verify-result", {
    payload,
    hashAlgorithm,
  });
  return result.valid === true;
}

export async function signerVerifyReturn(
  socketPath: string,
  payload: Record<string, unknown>,
  hashAlgorithm: RobokassaHashAlgorithm,
): Promise<boolean> {
  const result = await requestSigner<{ valid: boolean }>(socketPath, "POST", "/verify-return", {
    payload,
    hashAlgorithm,
  });
  return result.valid === true;
}

export async function signerSignOpState(
  socketPath: string,
  input: {
    merchantLogin: string;
    invoiceId: number;
    hashAlgorithm: RobokassaHashAlgorithm;
  },
): Promise<string> {
  const result = await requestSigner<{ signature: string }>(socketPath, "POST", "/sign-opstate", input);
  return result.signature;
}

export async function signerSignClosingReceipt(
  socketPath: string,
  payload: Record<string, unknown>,
): Promise<string> {
  const result = await requestSigner<{ body: string }>(socketPath, "POST", "/sign-closing-receipt", { payload });
  return result.body;
}

export async function signerSignReceiptStatus(
  socketPath: string,
  payload: { merchantId: string; id: string },
): Promise<string> {
  const result = await requestSigner<{ body: string }>(socketPath, "POST", "/sign-receipt-status", { payload });
  return result.body;
}

export async function signerSignFiscalJwt(
  socketPath: string,
  payload: Record<string, unknown>,
  merchantLogin: string,
): Promise<string> {
  const result = await requestSigner<{ jwt: string }>(socketPath, "POST", "/sign-fiscal-jwt", {
    payload,
    merchantLogin,
  });
  return result.jwt;
}

export async function signerSignRefundJwt(
  socketPath: string,
  payload: Record<string, unknown>,
): Promise<string> {
  const result = await requestSigner<{ jwt: string }>(socketPath, "POST", "/sign-refund-jwt", {
    payload,
  });
  return result.jwt;
}
