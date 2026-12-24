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
          { key: "ALTAMO_SMTP_PASSWORD", textValue: "must_be_in_mail_secret" },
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
    assert.doesNotMatch(writtenEnv, /ALTAMO_SMTP_PASSWORD/);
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

test("mail and backup settings sync, and a planted temporary link is not followed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-lockbox-mail-"));
  try {
    const envFile = path.join(dir, ".env");
    const mailEnv = path.join(dir, "mail.env");
    const backupEnv = path.join(dir, "backup.env");
    const testPayload = path.join(dir, "test-payload.json");
    const mailPayload = path.join(dir, "mail-payload.json");
    const victim = path.join(dir, "victim");
    fs.writeFileSync(victim, "untouched");
    fs.writeFileSync(
      envFile,
      "ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID=sec_test\nALTAMO_LOCKBOX_MAIL_BACKUP_SECRET_ID=sec_mail\nALTAMO_SMTP_PASSWORD=legacy-mail-secret\nALTAMO_SMTP_HOST=old.host\n",
    );
    fs.writeFileSync(testPayload, JSON.stringify({ entries: [
      { key: "ROBOKASSA_TEST_PASSWORD_1", textValue: "test-only" },
      { key: "ALTAMO_SMTP_PASSWORD", textValue: "wrong-secret-boundary" },
    ] }));
    fs.writeFileSync(mailPayload, JSON.stringify({ entries: [
      { key: "ALTAMO_SMTP_PASSWORD", textValue: 'p w"$1' },
      { key: "ALTAMO_BACKUP_BUCKET", textValue: "altamo-db-backups" },
      { key: "ALTAMO_OFFSITE_BACKUP_PASSPHRASE", textValue: "random-long-backup-passphrase" },
      { key: "ENABLE_PII_COLLECTION", textValue: "true" },
    ] }));
    // The child knows its own pid, so plant the link from a preload inside it.
    const preload = path.join(dir, "plant.cjs");
    fs.writeFileSync(preload, `require("node:fs").symlinkSync(${JSON.stringify(victim)}, ${JSON.stringify(path.join(dir, "..env.lockbox.tmp."))} + process.pid);`);
    const output = execFileSync(process.execPath, ["--require", preload, SCRIPT], {
      env: {
        ...process.env,
        ENV_FILE: envFile,
        MAIL_ENV_FILE: mailEnv,
        BACKUP_ENV_FILE: backupEnv,
        LIVE_CONFIG_FILE: path.join(dir, "none"),
        LOCKBOX_MOCK_PAYLOAD_FILE: testPayload,
        LOCKBOX_MOCK_MAIL_BACKUP_PAYLOAD_FILE: mailPayload,
        LOCKBOX_SKIP_RESTART: "true",
      },
      encoding: "utf8",
    });
    assert.doesNotMatch(output, /p w"\$1|wrong-secret-boundary|random-long-backup-passphrase|legacy-mail-secret/);
    const written = fs.readFileSync(envFile, "utf8");
    const writtenMail = fs.readFileSync(mailEnv, "utf8");
    const writtenBackup = fs.readFileSync(backupEnv, "utf8");
    assert.match(writtenMail, /ALTAMO_SMTP_PASSWORD="p w\\"\$1"/);
    assert.doesNotMatch(writtenMail, /ALTAMO_BACKUP_BUCKET|ALTAMO_OFFSITE_BACKUP_PASSPHRASE/);
    assert.match(writtenBackup, /ALTAMO_BACKUP_BUCKET=altamo-db-backups/);
    assert.match(writtenBackup, /ALTAMO_OFFSITE_BACKUP_PASSPHRASE=random-long-backup-passphrase/);
    assert.doesNotMatch(writtenBackup, /ALTAMO_SMTP_PASSWORD/);
    assert.match(written, /ROBOKASSA_TEST_PASSWORD_1=test-only/);
    assert.doesNotMatch(written, /ALTAMO_SMTP_PASSWORD|ALTAMO_SMTP_HOST|ALTAMO_BACKUP_BUCKET|ALTAMO_OFFSITE_BACKUP_PASSPHRASE|ENABLE_PII_COLLECTION/);
    assert.equal(fs.statSync(mailEnv).mode & 0o777, 0o640);
    assert.equal(fs.statSync(backupEnv).mode & 0o777, 0o600);
    assert.equal(fs.readFileSync(victim, "utf8"), "untouched");
    const repeated = execFileSync(process.execPath, ["--require", preload, SCRIPT], {
      env: {
        ...process.env,
        ENV_FILE: envFile,
        MAIL_ENV_FILE: mailEnv,
        BACKUP_ENV_FILE: backupEnv,
        LIVE_CONFIG_FILE: path.join(dir, "none"),
        LOCKBOX_MOCK_PAYLOAD_FILE: testPayload,
        LOCKBOX_MOCK_MAIL_BACKUP_PAYLOAD_FILE: mailPayload,
        LOCKBOX_SKIP_RESTART: "true",
      },
      encoding: "utf8",
    });
    assert.match(repeated, /No changes/);
    assert.equal(fs.readFileSync(envFile, "utf8"), written);
    assert.equal(fs.readFileSync(mailEnv, "utf8"), writtenMail);
    assert.equal(fs.readFileSync(backupEnv, "utf8"), writtenBackup);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("one Lockbox payload is fetched once and split between mail and root-only backup files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "altamo-lockbox-single-fetch-"));
  try {
    const envFile = path.join(dir, ".env");
    const mailEnv = path.join(dir, "mail.env");
    const backupEnv = path.join(dir, "backup.env");
    const callsFile = path.join(dir, "fetches.json");
    const preload = path.join(dir, "mock-fetch.cjs");
    fs.writeFileSync(
      envFile,
      "ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID=sec_test\nALTAMO_LOCKBOX_MAIL_BACKUP_SECRET_ID=sec_ops\n",
    );
    fs.writeFileSync(
      preload,
      `
const fs = require("node:fs");
const calls = [];
global.fetch = async (url) => {
  calls.push(String(url));
  if (String(url).includes("computeMetadata")) {
    return { ok: true, json: async () => ({ access_token: "fake-token" }) };
  }
  const isOps = String(url).includes("/secrets/sec_ops/");
  const entries = isOps
    ? [
        { key: "ALTAMO_SMTP_PASSWORD", textValue: "mail-only-value" },
        { key: "ALTAMO_BACKUP_BUCKET", textValue: "altamo-private-backups" },
        { key: "ALTAMO_OFFSITE_BACKUP_PASSPHRASE", textValue: "offsite-only-value" },
      ]
    : [{ key: "ROBOKASSA_TEST_PASSWORD_1", textValue: "sandbox-only-value" }];
  return { ok: true, json: async () => ({ entries }) };
};
process.on("exit", () => fs.writeFileSync(${JSON.stringify(callsFile)}, JSON.stringify(calls)));
`,
    );
    const output = execFileSync(process.execPath, ["--require", preload, SCRIPT], {
      env: {
        ...process.env,
        ENV_FILE: envFile,
        MAIL_ENV_FILE: mailEnv,
        BACKUP_ENV_FILE: backupEnv,
        LIVE_CONFIG_FILE: path.join(dir, "none"),
        LOCKBOX_SKIP_RESTART: "true",
      },
      encoding: "utf8",
    });
    const calls = JSON.parse(fs.readFileSync(callsFile, "utf8"));
    assert.equal(calls.filter((url) => url.includes("/secrets/sec_ops/")).length, 1);
    assert.equal(calls.filter((url) => url.includes("/secrets/sec_test/")).length, 1);
    assert.doesNotMatch(output, /mail-only-value|offsite-only-value|sandbox-only-value/);
    assert.match(fs.readFileSync(mailEnv, "utf8"), /ALTAMO_SMTP_PASSWORD=mail-only-value/);
    assert.doesNotMatch(fs.readFileSync(mailEnv, "utf8"), /OFFSITE_BACKUP|BACKUP_BUCKET/);
    assert.match(fs.readFileSync(backupEnv, "utf8"), /ALTAMO_OFFSITE_BACKUP_PASSPHRASE=offsite-only-value/);
    assert.doesNotMatch(fs.readFileSync(backupEnv, "utf8"), /SMTP_PASSWORD/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
