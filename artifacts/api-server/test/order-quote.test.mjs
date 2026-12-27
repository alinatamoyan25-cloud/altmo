import assert from "node:assert/strict";
import test from "node:test";
import { checkoutDeliveryTerms, quoteCatalogOrder } from "../src/lib/order-quote.ts";

test("server order quote applies the confirmed Moscow courier threshold and pickup tariff", () => {
  const smallCourierOrder = quoteCatalogOrder([{ productId: "10", quantity: 1 }], "mkad");
  assert.equal(smallCourierOrder.itemsSubtotalRub, 5500);
  assert.equal(smallCourierOrder.deliveryCostRub, 490);
  assert.equal(smallCourierOrder.totalAmountRub, 5990);

  const thresholdOrder = quoteCatalogOrder([{ productId: "10", quantity: 2 }], "mkad");
  assert.equal(thresholdOrder.itemsSubtotalRub, 11000);
  assert.equal(thresholdOrder.deliveryCostRub, 0);
  assert.equal(thresholdOrder.totalAmountRub, 11000);

  const pickupOrder = quoteCatalogOrder([{ productId: "10", quantity: 1 }], "pickup");
  assert.equal(pickupOrder.deliveryCostRub, 0);
  assert.equal(pickupOrder.totalAmountRub, 5500);
});

test("separately agreed shipping quotes the goods only for both individual delivery methods", () => {
  for (const method of ["outside_mkad", "russia_cdek"]) {
    const quote = quoteCatalogOrder([{ productId: "10", quantity: 1 }], method);
    assert.equal(quote.itemsSubtotalRub, 5500);
    assert.equal(quote.deliveryCostRub, null);
    assert.equal(quote.totalAmountRub, quote.itemsSubtotalRub);
    assert.deepEqual(checkoutDeliveryTerms(quote.deliveryCostRub), {
      deliveryCostStatus: "not_agreed",
      deliveryPaymentStatus: "unpaid_separately",
      deliveryCostRub: null,
    });
  }
});

test("known delivery charges stay in the order total and free options stay explicitly free", () => {
  assert.deepEqual(checkoutDeliveryTerms(490), {
    deliveryCostStatus: "agreed",
    deliveryPaymentStatus: "included_in_order_total",
    deliveryCostRub: 490,
  });
  assert.deepEqual(checkoutDeliveryTerms(0), {
    deliveryCostStatus: "agreed",
    deliveryPaymentStatus: "not_required",
    deliveryCostRub: 0,
  });
});

test("server order quote refuses duplicates, unknown articles, and overflow", () => {
  assert.throws(
    () => quoteCatalogOrder([{ productId: "10", quantity: 1 }, { productId: "10", quantity: 1 }], "pickup"),
    /DUPLICATE_ORDER_ITEMS/,
  );
  assert.throws(
    () => quoteCatalogOrder([{ productId: "unknown", quantity: 1 }], "pickup"),
    /UNKNOWN_ORDER_PRODUCT/,
  );
  assert.throws(
    () => quoteCatalogOrder([{ productId: "10", quantity: Number.MAX_SAFE_INTEGER }], "pickup"),
    /INVALID_ORDER_ITEMS/,
  );
});
