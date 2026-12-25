// Order letters cannot use the storefront bundle or web fonts in every mail app,
// so product covers and the two display lines are prepared as small images.
// Run from artifacts/altamo (needs ImageMagick and Chromium): node ../../scripts/generate-email-assets.mjs
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const app = path.join(root, "artifacts/altamo");
const out = path.join(root, "artifacts/api-server/email-assets");
const { createServer } = await import(pathToFileURL(createRequire(`${app}/package.json`).resolve("vite")).href);

mkdirSync(path.join(out, "products"), { recursive: true });
mkdirSync(path.join(out, "text"), { recursive: true });

process.env.PORT ??= "5000";
process.env.BASE_PATH ??= "/";
const vite = await createServer({ root: app, configFile: `${app}/vite.config.ts`, server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent", optimizeDeps: { noDiscovery: true, include: [] } });
const { default: products } = await vite.ssrLoadModule("/src/data/products.ts");
const missing = [];
for (const product of products) {
  const url = product.images[0];
  if (!url) continue;
  const clean = url.split("?")[0].replace(/^\/@fs/, "");
  // Vite percent-encodes non-ASCII names, while a few files contain "%D0…" literally.
  const source = [clean, decodeURIComponent(clean)]
    .flatMap((file) => [file, path.join(app, "public", file)])
    .find((file) => existsSync(file) && path.extname(file));
  if (!source) { missing.push(`${product.id}: ${url}`); continue; }
  // 228 px is three times the 76 px slot in the letter.
  execFileSync("magick", [source, "-auto-orient", "-colorspace", "sRGB", "-resize", "228x", "-strip", "-quality", "80",
    path.join(out, "products", `${product.id}.jpg`)]);
}
await vite.close();
if (missing.length) throw new Error(`No source photo for:\n${missing.join("\n")}`);

// The approved display lines, set in Cormorant Garamond Light. The faint light halo
// is invisible on the cream letter and keeps the words legible if an app darkens it.
const italicUrl = process.env.CORMORANT_ITALIC; // Cormorant Garamond Light Italic (OFL) .ttf
if (!italicUrl || !existsSync(italicUrl)) throw new Error("Set CORMORANT_ITALIC to the italic .ttf file.");
const face = (file, style) => `@font-face{font-family:C;font-style:${style};font-weight:300;src:url(data:font/ttf;base64,${readFileSync(file).toString("base64")})}`;
const fonts = face(`${app}/public/fonts/CormorantGaramond-Light.ttf`, "normal") + face(italicUrl, "italic");
const LINES = [
  ["heading-paid", "Спасибо за покупку", "normal", 38, "#27241f", "#f0ebe2"],
  ["heading-shipped", "Ваш заказ уже в пути", "normal", 38, "#27241f", "#f0ebe2"],
  ["heading-pickup", "Ваш заказ готов", "normal", 38, "#27241f", "#f0ebe2"],
  ["slogan", "Красота, пережившая время", "italic", 13.6, "#746d60", "#bdb5a6"],
];
const work = mkdtempSync(path.join(os.tmpdir(), "altamo-email-text-"));
for (const [name, text, style, size, light, dark] of LINES) {
  // The same line box as the live text it replaces, so nothing below moves.
  // Headings keep 3 px more for descenders; the letter pulls it back with a margin.
  const line = size * (name === "slogan" ? 1.5 : 1.08);
  const boxHeight = Math.round((name === "slogan" ? line : line + 3) * 3);
  for (const [theme, color, halo] of [["light", light, "#fbf9f4"], ["dark", dark, ""]]) {
    const page = path.join(work, "line.html");
    const shadow = halo ? `text-shadow:0 0 1px ${halo},0 0 1px ${halo},0 0 2px ${halo};` : "";
    writeFileSync(page, `<meta charset="utf-8"><style>${fonts}html,body{margin:0;background:transparent}
      div{width:max-content;font:${style} 300 ${size}px/${line}px C;color:${color};white-space:nowrap;${shadow}}</style><div>${text}</div>`);
    const shot = path.join(work, "line.png");
    execFileSync("chromium", ["--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=3",
      "--default-background-color=00000000", "--window-size=700,90", "--virtual-time-budget=2000", `--screenshot=${shot}`, pathToFileURL(page).href], { stdio: "pipe" });
    const [width, , x] = execFileSync("magick", [shot, "-format", "%@", "info:"]).toString().match(/\d+/g).map(Number);
    execFileSync("magick", [shot, "-crop", `${x + width + 6}x${boxHeight}+0+0`, "+repage", "-strip", path.join(out, "text", `${name}-${theme}.png`)]);
  }
}
rmSync(work, { recursive: true, force: true });
console.log(`Prepared email images in ${out}`);
