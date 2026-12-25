import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const source = fs.readFileSync(new URL("./go.sh", import.meta.url), "utf8");
const start = source.indexOf("<<'PY'\n", source.indexOf("mail_login() {")) + "<<'PY'\n".length;
const check = source.slice(start, source.indexOf("\nPY\n", start));
const PASSWORD = "synthetic-value";

function run(mode, port = "465") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-go-mail-"));
  fs.writeFileSync(path.join(dir, "check.py"), check);
  fs.writeFileSync(path.join(dir, "mail.env"),
    `ALTAMO_SMTP_HOST="mail.hosting.reg.ru"\nALTAMO_SMTP_PORT=${port}\nALTAMO_SMTP_USER=info@altamo.store\nALTAMO_SMTP_PASSWORD=${PASSWORD}\n`);
  fs.writeFileSync(path.join(dir, "smtplib.py"), `
import os
class SMTP_SSL:
    def __init__(self, *a, **k):
        if os.environ["MODE"] == "offline": raise OSError("x")
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def ehlo(self): pass
    def docmd(self, *a): return (235 if os.environ["MODE"] == "ok" else 535, b"")
`);
  const status = path.join(dir, "status", "smtp.json");
  const result = spawnSync("python3", ["check.py", "mail.env", status], { cwd: dir, env: { ...process.env, MODE: mode }, encoding: "utf8" });
  const passed = fs.existsSync(status);
  fs.rmSync(dir, { recursive: true, force: true });
  assert.ok(!`${result.stdout}${result.stderr}`.includes(PASSWORD));
  return { code: result.status, out: result.stdout, passed };
}

test("launch mail check passes only after a real sign-in and names the failure", () => {
  assert.deepEqual([run("ok").code, run("ok").passed], [0, true]);
  for (const [mode, pattern, port] of [["rejected", /535/], ["offline", /этапе connect: OSError/], ["ok", /ALTAMO_SMTP_PORT/, "587"]]) {
    const result = run(mode, port);
    assert.equal(result.code, 1);
    assert.equal(result.passed, false);
    assert.match(result.out, pattern);
  }
});
