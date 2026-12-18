import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractCatalogPrices,
  extractCatalogProductNames,
  renderCatalogPricesModule,
} from "../deploy/yandex-cloud/catalog-price-extractor.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const productsPath = path.join(repoRoot, "artifacts/altamo/src/data/products.ts");
const outputPath = path.join(repoRoot, "artifacts/api-server/src/lib/catalog-prices.ts");
const productsSource = fs.readFileSync(productsPath, "utf8");
const prices = extractCatalogPrices(productsSource);
const productNames = extractCatalogProductNames(productsSource);

if (prices.length === 0) {
  throw new Error("Refusing to write an empty catalog price map.");
}

fs.writeFileSync(outputPath, renderCatalogPricesModule(prices, productNames));
console.log(`Generated ${prices.length} server-side prices and receipt names from the storefront catalog.`);
