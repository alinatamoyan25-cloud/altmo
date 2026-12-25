import assert from "node:assert/strict";
import { test } from "node:test";
import {
  availableQuantity,
  bundleLimitMapFromRows,
  bundleMapFromRows,
  expandOrderNeeds,
  orderableQuantity,
} from "../src/lib/stock.ts";

const bundleRows = [
  { bundleProductId: "trio", componentProductId: "pair", quantityPerBundle: 1 },
  { bundleProductId: "trio", componentProductId: "saucer", quantityPerBundle: 1 },
];

test("bundle availability follows the lowest component stock", () => {
  const bundles = bundleMapFromRows(bundleRows);
  assert.equal(availableQuantity("trio", bundles, new Map([
    ["pair", 4],
    ["saucer", 2],
  ])), 2);
  assert.equal(availableQuantity("trio", bundles, new Map([
    ["pair", 0],
    ["saucer", 9],
  ])), 0);
});

test("missing component stock makes a configured bundle unavailable", () => {
  const bundles = bundleMapFromRows(bundleRows);
  assert.equal(availableQuantity("trio", bundles, new Map([["pair", 2]])), 0);
  assert.equal(availableQuantity("pair", bundles, new Map()), null);
});

test("a bundle maximum caps, but never increases, component-based availability", () => {
  const bundles = bundleMapFromRows(bundleRows);
  const limits = bundleLimitMapFromRows([
    { bundleProductId: "trio", maxQuantity: 6 },
  ]);
  assert.equal(availableQuantity("trio", bundles, new Map([
    ["pair", 20],
    ["saucer", 18],
  ]), limits), 6);
  assert.equal(availableQuantity("trio", bundles, new Map([
    ["pair", 4],
    ["saucer", 20],
  ]), limits), 4);
  assert.equal(availableQuantity("trio", bundles, new Map([
    ["pair", 20],
    ["saucer", 20],
  ])), 20);
});

test("bundle checkout aggregates component demands with standalone purchases", () => {
  const bundles = bundleMapFromRows(bundleRows);
  const needs = expandOrderNeeds([
    { productId: "trio", quantity: 2 },
    { productId: "pair", quantity: 1 },
  ], bundles);

  assert.deepEqual(Object.fromEntries(needs), {
    pair: 3,
    saucer: 2,
  });
});

test("nested bundles expand to their physical leaf products", () => {
  const bundles = bundleMapFromRows([
    ...bundleRows,
    { bundleProductId: "gift-set", componentProductId: "trio", quantityPerBundle: 2 },
  ]);
  assert.deepEqual(Object.fromEntries(expandOrderNeeds([
    { productId: "gift-set", quantity: 1 },
  ], bundles)), {
    pair: 2,
    saucer: 2,
  });
});

test("cyclic compositions fail instead of recursing forever", () => {
  const bundles = bundleMapFromRows([
    { bundleProductId: "one", componentProductId: "two", quantityPerBundle: 1 },
    { bundleProductId: "two", componentProductId: "one", quantityPerBundle: 1 },
  ]);
  assert.throws(() => expandOrderNeeds([{ productId: "one", quantity: 1 }], bundles), {
    message: "BUNDLE_COMPOSITION_CYCLE",
  });
});

test("cart limit counts other lines that use the same physical units", () => {
  const bundles = bundleMapFromRows(bundleRows);
  const stock = new Map([["pair", 1], ["saucer", 3], ["jug", 1], ["gone", 0]]);
  const limits = new Map();
  assert.equal(orderableQuantity("jug", bundles, stock, limits), 1);
  assert.equal(orderableQuantity("gone", bundles, stock, limits), 0);
  assert.equal(orderableQuantity("trio", bundles, stock, limits), 1);
  assert.equal(orderableQuantity("trio", bundles, stock, limits, [{ productId: "pair", quantity: 1 }]), 0);
  assert.equal(orderableQuantity("pair", bundles, stock, limits, [{ productId: "trio", quantity: 1 }]), 0);
});

test("unverified stock never allows a second unit", () => {
  assert.equal(orderableQuantity("unknown", new Map(), new Map(), new Map()), 1);
});
