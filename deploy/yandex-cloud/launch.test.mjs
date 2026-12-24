import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const dir = path.resolve("deploy/yandex-cloud");
const script = fs.readFileSync(path.join(dir, "launch.sh"), "utf8");
const pins = script.match(/PINS="([^"]+)"/)[1].split("\n").map((line) => line.split(" "));

test("pinned checksums match the reviewed files", () => {
  assert.equal(pins.length, 5);
  for (const [sum, name] of pins) {
    assert.equal(createHash("sha256").update(fs.readFileSync(path.join(dir, name))).digest("hex"), sum, name);
  }
});

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-launch-"));
  const app = path.join(root, "app/deploy/yandex-cloud");
  fs.mkdirSync(app, { recursive: true });
  for (const [, name] of pins) fs.copyFileSync(path.join(dir, name), path.join(app, name));
  return { root, app };
}
const run = (root, body) => spawnSync("bash", ["-c", `source "${dir}/launch.sh"\n${body}`], {
  encoding: "utf8",
  env: { PATH: process.env.PATH, APP_DIR: path.join(root, "app"), WORK: path.join(root, "work"),
    ENV_FILE: path.join(root, "env"), BUILD_ENV: path.join(root, "build.env"), STATUS_DIR: root },
});

test("a modified server file is never executed", () => {
  const { root, app } = sandbox();
  assert.equal(run(root, "stage").status, 0);
  fs.appendFileSync(path.join(app, "finish-setup.sh"), "\necho tampered\n");
  const result = run(root, "prepare");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /отличается от проверенного/);
  assert.doesNotMatch(result.stdout, /tampered/);
});

test("a failed opening leaves orders and checkout closed", () => {
  const { root } = sandbox();
  fs.writeFileSync(path.join(root, "env"), "KEEP=1\nALTAMO_ORDER_PROCESSING_APPROVED=false\n");
  fs.writeFileSync(path.join(root, "build.env"), "VITE_CANONICAL_HOST=altamo.store\n");
  fs.writeFileSync(path.join(root, "backup.json"), '{"offsiteVerifiedAt":"2026-01-01T00:00:00Z"}');
  const result = run(root, `
    stage() { mkdir -p "$WORK"; printf '#!/bin/sh\\n[ "$1" = off ]\\n' > "$WORK/go-live-robokassa.sh"; }
    signer_health() { return 0; }; systemctl() { :; }; runuser() { echo 0; }
    rebuild_storefront() { echo rebuilt; }
    open_shop <<< $'2026-12-24\\n2026-12-24\\nОТКРЫТЬ'`);
  assert.notEqual(result.status, 0);
  assert.equal(fs.readFileSync(path.join(root, "env"), "utf8"), "KEEP=1\nALTAMO_ORDER_PROCESSING_APPROVED=false\n");
  assert.equal(fs.readFileSync(path.join(root, "build.env"), "utf8"), "VITE_CANONICAL_HOST=altamo.store\n");
  assert.match(result.stdout, /rebuilt/);
});

test("launch script is valid bash", () => {
  execFileSync("bash", ["-n", path.join(dir, "launch.sh")]);
});
