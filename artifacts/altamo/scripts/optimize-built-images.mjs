import { readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const publicDir = path.resolve(import.meta.dirname, "../dist/public");
const assetsDir = path.join(publicDir, "assets");
const imageExtensions = new Set([".jpg", ".jpeg", ".png"]);
const textExtensions = new Set([".css", ".html", ".js", ".json", ".map", ".mjs"]);
const minimumBytes = 512 * 1024;
const replacements = new Map();
const totals = { originalBytes: 0, optimizedBytes: 0, converted: 0, skipped: 0 };

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(directory, entry.name);
      return entry.isDirectory() ? listFiles(fullPath) : [fullPath];
    }),
  );
  return nested.flat();
}

async function optimizeImage(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (!imageExtensions.has(extension)) return;

  const inputStats = await stat(filePath);
  if (inputStats.size < minimumBytes) {
    totals.skipped += 1;
    return;
  }

  const webpPath = filePath.slice(0, -extension.length) + ".webp";
  await sharp(filePath, { failOn: "none" })
    .rotate()
    .webp({
      quality: 95,
      alphaQuality: 100,
      effort: 4,
      smartSubsample: true,
    })
    .toFile(webpPath);

  const webpStats = await stat(webpPath);
  if (webpStats.size >= inputStats.size) {
    await unlink(webpPath);
    totals.skipped += 1;
    return;
  }

  replacements.set(path.basename(filePath), path.basename(webpPath));
  totals.originalBytes += inputStats.size;
  totals.optimizedBytes += webpStats.size;
  totals.converted += 1;
  await unlink(filePath);
}

async function replaceReferences(files) {
  const textFiles = files.filter((filePath) =>
    textExtensions.has(path.extname(filePath).toLowerCase()),
  );

  await Promise.all(
    textFiles.map(async (filePath) => {
      let content = await readFile(filePath, "utf8");
      let changed = false;
      for (const [originalName, webpName] of replacements) {
        if (content.includes(originalName)) {
          content = content.split(originalName).join(webpName);
          changed = true;
        }
      }
      if (changed) await writeFile(filePath, content);
    }),
  );
}

async function main() {
  try {
    await stat(assetsDir);
  } catch {
    throw new Error(`Built asset directory is missing: ${assetsDir}`);
  }

  const files = await listFiles(assetsDir);
  const imageFiles = files.filter((filePath) =>
    imageExtensions.has(path.extname(filePath).toLowerCase()),
  );
  let nextIndex = 0;
  const workerCount = Math.min(3, imageFiles.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < imageFiles.length) {
        const filePath = imageFiles[nextIndex];
        nextIndex += 1;
        await optimizeImage(filePath);
      }
    }),
  );

  await replaceReferences(await listFiles(publicDir));

  const unresolved = [];
  for (const filePath of await listFiles(publicDir)) {
    if (!textExtensions.has(path.extname(filePath).toLowerCase())) continue;
    const content = await readFile(filePath, "utf8");
    for (const originalName of replacements.keys()) {
      if (content.includes(originalName)) unresolved.push({ filePath, originalName });
    }
  }
  if (unresolved.length > 0) {
    throw new Error(`Unrewritten image references found: ${JSON.stringify(unresolved.slice(0, 5))}`);
  }

  const savedBytes = totals.originalBytes - totals.optimizedBytes;
  console.log(
    [
      `Optimized ${totals.converted} full-resolution images to WebP.`,
      `Skipped ${totals.skipped} smaller or non-beneficial images.`,
      `Reduced built image assets by ${(savedBytes / 1024 / 1024).toFixed(1)} MiB.`,
    ].join(" "),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
