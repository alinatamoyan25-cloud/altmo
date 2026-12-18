#!/usr/bin/env node
/**
 * Idempotent, non-destructive warehouse & catalog price synchronizer for the
 * Russian PostgreSQL database on Yandex Cloud.
 *
 * Safety guarantees:
 * - Contains ZERO personal data and NEVER touches inventory_orders or customer tables.
 * - Uses ON CONFLICT DO NOTHING for product_inventory so real Russian stock
 *   counts are NEVER overwritten on re-runs or catalog syncs.
 * - Synchronizes authoritative catalog prices (product_prices), bundle links
 *   (product_bundle_components), and product articles inside a single transaction.
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");
const require = createRequire(path.join(repoRoot, "lib/db/package.json"));
const { Client } = require("pg");

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("ERROR: DATABASE_URL is required");
  process.exit(1);
}

const seedPath = path.join(__dirname, "warehouse-seed.json");
const pricesPath = path.join(repoRoot, "artifacts/api-server/src/lib/catalog-prices.ts");

if (!fs.existsSync(seedPath)) {
  console.error(`ERROR: Seed file not found at ${seedPath}`);
  process.exit(1);
}

const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
if (seed.containsPii !== false) {
  console.error("ERROR: Refusing to import seed without containsPii === false");
  process.exit(1);
}

const pricesSource = fs.readFileSync(pricesPath, "utf8");
const catalogPrices = [];
for (const match of pricesSource.matchAll(/^\s*"([^"]+)":\s*(\d+),?\s*$/gm)) {
  catalogPrices.push({ productId: match[1], priceRub: Number(match[2]) });
}

const client = new Client({ connectionString: databaseUrl });

async function main() {
  await client.connect();
  try {
    await client.query("BEGIN");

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

    await client.query("COMMIT");
    console.log(
      `Warehouse sync complete: +${insertedInventory} new inventory rows (existing preserved), ` +
      `${(seed.productBundleComponents ?? []).length} bundle links, ` +
      `${catalogPrices.length} server prices.`,
    );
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
