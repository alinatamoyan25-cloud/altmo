import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const setupSource = fs.readFileSync("deploy/yandex-cloud/finish-setup.sh", "utf8");
const heredocStart = `cat > "\${LIBEXEC}/mail-check.py" <<'PY'\n`;
const start = setupSource.indexOf(heredocStart);
const end = setupSource.indexOf("\nPY\n  sed -i", start);
assert.ok(start >= 0 && end > start, "SMTP check script must be embedded in finish-setup.sh");
const smtpCheck = setupSource
  .slice(start + heredocStart.length, end)
  .replaceAll("__MAILBOX__", "synthetic@example.invalid")
  .replaceAll("__MAILHOST__", "smtp.invalid");

const backupHeredocStart = `cat > "\${LIBEXEC}/backup.sh" <<'BACKUP'\n`;
const backupStart = setupSource.indexOf(backupHeredocStart);
const backupEnd = setupSource.indexOf("\nBACKUP\n", backupStart);
assert.ok(backupStart >= 0 && backupEnd > backupStart, "backup script must be embedded in finish-setup.sh");
const backupScript = setupSource.slice(backupStart + backupHeredocStart.length, backupEnd);
const hmacStart = backupScript.indexOf("hmac_file() {");
const hmacEnd = backupScript.indexOf("\n}", hmacStart) + 2;
assert.ok(hmacStart >= 0 && hmacEnd > hmacStart, "backup script must define its streaming HMAC helper");
const hmacHelper = backupScript.slice(hmacStart, hmacEnd);

function runSmtpCheck({ failLogin = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-smtp-auth-test-"));
  const statusPath = path.join(dir, "status", "smtp.json");
  const recordPath = path.join(dir, "login.json");
  fs.writeFileSync(path.join(dir, "mail-check.py"), smtpCheck);
  fs.writeFileSync(path.join(dir, "smtplib.py"), `
import json, os
class SMTP_SSL:
    def __init__(self, host, port, context, timeout):
        self.host, self.port, self.timeout = host, port, timeout
    def __enter__(self):
        return self
    def __exit__(self, *_):
        return False
    def login(self, user, password):
        with open(os.environ["SMTP_MOCK_RECORD"], "w") as record:
            json.dump({"user": user, "host": self.host, "port": self.port,
                       "passwordReceived": bool(password)}, record)
        if os.environ.get("SMTP_MOCK_FAIL") == "1":
            raise RuntimeError("synthetic authentication failure")
`);

  const result = spawnSync("python3", [path.join(dir, "mail-check.py")], {
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      PYTHONPATH: dir,
      SMTP_PW: "synthetic-not-a-real-password",
      SMTP_STATUS_FILE: statusPath,
      SMTP_MOCK_RECORD: recordPath,
      ...(failLogin ? { SMTP_MOCK_FAIL: "1" } : {}),
    },
  });
  const record = JSON.parse(fs.readFileSync(recordPath, "utf8"));
  const status = fs.existsSync(statusPath) ? JSON.parse(fs.readFileSync(statusPath, "utf8")) : null;
  fs.rmSync(dir, { recursive: true, force: true });
  return { result, record, status };
}

test("backup HMAC helper streams files without exposing its key in command arguments", () => {
  assert.doesNotMatch(backupScript, /openssl dgst[^\n]*-hmac/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-backup-hmac-test-"));
  const inputPath = path.join(dir, "synthetic-dump.bin");
  const helperPath = path.join(dir, "hmac-check.sh");
  const payload = Buffer.alloc(2 * 1024 * 1024 + 17, 0x41);
  fs.writeFileSync(inputPath, payload);
  fs.writeFileSync(helperPath, `#!/usr/bin/env bash\nset -euo pipefail\n${hmacHelper}\nhmac_file "$KEY" "$FILE"\n`, { mode: 0o700 });
  const key = "synthetic-local-only-hmac-key";
  const result = spawnSync("bash", [helperPath], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, KEY: key, FILE: inputPath },
  });
  const expected = createHmac("sha256", key).update(payload).digest("hex");
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), expected);
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, new RegExp(key));
});

test("Russian-server SMTP check authenticates over TLS without sending email", () => {
  assert.doesNotMatch(smtpCheck, /send_message|sendmail|IMAP4|EmailMessage/);
  const { result, record, status } = runSmtpCheck();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /no email was sent/i);
  assert.deepEqual(record, {
    user: "synthetic@example.invalid",
    host: "smtp.invalid",
    port: 465,
    passwordReceived: true,
  });
  assert.equal(typeof status.authenticatedAt, "string");
  assert.match(status.authenticatedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, /synthetic-not-a-real-password/);
});

test("SMTP authentication failure records no success and exposes no credential", () => {
  const { result, record, status } = runSmtpCheck({ failLogin: true });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /SMTP TLS login failed: RuntimeError/);
  assert.equal(record.passwordReceived, true);
  assert.equal(status, null);
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, /synthetic-not-a-real-password/);
});
