import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const SCRIPT = path.resolve("deploy/yandex-cloud/sync-lockbox-robokassa.mjs");

test("test sync writes only test keys and ignores live keys when live config is absent", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-lockbox-test-"));
  try {
    const envFile = path.join(dir, ".env");
    const liveConfig = path.join(dir, "lockbox-live.conf");
    const liveEnv = path.join(dir, "robokassa-live.env");
    const mockPayload = path.join(dir, "payload.json");

    fs.writeFileSync(envFile, "ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID=sec_test\n");
    fs.writeFileSync(
      mockPayload,
      JSON.stringify({
        entries: [
          { key: "ROBOKASSA_TEST_PASSWORD_1", textValue: "test_p1" },
          { key: "ROBOKASSA_TEST_PASSWORD_2", textValue: "test_p2" },
          { key: "ROBOKASSA_PASSWORD_1", textValue: "live_p1_must_not_leak" },
          { key: "ROBOKASSA_PASSWORD_2", textValue: "live_p2_must_not_leak" },
        ],
      }),
    );

    const out = execFileSync(process.execPath, [SCRIPT], {
      env: {
        ...process.env,
        ENV_FILE: envFile,
        LIVE_CONFIG_FILE: liveConfig,
        LIVE_ENV_FILE: liveEnv,
        LOCKBOX_MOCK_PAYLOAD_FILE: mockPayload,
        LOCKBOX_SKIP_RESTART: "true",
      },
      encoding: "utf8",
    });

    assert.doesNotMatch(out, /test_p1|live_p1/);
    const writtenEnv = fs.readFileSync(envFile, "utf8");
    assert.match(writtenEnv, /ROBOKASSA_TEST_PASSWORD_1=test_p1/);
    assert.match(writtenEnv, /ROBOKASSA_TEST_PASSWORD_2=test_p2/);
    assert.doesNotMatch(writtenEnv, /ROBOKASSA_PASSWORD_1/);
    assert.equal(fs.existsSync(liveEnv), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("live sync writes live keys only into isolated robokassa-live.env when live config exists", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-lockbox-live-"));
  try {
    const envFile = path.join(dir, ".env");
    const liveConfig = path.join(dir, "lockbox-live.conf");
    const liveEnv = path.join(dir, "robokassa-live.env");
    const mockTest = path.join(dir, "payload-test.json");
    const mockLive = path.join(dir, "payload-live.json");

    fs.writeFileSync(envFile, "ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID=sec_test\n");
    fs.writeFileSync(liveConfig, "ALTAMO_LOCKBOX_ROBOKASSA_LIVE_SECRET_ID=sec_live\n");
    fs.writeFileSync(mockTest, JSON.stringify({ entries: [{ key: "ROBOKASSA_TEST_PASSWORD_1", textValue: "t1" }] }));
    fs.writeFileSync(
      mockLive,
      JSON.stringify({
        entries: [
          { key: "ROBOKASSA_PASSWORD_1", textValue: "live_secret_one" },
          { key: "ROBOKASSA_PASSWORD_2", textValue: "live_secret_two" },
          { key: "DATABASE_URL", textValue: "must_be_ignored" },
        ],
      }),
    );

    const out = execFileSync(process.execPath, [SCRIPT], {
      env: {
        ...process.env,
        ENV_FILE: envFile,
        LIVE_CONFIG_FILE: liveConfig,
        LIVE_ENV_FILE: liveEnv,
        LOCKBOX_MOCK_PAYLOAD_FILE: mockTest,
        LOCKBOX_MOCK_LIVE_PAYLOAD_FILE: mockLive,
        LOCKBOX_SKIP_RESTART: "true",
      },
      encoding: "utf8",
    });

    assert.doesNotMatch(out, /live_secret_one|live_secret_two/);
    const writtenEnv = fs.readFileSync(envFile, "utf8");
    assert.doesNotMatch(writtenEnv, /ROBOKASSA_PASSWORD_1/);
    const writtenLive = fs.readFileSync(liveEnv, "utf8");
    assert.match(writtenLive, /ROBOKASSA_PASSWORD_1=live_secret_one/);
    assert.match(writtenLive, /ROBOKASSA_PASSWORD_2=live_secret_two/);
    assert.doesNotMatch(writtenLive, /DATABASE_URL/);
    assert.equal(fs.statSync(liveEnv).mode & 0o777, 0o640);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
