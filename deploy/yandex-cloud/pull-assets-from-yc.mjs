#!/usr/bin/env node
// Incremental downloader for the Russian Yandex Cloud VM:
// Pulls missing or changed @assets files from private Yandex Object Storage bucket
// into /opt/altamo/attached_assets using the VM's attached IAM service account metadata token.

import fs from "node:fs";
import path from "node:path";

const BUCKET = process.env.ALTAMO_YC_ASSETS_BUCKET || "altamo-assets-ru-2026";
const APP_DIR = process.env.APP_DIR || "/opt/altamo";
const TARGET_DIR = path.join(APP_DIR, "attached_assets");
const CONCURRENCY = Number(process.env.DOWNLOAD_CONCURRENCY || "12");

async function getVmIamToken() {
  const resp = await fetch(
    "http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token",
    { headers: { "Metadata-Flavor": "Google" } },
  );
  if (!resp.ok) {
    throw new Error(`VM metadata IAM token failed (${resp.status}). Ensure serviceAccountId is attached to VM.`);
  }
  const data = await resp.json();
  return data.access_token;
}

async function downloadFile(iamToken, rel, destPath) {
  const key = `attached_assets/${rel}`;
  await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.tmp`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await fetch(
        `https://storage.yandexcloud.net/${BUCKET}/${encodeURI(key)}`,
        { headers: { "X-YaCloud-SubjectToken": iamToken } },
      );
      if (resp.ok) {
        const buf = Buffer.from(await resp.arrayBuffer());
        await fs.promises.writeFile(tmpPath, buf);
        await fs.promises.rename(tmpPath, destPath);
        return buf.length;
      }
      if (attempt === 3) {
        throw new Error(`GET ${key} failed: ${resp.status}`);
      }
    } catch (err) {
      if (attempt === 3) throw err;
    }
    await new Promise((r) => setTimeout(r, 800 * attempt));
  }
  return 0;
}

async function main() {
  const iamToken = await getVmIamToken();
  const mResp = await fetch(
    `https://storage.yandexcloud.net/${BUCKET}/attached_assets-manifest.json`,
    { headers: { "X-YaCloud-SubjectToken": iamToken } },
  );
  if (!mResp.ok) throw new Error(`Failed to fetch manifest: ${mResp.status}`);
  const manifest = await mResp.json();
  const files = manifest.files || [];

  await fs.promises.mkdir(TARGET_DIR, { recursive: true });

  let idx = 0;
  let downloaded = 0;
  let skipped = 0;
  let downloadedBytes = 0;

  const worker = async () => {
    while (idx < files.length) {
      const i = idx++;
      const { rel, size } = files[i];
      const destPath = path.join(TARGET_DIR, rel);
      try {
        const st = await fs.promises.stat(destPath);
        if (st.size === size) {
          skipped++;
          continue;
        }
      } catch {
        // missing
      }
      downloadedBytes += await downloadFile(iamToken, rel, destPath);
      downloaded++;
    }
  };

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(
    `[pull-assets-from-yc] total=${files.length} downloaded=${downloaded} skipped=${skipped} downloadedMB=${Math.round(downloadedBytes / 1024 / 1024)}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
