import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import vm from "node:vm";
import { notificationTypeForOrderStatus, resolveOwnerOrderStatus } from "../src/lib/order-workflow.ts";

// Exercise the real route's private transaction function without importing the
// server or connecting to any database. Fail loudly if it moves or is renamed.
const routeSource = readFileSync(new URL("../src/routes/inventory.ts", import.meta.url), "utf8");
const routeJs = stripTypeScriptTypes(routeSource);
const start = routeJs.indexOf("async function updateOwnerOrder(");
const end = routeJs.indexOf("\nfunction isOwnerOrderStatus(", start);
assert.ok(start >= 0 && end > start, "Order transaction function must be located");
const transactionSource = routeJs.slice(start, end);

function isolatedOrders() {
  const tables = {
    inventoryOrders: { id: "order.id" },
    inventoryOrderAllocations: { orderId: "allocation.orderId" },
    productInventory: { productId: "inventory.productId" },
    orderEmailNotifications: { orderId: "notification.orderId", notificationType: "notification.type" },
  };
  const state = {
    order: { id: "test-order", orderStatus: "awaiting_payment", status: "reserved", trackingNumber: null, cancelledAt: null, completedAt: null },
    notifications: new Map(),
    handovers: [],
    locks: [],
  };
  const tx = {
    async execute(statement) { state.locks.push(statement); },
    select() {
      return { from: table => ({
        where: () => table === tables.inventoryOrderAllocations
          ? Promise.resolve([])
          : { limit: async () => [{ ...state.order }] },
      }) };
    },
    update(table) {
      assert.equal(table, tables.inventoryOrders);
      return { set: changes => ({ where: () => ({
        returning: async () => {
          state.order = { ...state.order, ...changes };
          return [{ ...state.order }];
        },
      }) }) };
    },
    insert(table) {
      assert.equal(table, tables.orderEmailNotifications);
      return { values: row => ({ onConflictDoNothing: async ({ target }) => {
        assert.equal(target[0], tables.orderEmailNotifications.orderId);
        assert.equal(target[1], tables.orderEmailNotifications.notificationType);
        const key = `${row.orderId}:${row.notificationType}`;
        if (!state.notifications.has(key)) state.notifications.set(key, row);
      } }) };
    },
  };
  const db = { transaction: async callback => {
    const oldOrder = { ...state.order }, oldNotifications = new Map(state.notifications);
    try { return await callback(tx); }
    catch (error) { state.order = oldOrder; state.notifications = oldNotifications; throw error; }
  } };
  const update = vm.runInNewContext(`${transactionSource}\nupdateOwnerOrder;`, {
    recordHandover: async (_tx, orderId) => { state.handovers.push(orderId); },
    ...tables, db, randomUUID, resolveOwnerOrderStatus, notificationTypeForOrderStatus,
    sql: (strings, ...values) => strings.reduce((text, item, i) => text + item + (values[i] ?? ""), ""),
    eq: (column, value) => ({ column, value }),
  });
  return { state, update };
}

test("saving the same order status twice prepares one notification, never marks it sent", async () => {
  const { state, update } = isolatedOrders();
  await update("test-order", "paid", undefined);
  await update("test-order", "paid", undefined);
  assert.equal(state.notifications.size, 1);
  assert.equal([...state.notifications.values()][0].status, "prepared");
  assert.equal(state.order.orderStatus, "paid");
  assert.ok(state.locks.every(lock => lock.includes("pg_advisory_xact_lock")));
});

test("moving away and back to a notified status does not prepare a duplicate", async () => {
  const { state, update } = isolatedOrders();
  for (const status of ["paid", "preparing", "paid", "shipped", "preparing", "shipped", "ready_for_pickup", "received"]) {
    await update("test-order", status, undefined);
  }
  assert.equal(state.notifications.size, 3);
  assert.deepEqual([...state.notifications.values()].map(row => row.notificationType), [
    "paid_confirmation", "shipped", "pickup_ready",
  ]);
  assert.ok([...state.notifications.values()].every(row => row.status === "prepared"));
});

test("editing tracking on an already shipped order does not create another notice", async () => {
  const { state, update } = isolatedOrders();
  await update("test-order", "shipped", "1111111111");
  await update("test-order", "shipped", "2222222222");
  assert.equal(state.order.trackingNumber, "2222222222");
  assert.equal(state.notifications.size, 1);
});

test("non-notifying statuses and cancelled-order rejection prepare no mail", async () => {
  const { state, update } = isolatedOrders();
  for (const status of ["awaiting_payment", "preparing", "cancelled"]) await update("test-order", status, undefined);
  assert.equal(state.notifications.size, 0);
  await assert.rejects(update("test-order", "paid", undefined), { message: "ORDER_CANCELLED_LOCKED" });
  assert.equal(state.order.orderStatus, "cancelled");
  assert.equal(state.notifications.size, 0);
});

test("schema declares one notification per order/type; route is not a mail transport", () => {
  const schema = readFileSync(new URL("../../../lib/db/src/schema/inventory-bundles.ts", import.meta.url), "utf8");
  assert.match(schema, /uniqueIndex\("order_email_notifications_order_type_uq"\)\.on\(table\.orderId, table\.notificationType\)/);
  assert.ok(!/sendMail|SMTP_SSL|smtp\.login|email-smoke-test/.test(routeSource));
});

test("only a confirmed handover queues the closing receipt, once", async () => {
  const { state, update } = isolatedOrders();
  for (const status of ["paid", "preparing", "shipped", "ready_for_pickup"]) await update("test-order", status, undefined);
  assert.deepEqual(state.handovers, []);
  await update("test-order", "received", undefined);
  await update("test-order", "received", "TRACK-1");
  assert.deepEqual(state.handovers, ["test-order"]);
});
