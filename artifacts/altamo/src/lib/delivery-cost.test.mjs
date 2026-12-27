import assert from "node:assert/strict";
import test from "node:test";
import { calculateDeliveryCost } from "./delivery-cost.ts";

test("Moscow delivery is free at exactly 8,000 rubles", () => {
  assert.equal(calculateDeliveryCost(7_999, "mkad"), 490);
  assert.equal(calculateDeliveryCost(8_000, "mkad"), 0);
  assert.equal(calculateDeliveryCost(8_001, "mkad"), 0);
});

test("pickup is free and individually priced delivery remains unknown", () => {
  assert.equal(calculateDeliveryCost(100, null), null);
  assert.equal(calculateDeliveryCost(100, "pickup"), 0);
  assert.equal(calculateDeliveryCost(100_000, "outside_mkad"), null);
  assert.equal(calculateDeliveryCost(100_000, "russia_cdek"), null);
});
