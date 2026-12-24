#!/usr/bin/env node
// Fetches ONLY whitelisted values from two separately permissioned Lockbox
// secrets on the Russian VM using its short-lived metadata token (no static
// cloud keys on disk and no secret values in Replit).
//
// Security boundaries:
// - Runs from root-owned /usr/local/libexec/altamo/sync-lockbox-robokassa.mjs (outside Git-synced /opt/altamo).
// - Test passwords and separate mail/backup settings sync into /opt/altamo/.env (root:altamo 0640).
// - Live passwords sync ONLY into isolated /etc/altamo/robokassa-live.env (root:altamo 0640),
//   and ONLY when root-owned /etc/altamo/lockbox-live.conf explicitly sets ALTAMO_LOCKBOX_ROBOKASSA_LIVE_SECRET_ID.
// - Never prints secret values. Never enables live payments or PII collection.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ENV_FILE = process.env.ENV_FILE || "/opt/altamo/.env";
const LIVE_CONFIG_FILE = process.env.LIVE_CONFIG_FILE || "/etc/altamo/lockbox-live.conf";
const LIVE_ENV_FILE = process.env.LIVE_ENV_FILE || "/etc/altamo/robokassa-live.env";

const ALLOWED_TEST_KEYS = new Set([
  "ROBOKASSA_TEST_PASSWORD_1",
  "ROBOKASSA_TEST_PASSWORD_2",
]);

const ALLOWED_MAIL_BACKUP_KEYS = new Set([
  "ALTAMO_SMTP_PASSWORD",
  "ALTAMO_OFFSITE_BACKUP_PASSPHRASE",
  "ALTAMO_BACKUP_BUCKET",
]);

const ALLOWED_LIVE_KEYS = new Set([
  "ROBOKASSA_PASSWORD_1",
  "ROBOKASSA_PASSWORD_2",
  "ROBOKASSA_PASSWORD_3",
]);

function parseEnvFile(raw) {
  const map = new Map();
  for (const line of raw.split(/\r?\n/)) {
    const idx = line.indexOf("=");
    if (idx > 0 && !line.trimStart().startsWith("#")) {
      const k = line.slice(0, idx).trim();
      let v = line.slice(idx + 1).trim();
      if (v.startsWith('"') && v.endsWith('"')) {
        try {
          v = JSON.parse(v);
        } catch {
          // keep literal
        }
      }
      map.set(k, v);
    }
  }
  return map;
}

function formatEnvValue(val) {
  return /^[A-Za-z0-9._:/,@+-]*$/.test(val) ? val : JSON.stringify(val);
}

function applyUpdatesToEnv(raw, updates) {
  const lines = raw.split(/\r?\n/);
  const remaining = new Map(updates);
  const out = lines.map((line) => {
    const idx = line.indexOf("=");
    if (idx > 0 && !line.trimStart().startsWith("#")) {
      const key = line.slice(0, idx).trim();
      if (remaining.has(key)) {
        const val = remaining.get(key);
        remaining.delete(key);
        return `${key}=${formatEnvValue(val)}`;
      }
    }
    return line;
  });
  for (const [key, val] of remaining) {
    if (out.length > 0 && out[out.length - 1] !== "") out.push("");
    out.push(`${key}=${formatEnvValue(val)}`);
  }
  return out.join("\n").replace(/\n*$/, "\n");
}

async function getVmMetadataToken() {
  const resp = await fetch(
    "http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token",
    { headers: { "Metadata-Flavor": "Google" } },
  );
  if (!resp.ok) {
    throw new Error(`VM metadata token unavailable (HTTP ${resp.status}). Attach service account altamo-vm-lockbox to VM altamo-api.`);
  }
  const data = await resp.json();
  if (!data.access_token) throw new Error("VM metadata token response missing access_token.");
  return data.access_token;
}

async function fetchLockboxPayload(secretId, iamToken) {
  const resp = await fetch(
    `https://payload.lockbox.api.cloud.yandex.net/lockbox/v1/secrets/${encodeURIComponent(secretId)}/payload`,
    { headers: { Authorization: `Bearer ${iamToken}` } },
  );
  if (!resp.ok) {
    throw new Error(`Lockbox payload fetch failed (HTTP ${resp.status}). Verify role lockbox.payloadViewer on secret ${secretId}.`);
  }
  return await resp.json();
}

function writeAtomicEnvFile(targetFile, content, mode, groupOwner) {
  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  const tmpPath = path.join(path.dirname(targetFile), `.${path.basename(targetFile)}.lockbox.tmp.${process.pid}`);
  // "wx" refuses an existing file or a planted symlink at the temporary name.
  fs.rmSync(tmpPath, { force: true });
  fs.writeFileSync(tmpPath, content, { mode, flag: "wx" });
  fs.renameSync(tmpPath, targetFile);
  fs.chmodSync(targetFile, mode);
  if (groupOwner) {
    try {
      execFileSync("chown", [groupOwner, targetFile], { stdio: "ignore" });
    } catch {
      // non-fatal in unprivileged unit tests
    }
  }
}

async function syncSecretGroup({ label, secretId, targetFile, allowedKeys, mockFile, getToken, fileMode, owner }) {
  if (!secretId) {
    console.log(`[lockbox-sync:${label}] Secret ID not configured; skipping.`);
    return false;
  }

  const rawExisting = fs.existsSync(targetFile) ? fs.readFileSync(targetFile, "utf8") : "";
  const currentEnv = parseEnvFile(rawExisting);

  let payload;
  if (mockFile) {
    payload = JSON.parse(fs.readFileSync(mockFile, "utf8"));
  } else {
    const iamToken = await getToken();
    payload = await fetchLockboxPayload(secretId, iamToken);
  }

  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  const updates = new Map();
  const summary = [];

  for (const entry of entries) {
    const key = typeof entry?.key === "string" ? entry.key.trim() : "";
    if (!allowedKeys.has(key)) continue;
    const val = typeof entry?.textValue === "string" ? entry.textValue.trim() : "";
    if (!val) continue;
    summary.push(`${key}=set(${val.length})`);
    if (currentEnv.get(key) !== val) {
      updates.set(key, val);
    }
  }

  if (updates.size === 0) {
    console.log(`[lockbox-sync:${label}] No changes (${summary.join(", ") || "no whitelisted keys populated"}).`);
    return false;
  }

  const nextRaw = applyUpdatesToEnv(rawExisting, updates);
  writeAtomicEnvFile(targetFile, nextRaw, fileMode, owner);
  console.log(`[lockbox-sync:${label}] Updated ${updates.size} key(s) (${summary.join(", ")}).`);
  return true;
}

async function main() {
  if (!fs.existsSync(ENV_FILE)) {
    console.error(`[lockbox-sync] Env file not found: ${ENV_FILE}`);
    process.exit(1);
  }

  const currentEnv = parseEnvFile(fs.readFileSync(ENV_FILE, "utf8"));
  const testSecretId = (
    process.env.ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID ||
    currentEnv.get("ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID") ||
    ""
  ).trim();
  const mailBackupSecretId = (currentEnv.get("ALTAMO_LOCKBOX_MAIL_BACKUP_SECRET_ID") || "").trim();

  let liveSecretId = "";
  if (fs.existsSync(LIVE_CONFIG_FILE)) {
    const liveCfg = parseEnvFile(fs.readFileSync(LIVE_CONFIG_FILE, "utf8"));
    liveSecretId = (liveCfg.get("ALTAMO_LOCKBOX_ROBOKASSA_LIVE_SECRET_ID") || "").trim();
  }

  let cachedToken = null;
  const getToken = async () => {
    if (!cachedToken) cachedToken = await getVmMetadataToken();
    return cachedToken;
  };

  let testChanged = false;
  let liveChanged = false;
  testChanged = await syncSecretGroup({
    label: "test",
    secretId: testSecretId,
    targetFile: ENV_FILE,
    allowedKeys: ALLOWED_TEST_KEYS,
    mockFile: process.env.LOCKBOX_MOCK_PAYLOAD_FILE || "",
    getToken,
    fileMode: 0o640,
    owner: ENV_FILE === "/opt/altamo/.env" ? "root:altamo" : "",
  });
  const mailBackupChanged = await syncSecretGroup({
    label: "mail-backup",
    secretId: mailBackupSecretId,
    targetFile: ENV_FILE,
    allowedKeys: ALLOWED_MAIL_BACKUP_KEYS,
    mockFile: process.env.LOCKBOX_MOCK_MAIL_BACKUP_PAYLOAD_FILE || "",
    getToken,
    fileMode: 0o640,
    owner: ENV_FILE === "/opt/altamo/.env" ? "root:altamo" : "",
  });

  if (liveSecretId) {
    liveChanged = await syncSecretGroup({
      label: "live",
      secretId: liveSecretId,
      targetFile: LIVE_ENV_FILE,
      allowedKeys: ALLOWED_LIVE_KEYS,
      mockFile: process.env.LOCKBOX_MOCK_LIVE_PAYLOAD_FILE || "",
      getToken,
      fileMode: 0o640,
      owner: LIVE_ENV_FILE === "/etc/altamo/robokassa-live.env" ? "root:altamo-pay" : "",
    });
  }

  if (ENV_FILE === "/opt/altamo/.env" && process.env.LOCKBOX_SKIP_RESTART !== "true") {
    if (testChanged || mailBackupChanged) {
      execFileSync("systemctl", ["restart", "altamo-api"], { stdio: "inherit" });
    }
    if (liveChanged) {
      execFileSync("systemctl", ["restart", "altamo-robokassa-signer"], { stdio: "inherit" });
    }
  }
}

main().catch((err) => {
  console.error(`[lockbox-sync] ERROR: ${err.message}`);
  process.exit(1);
});
