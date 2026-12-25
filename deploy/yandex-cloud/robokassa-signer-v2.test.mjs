import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createSignerServer } from "./robokassa-signer-v2.mjs";

function call(socketPath, method, route, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath, path: route, method }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString();
        resolve({ status: res.statusCode, text, json: JSON.parse(text) });
      });
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test("the documented example encodes the signature as base64 of the hex digest", () => {
  const example = "MzAwMTU4NjIwMTE0M2RhNDIzMjg5NmM0NDI0NGJkYmI";
  assert.match(Buffer.from(example, "base64").toString(), /^[0-9a-f]{32}$/);
});

test("signer v2 signs only the closing receipt and its status request", async () => {
  process.env.ROBOKASSA_PASSWORD_1 = "synthetic-password-one";
  process.env.ROBOKASSA_PASSWORD_2 = "synthetic-password-two";
  delete process.env.ROBOKASSA_MERCHANT_LOGIN;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "signer-v2-"));
  const socket = path.join(dir, "s.sock");
  const server = createSignerServer();
  await new Promise((resolve) => server.listen(socket, resolve));
  const receipt = {
    merchantId: "altamo", id: "921", originId: "920", operation: "sell", sno: "usn_income",
    url: "https://altamo.store", total: 100,
    items: [{ name: "Товар", quantity: 1, sum: 100, tax: "none", payment_method: "full_payment", payment_object: "commodity" }],
    client: { email: "buyer@example.test" }, payments: [{ type: 2, sum: 100 }],
  };
  try {
    const health = await call(socket, "GET", "/health");
    assert.equal(health.json.receiptVersion, 2);

    for (const [route, payload] of [["/sign-closing-receipt", receipt], ["/sign-receipt-status", { merchantId: "altamo", id: "921" }]]) {
      const signed = await call(socket, "POST", route, { payload });
      assert.equal(signed.status, 200);
      const [encoded, signature] = signed.json.body.split(".");
      assert.equal(signed.json.body.includes("="), false);
      assert.deepEqual(JSON.parse(Buffer.from(encoded, "base64").toString()), payload);
      assert.equal(
        Buffer.from(signature, "base64").toString(),
        createHash("sha256").update(`${encoded}synthetic-password-one`).digest("hex"),
      );
      assert.equal(signed.text.includes("synthetic-password"), false);
    }

    const variants = [
      { ...receipt, operation: "sell_refund" },
      { ...receipt, merchantId: "other" },
      { ...receipt, id: "920" },
      { ...receipt, total: 99 },
      { ...receipt, payments: [{ type: 1, sum: 100 }] },
      { ...receipt, url: "https://example.test" },
      { ...receipt, extra: 1 },
      { ...receipt, items: [{ ...receipt.items[0], payment_method: "full_prepayment" }] },
      { ...receipt, items: [{ ...receipt.items[0], tax: "vat20" }] },
      "altamo:1.00:1",
    ];
    for (const payload of variants) {
      assert.equal((await call(socket, "POST", "/sign-closing-receipt", { payload })).status, 400);
    }
    assert.equal((await call(socket, "POST", "/sign-receipt-status", { payload: receipt })).status, 400);
    assert.equal((await call(socket, "POST", "/sign-second-receipt", { payload: receipt })).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
