#!/usr/bin/env node
// Incremental uploader: syncs all @assets/* files imported by artifacts/altamo/src
// into private Yandex Object Storage bucket (RF) using YANDEX_CLOUD_SERVICE_ACCOUNT_KEY.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const BUCKET = process.env.ALTAMO_YC_ASSETS_BUCKET || "altamo-assets-ru-2026";
const CONCURRENCY = Number(process.env.UPLOAD_CONCURRENCY || "16");

function collectImportedAssets() {
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) return walk(fullPath);
      return /\.(ts|tsx|css|js|jsx)$/.test(entry.name) ? [fullPath] : [];
    });

  const set = new Set();
  for (const file of walk("artifacts/altamo/src")) {
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(/@assets\/([^'")\s]+)/g)) {
      set.add(match[1]);
    }
  }
  return [...set].sort();
}

async function getIamToken() {
  const keyObj = JSON.parse(process.env.YANDEX_CLOUD_SERVICE_ACCOUNT_KEY);
  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const signingInput = `${b64u({ typ: "JWT", alg: "PS256", kid: keyObj.id })}.${b64u({
    aud: "https://iam.api.cloud.yandex.net/iam/v1/tokens",
    iss: keyObj.service_account_id,
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = crypto
    .sign("sha256", Buffer.from(signingInput), {
      key: keyObj.private_key,
      padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
      saltLength: 32,
    })
    .toString("base64url");

  const resp = await fetch("https://iam.api.cloud.yandex.net/iam/v1/tokens", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jwt: `${signingInput}.${sig}` }),
  });
  if (!resp.ok) throw new Error(`IAM token error: ${resp.status} ${await resp.text()}`);
  const data = await resp.json();
  return data.iamToken;
}

async function loadExistingManifest(iamToken) {
  const resp = await fetch(
    `https://storage.yandexcloud.net/${BUCKET}/attached_assets-manifest.json`,
    { headers: { "X-YaCloud-SubjectToken": iamToken } },
  );
  if (!resp.ok) return new Map();
  try {
    const json = await resp.json();
    return new Map((json.files || []).map((f) => [f.rel, f.size]));
  } catch {
    return new Map();
  }
}

async function headSize(iamToken, key) {
  const resp = await fetch(
    `https://storage.yandexcloud.net/${BUCKET}/${encodeURI(key)}`,
    { method: "HEAD", headers: { "X-YaCloud-SubjectToken": iamToken } },
  );
  if (!resp.ok) return -1;
  return Number(resp.headers.get("content-length") || "-1");
}

async function uploadOne(iamToken, rel, localPath) {
  const key = `attached_assets/${rel}`;
  const buf = await fs.promises.readFile(localPath);
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await fetch(
        `https://storage.yandexcloud.net/${BUCKET}/${encodeURI(key)}`,
        {
          method: "PUT",
          headers: {
            "X-YaCloud-SubjectToken": iamToken,
            "Content-Type": "application/octet-stream",
            "Content-Length": String(buf.length),
          },
          body: buf,
        },
      );
      if (resp.ok) return buf.length;
      if (attempt === 3) {
        throw new Error(`PUT ${key} failed: ${resp.status} ${await resp.text()}`);
      }
    } catch (err) {
      if (attempt === 3) throw err;
    }
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
  return 0;
}

async function main() {
  const startedAt = Date.now();
  const relList = collectImportedAssets();
  const manifestEntries = [];
  for (const rel of relList) {
    const full = path.join("attached_assets", rel);
    const st = fs.statSync(full);
    manifestEntries.push({ rel, size: st.size });
  }

  let iamToken = await getIamToken();
  const existing = await loadExistingManifest(iamToken);

  let idx = 0;
  let uploaded = 0;
  let skipped = 0;
  let uploadedBytes = 0;

  const worker = async () => {
    while (idx < manifestEntries.length) {
      const i = idx++;
      const { rel, size } = manifestEntries[i];
      if (existing.get(rel) === size) {
        skipped++;
        continue;
      }
      // Double-check object existence on interrupted runs
      if (existing.size === 0) {
        const remoteSize = await headSize(iamToken, `attached_assets/${rel}`);
        if (remoteSize === size) {
          skipped++;
          continue;
        }
      }
      const bytes = await uploadOne(iamToken, rel, path.join("attached_assets", rel));
      uploaded++;
      uploadedBytes += bytes;
      if ((uploaded + skipped) % 100 === 0) {
        console.log(
          `Progress: ${uploaded + skipped}/${manifestEntries.length} (uploaded=${uploaded}, skipped=${skipped}, MB=${Math.round(uploadedBytes / 1024 / 1024)})`,
        );
      }
    }
  };

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // Write manifest last so partial runs self-heal
  const manifestBody = JSON.stringify(
    { updatedAt: new Date().toISOString(), count: manifestEntries.length, files: manifestEntries },
    null,
    2,
  );
  const mResp = await fetch(
    `https://storage.yandexcloud.net/${BUCKET}/attached_assets-manifest.json`,
    {
      method: "PUT",
      headers: {
        "X-YaCloud-SubjectToken": iamToken,
        "Content-Type": "application/json",
      },
      body: manifestBody,
    },
  );
  if (!mResp.ok) throw new Error(`Manifest PUT failed: ${mResp.status}`);

  const sec = Math.round((Date.now() - startedAt) / 1000);
  console.log(
    `DONE: total=${manifestEntries.length} uploaded=${uploaded} skipped=${skipped} uploadedMB=${Math.round(uploadedBytes / 1024 / 1024)} elapsed=${sec}s`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
