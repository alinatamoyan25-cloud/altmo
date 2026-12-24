import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const script = path.resolve("deploy/yandex-cloud/go-live-robokassa.sh");
const approved = [
  "ENABLE_PII_COLLECTION=true",
  "ALTAMO_PII_PROCESSING_APPROVED=true",
  "ALTAMO_ORDER_PROCESSING_APPROVED=true",
  "ALTAMO_PRIVACY_POLICY_VERSION=synthetic-1",
  "ALTAMO_OFFER_VERSION=synthetic-1",
  "ROBOKASSA_TEST_MODE=true",
  "ROBOKASSA_LIVE_MODE_APPROVED=false",
];

function run(mode, lines, readiness, input = "ВКЛЮЧИТЬ\n") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-go-live-"));
  const envFile = path.join(dir, ".env");
  fs.writeFileSync(envFile, `${lines.join("\n")}\n`);
  fs.writeFileSync(path.join(dir, "systemctl"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "curl"), `#!/bin/sh\necho '${JSON.stringify(readiness)}'\n`, { mode: 0o755 });
  const result = spawnSync("bash", [script, mode], {
    encoding: "utf8",
    input,
    env: { PATH: `${dir}:${process.env.PATH}`, ENV_FILE: envFile, ALTAMO_TEST: "1" },
  });
  const env = fs.readFileSync(envFile, "utf8");
  fs.rmSync(dir, { recursive: true, force: true });
  return { result, env };
}

const healthy = {
  robokassaSignerIsolated: true,
  robokassaFiscalSettingsReady: true,
  backupVerifiedAt: "2026-01-01",
  offsiteBackupVerifiedAt: "2026-01-01",
  robokassaConfigured: true,
  robokassaLivePaymentsEnabled: true,
  robokassaHashAlgorithm: "SHA256",
  robokassaTestMode: false,
};

test("live switch refuses to run without the separate data approvals", () => {
  const lines = approved.map((line) => line.replace("ENABLE_PII_COLLECTION=true", "ENABLE_PII_COLLECTION=false"));
  const { result, env } = run("on", lines, healthy);
  assert.equal(result.status, 1);
  assert.match(env, /ROBOKASSA_LIVE_MODE_APPROVED=false/);
});

test("live switch enables only after every check and the typed confirmation", () => {
  assert.equal(run("on", approved, healthy, "no\n").result.status, 1);
  const { result, env } = run("on", approved, healthy);
  assert.equal(result.status, 0, result.stderr);
  assert.match(env, /ROBOKASSA_TEST_MODE=false/);
  assert.match(env, /ROBOKASSA_LIVE_MODE_APPROVED=true/);
});

test("live switch restores previous settings when the server does not confirm live mode", () => {
  const { result, env } = run("on", approved, { ...healthy, robokassaConfigured: false });
  assert.equal(result.status, 1);
  assert.match(env, /ROBOKASSA_TEST_MODE=true/);
  assert.match(env, /ROBOKASSA_LIVE_MODE_APPROVED=false/);
});

test("off disables new payments and keeps the live signing mode", () => {
  const lines = ["ROBOKASSA_TEST_MODE=false", "ROBOKASSA_LIVE_MODE_APPROVED=true"];
  const { result, env } = run("off", lines, { robokassaLivePaymentsEnabled: false });
  assert.equal(result.status, 0, result.stderr);
  assert.match(env, /ROBOKASSA_TEST_MODE=false/);
  assert.match(env, /ROBOKASSA_LIVE_MODE_APPROVED=false/);
});
