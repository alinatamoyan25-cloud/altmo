#!/usr/bin/env node
/**
 * Idempotent, non-destructive warehouse & catalog price synchronizer for the
 * Russian PostgreSQL database on Yandex Cloud.
 *
 * Safety guarantees:
 * - Contains ZERO personal data and NEVER touches orders or customer tables.
 * - Uses ON CONFLICT DO NOTHING for product_inventory so real Russian stock
 *   counts after sales are NEVER overwritten on re-runs or automatic syncs.
 * - Extracts latest catalog prices directly from products.ts (with fallback to
 *   catalog-prices.ts) so price edits in Replit sync automatically.
 * - Supports --dry-run to verify the full SQL transaction and roll back cleanly.
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");
const require = createRequire(path.join(repoRoot, "lib/db/package.json"));
const { Client } = require("pg");

const dryRun = process.argv.includes("--dry-run");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("ERROR: DATABASE_URL is required");
  process.exit(1);
}

const seedPath = path.join(__dirname, "warehouse-seed.json");
const productsTsPath = path.join(repoRoot, "artifacts/altamo/src/data/products.ts");
const fallbackPricesPath = path.join(repoRoot, "artifacts/api-server/src/lib/catalog-prices.ts");

if (!fs.existsSync(seedPath)) {
  console.error(`ERROR: Seed file not found at ${seedPath}`);
  process.exit(1);
}

const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
if (seed.containsPii !== false) {
  console.error("ERROR: Refusing to import seed without containsPii === false");
  process.exit(1);
}

function extractPrices() {
  const seen = new Map();
  if (fs.existsSync(productsTsPath)) {
    const src = fs.readFileSync(productsTsPath, "utf8");
    const re = /\{\s*id:\s*["']([^"']+)["'][\s\S]*?price:\s*(\d+)/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      if (!seen.has(m[1])) {
        seen.set(m[1], Number(m[2]));
      }
    }
  } else if (fs.existsSync(fallbackPricesPath)) {
    const src = fs.readFileSync(fallbackPricesPath, "utf8");
    for (const match of src.matchAll(/^\s*"([^"]+)":\s*(\d+),?\s*$/gm)) {
      seen.set(match[1], Number(match[2]));
    }
  }
  return [...seen.entries()].map(([productId, priceRub]) => ({ productId, priceRub }));
}

const catalogPrices = extractPrices();
if (catalogPrices.length === 0) {
  console.error("ERROR: Could not extract any catalog prices.");
  process.exit(1);
}

const client = new Client({ connectionString: databaseUrl });

async function main() {
  await client.connect();
  try {
    await client.query("BEGIN");

    // Ensure product_prices exists even if schema push hasn't created it yet.
    await client.query(`
      CREATE TABLE IF NOT EXISTS product_prices (
        product_id text PRIMARY KEY,
        price_rub integer NOT NULL CHECK (price_rub > 0),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    let insertedInventory = 0;
    for (const row of seed.productInventory ?? []) {
      const res = await client.query(
        `INSERT INTO product_inventory (product_id, quantity)
         VALUES ($1, $2)
         ON CONFLICT (product_id) DO NOTHING`,
        [row.productId, row.quantity],
      );
      insertedInventory += res.rowCount ?? 0;
    }

    for (const row of seed.productBundleComponents ?? []) {
      await client.query(
        `INSERT INTO product_bundle_components (bundle_product_id, component_product_id, quantity_per_bundle)
         VALUES ($1, $2, $3)
         ON CONFLICT (bundle_product_id, component_product_id)
         DO UPDATE SET quantity_per_bundle = EXCLUDED.quantity_per_bundle`,
        [row.bundleProductId, row.componentProductId, row.quantityPerBundle],
      );
    }

    for (const row of seed.productBundleLimits ?? []) {
      await client.query(
        `INSERT INTO product_bundle_limits (bundle_product_id, max_quantity)
         VALUES ($1, $2)
         ON CONFLICT (bundle_product_id) DO NOTHING`,
        [row.bundleProductId, row.maxQuantity],
      );
    }

    for (const row of seed.productArticles ?? []) {
      await client.query(
        `INSERT INTO product_articles (product_id, article)
         VALUES ($1, $2)
         ON CONFLICT (product_id) DO UPDATE SET article = EXCLUDED.article`,
        [row.productId, row.article],
      );
    }

    for (const row of seed.productCopy ?? []) {
      await client.query(
        `INSERT INTO product_copy (product_id, short_description, item_description, collection_description)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (product_id) DO NOTHING`,
        [row.productId, row.shortDescription, row.itemDescription, row.collectionDescription],
      );
    }

    for (const row of seed.productFilterColors ?? []) {
      await client.query(
        `INSERT INTO product_filter_colors (product_id, colors)
         VALUES ($1, $2)
         ON CONFLICT (product_id) DO NOTHING`,
        [row.productId, row.colors],
      );
    }

    for (const row of catalogPrices) {
      await client.query(
        `INSERT INTO product_prices (product_id, price_rub, updated_at)
         VALUES ($1, $2, now())
         ON CONFLICT (product_id)
         DO UPDATE SET price_rub = EXCLUDED.price_rub, updated_at = now()`,
        [row.productId, row.priceRub],
      );
    }

    if (dryRun) {
      await client.query("ROLLBACK");
      console.log(
        `DRY RUN OK (rolled back): would insert +${insertedInventory} new inventory rows ` +
        `(existing stock untouched), sync ${(seed.productBundleComponents ?? []).length} bundle links, ` +
        `and sync ${catalogPrices.length} catalog prices.`,
      );
    } else {
      await client.query("COMMIT");
      console.log(
        `Warehouse sync complete: +${insertedInventory} new inventory rows (existing preserved), ` +
        `${(seed.productBundleComponents ?? []).length} bundle links, ` +
        `${catalogPrices.length} server prices.`,
      );
    }
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Warehouse sync failed (transaction rolled back):", error);
  process.exit(1);
});
