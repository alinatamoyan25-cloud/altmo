import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  extractCatalogPrices,
  extractCatalogProductNames,
  renderCatalogPricesModule,
} from "./catalog-price-extractor.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("a null product price is not borrowed from the following product", () => {
  const source = `const products: Product[] = [
  {
    id: 'no-price',
    price: null,
  },
  {
    id: 'priced',
    price: 1234,
  },
];`;

  assert.deepEqual(extractCatalogPrices(source), [{ productId: "priced", priceRub: 1234 }]);
});

test("catalog prices are extracted only from each product's primary price field", () => {
  const source = `const products: Product[] = [
  {
    id: 'one',
    price: 2100,
  },
  {
    id: 'two',
    price: 5200,
  },
];`;

  assert.deepEqual(extractCatalogPrices(source), [
    { productId: "one", priceRub: 2100 },
    { productId: "two", priceRub: 5200 },
  ]);
});

test("catalog names are extracted for fiscal receipt lines", () => {
  const source = `const products: Product[] = [
  {
    id: 'one',
    name: 'Чайная пара · Blue Onion',
    price: 2100,
  },
];`;

  assert.deepEqual(extractCatalogProductNames(source), [
    { productId: "one", name: "Чайная пара · Blue Onion" },
  ]);
});

test("generated server price map matches every final priced catalog product", () => {
  const productsSource = fs.readFileSync(
    path.join(repoRoot, "artifacts/altamo/src/data/products.ts"),
    "utf8",
  );
  const prices = extractCatalogPrices(productsSource);
  const productNames = extractCatalogProductNames(productsSource);
  const existingModule = fs.readFileSync(
    path.join(repoRoot, "artifacts/api-server/src/lib/catalog-prices.ts"),
    "utf8",
  );
  const existingPrices = Object.fromEntries(
    [...existingModule.matchAll(/^\s*"([^"]+)":\s*(\d+),?\s*$/gm)]
      .map(([, productId, priceRub]) => [productId, Number(priceRub)]),
  );

  assert.ok(prices.length > 0);
  assert.deepEqual(existingPrices, Object.fromEntries(prices.map(({ productId, priceRub }) => [productId, priceRub])));
  assert.match(renderCatalogPricesModule(prices, productNames), /Generated from the final storefront prices/);
});
