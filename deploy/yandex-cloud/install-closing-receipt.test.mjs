import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import test from "node:test";

const file = (name) => fs.readFileSync(new URL(name, import.meta.url));
const sha = (name) => createHash("sha256").update(file(name)).digest("hex");
const script = file("install-closing-receipt.sh").toString();

test("the installer pins the reviewed signer and its own checksum is documented", () => {
  execFileSync("bash", ["-n", new URL("install-closing-receipt.sh", import.meta.url).pathname]);
  assert.match(script, new RegExp(`SIGNER_SHA256="${sha("robokassa-signer-v2.mjs")}"`));
  assert.ok(file("../../docs/robokassa-go-live.md").toString().includes(sha("install-closing-receipt.sh")));
});

test("the installer never touches payment, order, personal-data, mail or backup settings", () => {
  for (const word of ["LIVE_MODE_APPROVED", "TEST_MODE", "ENABLE_PII", "ORDER_PROCESSING", "SMTP", "BACKUP", "robokassa-live.env"]) {
    assert.equal(script.includes(word), false, word);
  }
});
