#!/usr/bin/env node
// Fetches ONLY whitelisted Robokassa password keys from Yandex Lockbox on the
// Russian Yandex Cloud VM using the VM's attached least-privilege service account
// metadata token (zero static cloud keys stored on disk, zero secrets in Replit).
//
// Never prints secret values. Never enables live payments or PII collection.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ENV_FILE = process.env.ENV_FILE || "/opt/altamo/.env";
// Strictly TEST passwords only until separate live-payment approval and deploy-path hardening.
const ALLOWED_KEYS = new Set([
  "ROBOKASSA_TEST_PASSWORD_1",
  "ROBOKASSA_TEST_PASSWORD_2",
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

async function main() {
  if (!fs.existsSync(ENV_FILE)) {
    console.error(`[lockbox-sync] Env file not found: ${ENV_FILE}`);
    process.exit(1);
  }

  const rawEnv = fs.readFileSync(ENV_FILE, "utf8");
  const currentEnv = parseEnvFile(rawEnv);
  const secretId = (
    process.env.ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID ||
    currentEnv.get("ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID") ||
    ""
  ).trim();

  if (!secretId) {
    console.log("[lockbox-sync] ALTAMO_LOCKBOX_ROBOKASSA_TEST_SECRET_ID is not configured yet; skipping.");
    return;
  }

  let payload;
  if (process.env.LOCKBOX_MOCK_PAYLOAD_FILE) {
    payload = JSON.parse(fs.readFileSync(process.env.LOCKBOX_MOCK_PAYLOAD_FILE, "utf8"));
  } else {
    const iamToken = await getVmMetadataToken();
    payload = await fetchLockboxPayload(secretId, iamToken);
  }

  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  const updates = new Map();
  const summary = [];

  for (const entry of entries) {
    const key = typeof entry?.key === "string" ? entry.key.trim() : "";
    if (!ALLOWED_KEYS.has(key)) continue;
    const val = typeof entry?.textValue === "string" ? entry.textValue.trim() : "";
    if (!val) continue;
    summary.push(`${key}=set(${val.length})`);
    if (currentEnv.get(key) !== val) {
      updates.set(key, val);
    }
  }

  if (updates.size === 0) {
    console.log(`[lockbox-sync] No changes (${summary.join(", ") || "no whitelisted keys populated"}).`);
    return;
  }

  const nextRaw = applyUpdatesToEnv(rawEnv, updates);
  const tmpPath = path.join(path.dirname(ENV_FILE), `.env.lockbox.tmp.${process.pid}`);
  fs.writeFileSync(tmpPath, nextRaw, { mode: 0o600 });
  fs.renameSync(tmpPath, ENV_FILE);
  fs.chmodSync(ENV_FILE, 0o600);

  if (ENV_FILE === "/opt/altamo/.env") {
    try {
      execFileSync("chown", ["altamo:altamo", ENV_FILE], { stdio: "ignore" });
    } catch {
      // non-fatal if user absent in tests
    }
    if (process.env.LOCKBOX_SKIP_RESTART !== "true") {
      execFileSync("systemctl", ["restart", "altamo-api"], { stdio: "inherit" });
    }
  }

  console.log(`[lockbox-sync] Updated ${updates.size} key(s) from Lockbox (${summary.join(", ")}).`);
}

main().catch((err) => {
  console.error(`[lockbox-sync] ERROR: ${err.message}`);
  process.exit(1);
});
