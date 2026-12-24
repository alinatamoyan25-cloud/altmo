import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isNewSuccessfulPayment,
  notificationTypeForOrderStatus,
  resolveOwnerOrderStatus,
} from "../src/lib/order-workflow.ts";

test("only the first verified pending-to-success transition prepares a paid email", () => {
  assert.equal(isNewSuccessfulPayment("pending", "succeeded"), true);
  assert.equal(isNewSuccessfulPayment("succeeded", "succeeded"), false);
  assert.equal(isNewSuccessfulPayment("pending", "cancelled"), false);
  assert.equal(isNewSuccessfulPayment("pending", null), false);
});

test("existing inventory order states map to customer-facing statuses", () => {
  assert.equal(resolveOwnerOrderStatus(null, "reserved"), "awaiting_payment");
  assert.equal(resolveOwnerOrderStatus(null, "completed"), "received");
  assert.equal(resolveOwnerOrderStatus(null, "cancelled"), "cancelled");
});

test("explicit order status takes precedence over the legacy reservation state", () => {
  assert.equal(resolveOwnerOrderStatus("preparing", "reserved"), "preparing");
  assert.equal(resolveOwnerOrderStatus("shipped", "completed"), "shipped");
});

test("only payment, shipment, and pickup-ready statuses prepare a notification", () => {
  assert.equal(notificationTypeForOrderStatus("paid"), "paid_confirmation");
  assert.equal(notificationTypeForOrderStatus("shipped"), "shipped");
  assert.equal(notificationTypeForOrderStatus("ready_for_pickup"), "pickup_ready");
  assert.equal(notificationTypeForOrderStatus("preparing"), null);
  assert.equal(notificationTypeForOrderStatus("received"), null);
  assert.equal(notificationTypeForOrderStatus("cancelled"), null);
});
