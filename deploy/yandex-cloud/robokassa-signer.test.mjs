import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createSignerServer } from "./robokassa-signer.mjs";

function requestUnix(socketPath, method, route, body) {
  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        socketPath,
        path: route,
        method,
        headers: payload !== undefined
          ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({ status: res.statusCode, text, json: JSON.parse(text) });
        });
      },
    );
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

test("isolated robokassa-signer signs/verifies accurately and never leaks secrets", async () => {
  const prevEnv = {
    ROBOKASSA_PASSWORD_1: process.env.ROBOKASSA_PASSWORD_1,
    ROBOKASSA_PASSWORD_2: process.env.ROBOKASSA_PASSWORD_2,
    ROBOKASSA_PASSWORD_3: process.env.ROBOKASSA_PASSWORD_3,
  };
  const secret1 = "LiveSecretOne_998877";
  const secret2 = "LiveSecretTwo_665544";
  const secret3 = "LiveSecretThree_332211";
  process.env.ROBOKASSA_PASSWORD_1 = secret1;
  process.env.ROBOKASSA_PASSWORD_2 = secret2;
  process.env.ROBOKASSA_PASSWORD_3 = secret3;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-signer-test-"));
  const socketPath = path.join(tmpDir, "signer.sock");
  const server = createSignerServer();

  await new Promise((resolve) => server.listen(socketPath, resolve));
  try {
    const health = await requestUnix(socketPath, "GET", "/health");
    assert.equal(health.status, 200);
    assert.deepEqual(health.json, {
      ok: true,
      liveConfigured: true,
      hasPassword1: true,
      hasPassword2: true,
      hasPassword3: true,
    });
    for (const s of [secret1, secret2, secret3]) {
      assert.equal(health.text.includes(s), false);
    }

    const receiptJson = JSON.stringify({ sno: "usn_income", items: [] });
    const encodedReceipt = encodeURIComponent(receiptJson);
    const signRes = await requestUnix(socketPath, "POST", "/sign-payment", {
      merchantLogin: "altamo",
      outSum: "5990.00",
      invoiceId: 1001,
      encodedReceipt,
      hashAlgorithm: "SHA256",
    });
    assert.equal(signRes.status, 200);
    const expectedPaySig = crypto
      .createHash("sha256")
      .update(`altamo:5990.00:1001:${encodedReceipt}:${secret1}`, "utf8")
      .digest("hex")
      .toUpperCase();
    assert.equal(signRes.json.signature, expectedPaySig);
    assert.equal(signRes.text.includes(secret1), false);

    const validResultSig = crypto
      .createHash("sha256")
      .update(`5990.00:1001:${secret2}`, "utf8")
      .digest("hex")
      .toUpperCase();
    const verifyOk = await requestUnix(socketPath, "POST", "/verify-result", {
      payload: { OutSum: "5990.00", InvId: "1001", SignatureValue: validResultSig },
      hashAlgorithm: "SHA256",
    });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.json.valid, true);

    const verifyBad = await requestUnix(socketPath, "POST", "/verify-result", {
      payload: { OutSum: "5990.00", InvId: "1001", SignatureValue: "0000" },
      hashAlgorithm: "SHA256",
    });
    assert.equal(verifyBad.status, 200);
    assert.equal(verifyBad.json.valid, false);

    const validReturnSig = crypto
      .createHash("sha256")
      .update(`5990.00:1001:${secret1}`, "utf8")
      .digest("hex")
      .toUpperCase();
    const verifyRet = await requestUnix(socketPath, "POST", "/verify-return", {
      payload: { OutSum: "5990.00", InvID: "1001", SignatureValue: validReturnSig },
      hashAlgorithm: "SHA256",
    });
    assert.equal(verifyRet.status, 200);
    assert.equal(verifyRet.json.valid, true);

    const opState = await requestUnix(socketPath, "POST", "/sign-opstate", {
      merchantLogin: "altamo",
      invoiceId: 1001,
      hashAlgorithm: "SHA256",
    });
    assert.equal(opState.status, 200);
    assert.equal(
      opState.json.signature,
      crypto.createHash("sha256").update(`altamo:1001:${secret2}`, "utf8").digest("hex").toUpperCase(),
    );

    const fiscalJwt = await requestUnix(socketPath, "POST", "/sign-fiscal-jwt", {
      merchantLogin: "altamo",
      payload: { ShopLocator: { Identifier: "shop-1" } },
    });
    assert.equal(fiscalJwt.status, 200);
    assert.equal(fiscalJwt.json.jwt.split(".").length, 3);
    assert.equal(fiscalJwt.text.includes(secret1), false);

    const refundJwt = await requestUnix(socketPath, "POST", "/sign-refund-jwt", {
      payload: { OpKey: "op-123" },
    });
    assert.equal(refundJwt.status, 200);
    assert.equal(refundJwt.json.jwt.split(".").length, 3);
    assert.equal(refundJwt.text.includes(secret3), false);

    const secondReceipt = await requestUnix(socketPath, "POST", "/sign-second-receipt", {
      payload: { merchantId: "m1", id: "2" },
      hashAlgorithm: "SHA256",
    });
    assert.equal(secondReceipt.status, 200);
    assert.equal(secondReceipt.json.body.split(".").length, 2);
    assert.equal(secondReceipt.text.includes(secret1), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("isolated robokassa-signer returns 503 when live passwords are not populated", async () => {
  const prev1 = process.env.ROBOKASSA_PASSWORD_1;
  const prev2 = process.env.ROBOKASSA_PASSWORD_2;
  const prev3 = process.env.ROBOKASSA_PASSWORD_3;
  delete process.env.ROBOKASSA_PASSWORD_1;
  delete process.env.ROBOKASSA_PASSWORD_2;
  delete process.env.ROBOKASSA_PASSWORD_3;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-signer-empty-"));
  const socketPath = path.join(tmpDir, "signer.sock");
  const server = createSignerServer();
  await new Promise((resolve) => server.listen(socketPath, resolve));
  try {
    const health = await requestUnix(socketPath, "GET", "/health");
    assert.equal(health.status, 200);
    assert.equal(health.json.liveConfigured, false);

    const signRes = await requestUnix(socketPath, "POST", "/sign-payment", {
      merchantLogin: "altamo",
      outSum: "100.00",
      invoiceId: 1,
      encodedReceipt: "%7B%7D",
    });
    assert.equal(signRes.status, 503);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prev1 !== undefined) process.env.ROBOKASSA_PASSWORD_1 = prev1;
    if (prev2 !== undefined) process.env.ROBOKASSA_PASSWORD_2 = prev2;
    if (prev3 !== undefined) process.env.ROBOKASSA_PASSWORD_3 = prev3;
  }
});

test("isolated robokassa-signer defaults to SHA256 when no algorithm is configured", async () => {
  const previous = {
    password1: process.env.ROBOKASSA_PASSWORD_1,
    algorithm: process.env.ROBOKASSA_HASH_ALGORITHM,
  };
  process.env.ROBOKASSA_PASSWORD_1 = "synthetic-signer-test-secret";
  delete process.env.ROBOKASSA_HASH_ALGORITHM;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-signer-sha256-"));
  const socketPath = path.join(tmpDir, "signer.sock");
  const server = createSignerServer();
  await new Promise((resolve) => server.listen(socketPath, resolve));
  try {
    const encodedReceipt = "%7B%7D";
    const result = await requestUnix(socketPath, "POST", "/sign-payment", {
      merchantLogin: "altamo",
      outSum: "100.00",
      invoiceId: 123,
      encodedReceipt,
    });
    assert.equal(result.status, 200);
    assert.equal(
      result.json.signature,
      crypto.createHash("sha256")
        .update(`altamo:100.00:123:${encodedReceipt}:synthetic-signer-test-secret`, "utf8")
        .digest("hex")
        .toUpperCase(),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (previous.password1 === undefined) delete process.env.ROBOKASSA_PASSWORD_1;
    else process.env.ROBOKASSA_PASSWORD_1 = previous.password1;
    if (previous.algorithm === undefined) delete process.env.ROBOKASSA_HASH_ALGORITHM;
    else process.env.ROBOKASSA_HASH_ALGORITHM = previous.algorithm;
  }
});
