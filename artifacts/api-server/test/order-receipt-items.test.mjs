import assert from "node:assert/strict";
import test from "node:test";
import { CATALOG_UNIT_PRICES_RUB } from "../src/lib/catalog-prices.ts";
import { productReceiptItems } from "../src/lib/order-receipt-items.ts";
import { quoteCatalogOrder } from "../src/lib/order-quote.ts";

test("goods-only Robokassa receipt has no zero-price delivery service", () => {
  const items = [{ productId: "10", quantity: 1 }];
  const quote = quoteCatalogOrder(items, "russia_cdek");
  const receipt = productReceiptItems(items, quote.deliveryCostRub ?? 0, "none");
  assert.deepEqual(receipt.map((line) => line.paymentObject), ["commodity"]);
  assert.equal(receipt.some((line) => line.name === "Доставка"), false);
  assert.equal(receipt.reduce((sum, line) => sum + line.sumRub, 0), quote.totalAmountRub);
  assert.equal(quote.totalAmountRub, CATALOG_UNIT_PRICES_RUB["10"]);
});

test("existing Moscow tariff remains a separate paid service line", () => {
  const items = [{ productId: "10", quantity: 1 }];
  const quote = quoteCatalogOrder(items, "mkad");
  const receipt = productReceiptItems(items, quote.deliveryCostRub ?? 0, "none");
  assert.deepEqual(receipt.map((line) => line.paymentObject), ["commodity", "service"]);
  assert.equal(receipt.reduce((sum, line) => sum + line.sumRub, 0), quote.totalAmountRub);
  assert.equal(receipt[1].sumRub, 490);
});
