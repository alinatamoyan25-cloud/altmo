import { randomInt, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { Router, type IRouter, type Request, type Response } from "express";
import {
  db,
  inventoryOrderItems,
  inventoryOrders,
  orderCustomerDetails,
  robokassaPayments,
  robokassaRefunds,
} from "@workspace/db";
import { CATALOG_PRODUCT_NAMES, CATALOG_UNIT_PRICES_RUB } from "../lib/catalog-prices";
import {
  buildRobokassaReceipt,
  createRobokassaFiscalJwt,
  createRobokassaPaymentForm,
  createRobokassaRefundJwt,
  getRobokassaOperationState,
  isRobokassaResultAlreadyApplied,
  rubleAmountFromRobokassa,
  robokassaOperationStatusFromCode,
  robokassaRefundAmountMatches,
  robokassaRefundStatusFromProviderLabel,
  validateRobokassaFiscalSettings,
  verifyRobokassaResultSignature,
  type RobokassaConfig,
  type RobokassaHashAlgorithm,
  type RobokassaReceiptItem,
} from "../lib/robokassa";
import { requireOwner } from "./inventory";

const router: IRouter = Router();
const testInvoices = new Map<number, { amountRub: number; expiresAt: number }>();
const idempotencyPattern = /^[A-Za-z0-9._:-]{8,128}$/;

function piiCollectionEnabled() {
  return process.env.ENABLE_PII_COLLECTION === "true";
}

function testModeEnabled() {
  return process.env.ROBOKASSA_TEST_MODE === "true";
}

function livePaymentsEnabled() {
  return process.env.NODE_ENV === "production"
    && piiCollectionEnabled()
    && !testModeEnabled()
    && process.env.ROBOKASSA_LIVE_MODE_APPROVED === "true";
}

function getRobokassaConfig(): RobokassaConfig {
  const testMode = testModeEnabled();
  const merchantLogin = (testMode
    ? process.env.ROBOKASSA_TEST_MERCHANT_LOGIN
    : process.env.ROBOKASSA_MERCHANT_LOGIN)?.trim();
  const password1 = testMode ? process.env.ROBOKASSA_TEST_PASSWORD_1 : process.env.ROBOKASSA_PASSWORD_1;
  const password2 = testMode ? process.env.ROBOKASSA_TEST_PASSWORD_2 : process.env.ROBOKASSA_PASSWORD_2;
  const password3 = testMode ? undefined : process.env.ROBOKASSA_PASSWORD_3;
  const hashAlgorithm = (process.env.ROBOKASSA_HASH_ALGORITHM ?? "MD5").toUpperCase();
  if (
    !merchantLogin
    || !password1
    || !password2
    || !["MD5", "SHA1", "SHA256", "SHA384", "SHA512"].includes(hashAlgorithm)
  ) {
    throw new Error("Robokassa credentials and hash algorithm are not configured.");
  }
  return {
    merchantLogin,
    password1,
    password2,
    password3,
    hashAlgorithm: hashAlgorithm as RobokassaHashAlgorithm,
    testMode,
  };
}

function getFiscalSettings() {
  // The merchant confirmed IP / USN income (6%); Robokassa's documented SNO code is usn_income.
  const taxSystem = process.env.ROBOKASSA_RECEIPT_SNO?.trim() || "usn_income";
  const tax = process.env.ROBOKASSA_RECEIPT_TAX?.trim();
  if (!tax) throw new Error("Robokassa receipt VAT settings are missing; no VAT rate was assumed.");
  return validateRobokassaFiscalSettings({ taxSystem, tax });
}

function requestIdempotencyKey(req: Request) {
  const header = req.get("Idempotency-Key");
  const bodyValue = req.body?.idempotencyKey;
  const value = typeof header === "string" && header ? header : bodyValue;
  return typeof value === "string" && idempotencyPattern.test(value) ? value : null;
}

function productReceiptItems(
  items: Array<{ productId: string; quantity: number }>,
  deliveryCostRub = 0,
  tax = "",
): RobokassaReceiptItem[] {
  const receiptItems: RobokassaReceiptItem[] = items.map((item) => {
    const unitPrice = CATALOG_UNIT_PRICES_RUB[item.productId];
    const name = CATALOG_PRODUCT_NAMES[item.productId];
    if (!unitPrice || !name) throw new Error(`Catalog price or name is missing for ${item.productId}.`);
    return {
      name,
      quantity: item.quantity,
      sumRub: unitPrice * item.quantity,
      paymentObject: "commodity",
      tax,
    };
  });
  if (deliveryCostRub > 0) {
    receiptItems.push({
      name: "Доставка",
      quantity: 1,
      sumRub: deliveryCostRub,
      paymentObject: "service",
      tax,
    });
  }
  return receiptItems;
}

function amountFromReceiptItems(items: RobokassaReceiptItem[]) {
  return items.reduce((total, item) => total + item.sumRub, 0);
}

function cleanExpiredTestInvoices() {
  const now = Date.now();
  for (const [invoiceId, invoice] of testInvoices) {
    if (invoice.expiresAt <= now) testInvoices.delete(invoiceId);
  }
}

function invalidRequestKey(res: Response) {
  res.status(400).json({ error: "Передайте корректный заголовок Idempotency-Key" });
}

function paymentSetupError(error: unknown, res: Response) {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("credentials") || message.includes("receipt settings")) {
    res.status(503).json({ error: "Тестовая интеграция Robokassa не настроена полностью." });
    return true;
  }
  return false;
}

async function loadOrderPaymentData(orderId: string) {
  const [order] = await db.select().from(inventoryOrders).where(eq(inventoryOrders.id, orderId)).limit(1);
  if (!order) throw new Error("ORDER_NOT_FOUND");
  if (order.status !== "reserved") throw new Error("ORDER_NOT_PAYABLE");

  const [details] = await db
    .select()
    .from(orderCustomerDetails)
    .where(eq(orderCustomerDetails.orderId, orderId))
    .limit(1);
  if (!details) throw new Error("ORDER_DETAILS_NOT_FOUND");

  const items = await db
    .select()
    .from(inventoryOrderItems)
    .where(eq(inventoryOrderItems.orderId, orderId));
  if (items.length === 0) throw new Error("ORDER_ITEMS_NOT_FOUND");

  const receiptItems = productReceiptItems(
    items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
    details.deliveryCostRub,
    process.env.ROBOKASSA_RECEIPT_TAX ?? "",
  );
  const calculatedItemsSubtotalRub = receiptItems
    .filter((item) => item.paymentObject === "commodity")
    .reduce((total, item) => total + item.sumRub, 0);
  if (
    calculatedItemsSubtotalRub !== details.itemsSubtotalRub
    || amountFromReceiptItems(receiptItems) !== details.totalAmountRub
    || details.totalAmountRub !== details.itemsSubtotalRub + details.deliveryCostRub
  ) {
    throw new Error("ORDER_PRICE_MISMATCH");
  }
  return { order, details, items, receiptItems };
}

function statusCodeForPaymentError(message: string) {
  if (message === "ORDER_NOT_FOUND" || message === "ORDER_DETAILS_NOT_FOUND" || message === "ORDER_ITEMS_NOT_FOUND") return 404;
  if (message === "ORDER_NOT_PAYABLE" || message === "ORDER_PRICE_MISMATCH") return 409;
  return 500;
}

router.post("/storefront/payments/robokassa/test", (req, res, next) => {
  if (piiCollectionEnabled() || !testModeEnabled()) {
    res.status(404).json({ error: "Этот тестовый маршрут недоступен." });
    return;
  }
  const { items } = req.body ?? {};
  if (
    !Array.isArray(items)
    || items.length === 0
    || items.length > 20
    || items.some((item: unknown) =>
      !item
      || typeof item !== "object"
      || typeof (item as { productId?: unknown }).productId !== "string"
      || !Number.isSafeInteger((item as { quantity?: unknown }).quantity)
      || Number((item as { quantity: number }).quantity) < 1
      || Number((item as { quantity: number }).quantity) > 10,
    )
  ) {
    res.status(400).json({ error: "Укажите товары и количество для тестового платежа." });
    return;
  }

  try {
    const config = getRobokassaConfig();
    const settings = getFiscalSettings();
    const receiptItems = productReceiptItems(
      items as Array<{ productId: string; quantity: number }>,
      0,
      settings.tax,
    );
    const amountRub = amountFromReceiptItems(receiptItems);
    const receiptJson = buildRobokassaReceipt(receiptItems, settings);
    cleanExpiredTestInvoices();
    const invoiceId = randomInt(1, 2_000_000_000);
    testInvoices.set(invoiceId, { amountRub, expiresAt: Date.now() + 30 * 60 * 1000 });
    const paymentForm = createRobokassaPaymentForm({
      config,
      invoiceId,
      amountRub,
      description: "Тестовый заказ ALTAMO",
      receiptJson,
      email: "test@example.com",
    });
    res.set("Cache-Control", "no-store").json({ testMode: true, paymentForm });
  } catch (error) {
    if (paymentSetupError(error, res)) return;
    if (error instanceof Error && error.message.startsWith("Catalog price or name")) {
      res.status(400).json({ error: "В тестовом заказе есть товар без утверждённой цены." });
      return;
    }
    next(error);
  }
});

router.post("/storefront/payments/robokassa/create", async (req, res, next) => {
  if (!piiCollectionEnabled()) {
    res.status(503).json({ error: "Создание платёжных заказов включится только на подготовленном российском сервере." });
    return;
  }
  if (!testModeEnabled() && !livePaymentsEnabled()) {
    res.status(503).json({ error: "Рабочий режим Robokassa не разрешён." });
    return;
  }
  const orderId = req.body?.orderId;
  const idempotencyKey = requestIdempotencyKey(req);
  if (typeof orderId !== "string" || !idempotencyKey) {
    res.status(400).json({ error: "Укажите заказ и корректный ключ идемпотентности." });
    return;
  }

  try {
    const config = getRobokassaConfig();
    const settings = getFiscalSettings();
    const { order, details, items, receiptItems } = await loadOrderPaymentData(orderId);
    const receiptJson = buildRobokassaReceipt(receiptItems, settings);
    let payment;

    try {
      payment = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(74192064)`);
        const [sameKey] = await tx
          .select()
          .from(robokassaPayments)
          .where(eq(robokassaPayments.idempotencyKey, idempotencyKey))
          .limit(1);
        if (sameKey) {
          if (
            sameKey.orderId !== order.id
            || sameKey.amountRub !== details.totalAmountRub
            || sameKey.receiptJson !== receiptJson
          ) throw new Error("PAYMENT_IDEMPOTENCY_KEY_REUSED");
          if (sameKey.paymentStatus !== "pending") throw new Error(`PAYMENT_ALREADY_${sameKey.paymentStatus.toUpperCase()}`);
          return sameKey;
        }

        const [pending] = await tx
          .select()
          .from(robokassaPayments)
          .where(and(
            eq(robokassaPayments.orderId, order.id),
            eq(robokassaPayments.paymentStatus, "pending"),
          ))
          .limit(1);
        if (pending) {
          if (pending.amountRub !== details.totalAmountRub || pending.receiptJson !== receiptJson) {
            throw new Error("PAYMENT_ORDER_CHANGED");
          }
          return pending;
        }

        const [created] = await tx
          .insert(robokassaPayments)
          .values({
            id: randomUUID(),
            orderId: order.id,
            idempotencyKey,
            amountRub: details.totalAmountRub,
            receiptJson,
            paymentStatus: "pending",
          })
          .returning();
        return created;
      });
    } catch (error) {
      if (error instanceof Error && ["PAYMENT_IDEMPOTENCY_KEY_REUSED", "PAYMENT_ORDER_CHANGED"].includes(error.message)) {
        res.status(409).json({ error: "Повторный платёж не создан: данные заказа изменились или ключ уже использован." });
        return;
      }
      if (error instanceof Error && error.message.startsWith("PAYMENT_ALREADY_")) {
        res.status(409).json({ error: "Для этого заказа уже есть завершённая платёжная попытка." });
        return;
      }
      throw error;
    }

    const paymentForm = createRobokassaPaymentForm({
      config,
      invoiceId: payment.invoiceId,
      amountRub: payment.amountRub,
      description: "Оплата заказа ALTAMO",
      receiptJson: payment.receiptJson,
      email: details.email,
    });
    res.set("Cache-Control", "no-store").json({
      testMode: config.testMode,
      paymentId: payment.id,
      paymentForm,
      itemCount: items.length,
    });
  } catch (error) {
    if (paymentSetupError(error, res)) return;
    if (error instanceof Error) {
      const status = statusCodeForPaymentError(error.message);
      if (status !== 500) {
        res.status(status).json({ error: "Заказ не прошёл проверку перед оплатой." });
        return;
      }
    }
    next(error);
  }
});

async function processResultNotification(payload: Record<string, unknown>, res: Response) {
  if (!piiCollectionEnabled()) {
    if (testModeEnabled()) {
      const invoiceId = typeof payload.InvId === "string" ? Number(payload.InvId) : NaN;
      const amount = typeof payload.OutSum === "string" ? rubleAmountFromRobokassa(payload.OutSum) : null;
      const invoice = testInvoices.get(invoiceId);
      const config = getRobokassaConfig();
      if (
        invoice
        && amount === invoice.amountRub
        && verifyRobokassaResultSignature(payload, config.password2, config.hashAlgorithm)
      ) {
        res.type("text/plain").send(`OK${invoiceId}`);
        return;
      }
    }
    res.status(503).type("text/plain").send("Personal-data order handling is disabled.");
    return;
  }

  const config = getRobokassaConfig();
  if (!verifyRobokassaResultSignature(payload, config.password2, config.hashAlgorithm)) {
    res.status(400).type("text/plain").send("Invalid signature");
    return;
  }
  const invoiceId = Number(payload.InvId);
  const amountRub = typeof payload.OutSum === "string" ? rubleAmountFromRobokassa(payload.OutSum) : null;
  if (!Number.isSafeInteger(invoiceId) || amountRub === null) {
    res.status(400).type("text/plain").send("Invalid payment data");
    return;
  }

  try {
    const accepted = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(74192064)`);
      const [payment] = await tx
        .select()
        .from(robokassaPayments)
        .where(eq(robokassaPayments.invoiceId, invoiceId))
        .limit(1);
      if (!payment || payment.amountRub !== amountRub) return false;
      if (isRobokassaResultAlreadyApplied(payment.paymentStatus)) {
        return true;
      }
      if (payment.paymentStatus !== "pending") return false;

      await tx
        .update(robokassaPayments)
        .set({ paymentStatus: "succeeded", updatedAt: new Date() })
        .where(eq(robokassaPayments.id, payment.id));
      await tx
        .update(orderCustomerDetails)
        .set({
          paymentProvider: "robokassa",
          paymentStatus: "succeeded",
          externalPaymentId: String(invoiceId),
        })
        .where(eq(orderCustomerDetails.orderId, payment.orderId));
      return true;
    });

    if (!accepted) {
      res.status(409).type("text/plain").send("Payment not found or amount mismatch");
      return;
    }
    res.type("text/plain").send(`OK${invoiceId}`);
  } catch {
    res.status(500).type("text/plain").send("Payment notification processing failed");
  }
}

router.post("/storefront/payments/robokassa/result", (req, res, next) => {
  void processResultNotification(req.body ?? {}, res).catch(next);
});
router.get("/storefront/payments/robokassa/result", (req, res, next) => {
  void processResultNotification(req.query as Record<string, unknown>, res).catch(next);
});

router.get("/storefront/owner/payments/robokassa/:orderId/status", requireOwner, async (req, res, next) => {
  if (!piiCollectionEnabled()) {
    res.status(503).json({ error: "Проверка заказа доступна только на российском рабочем сервере." });
    return;
  }
  if (testModeEnabled()) {
    res.status(409).json({ error: "Robokassa не предоставляет OpStateExt для тестовых платежей; используйте уведомление ResultURL." });
    return;
  }
  if (!livePaymentsEnabled()) {
    res.status(503).json({ error: "Проверка рабочих платежей не активирована." });
    return;
  }

  try {
    const config = getRobokassaConfig();
    const orderId = Array.isArray(req.params.orderId) ? req.params.orderId[0] : req.params.orderId;
    const [payment] = await db
      .select()
      .from(robokassaPayments)
      .where(eq(robokassaPayments.orderId, orderId))
      .orderBy(desc(robokassaPayments.createdAt))
      .limit(1);
    if (!payment) {
      res.status(404).json({ error: "Платёж не найден." });
      return;
    }
    const providerState = await getRobokassaOperationState({
      merchantLogin: config.merchantLogin,
      invoiceId: payment.invoiceId,
      password2: config.password2,
      hashAlgorithm: config.hashAlgorithm,
    });
    if (providerState.operationId && payment.operationId !== providerState.operationId) {
      await db.update(robokassaPayments)
        .set({ operationId: providerState.operationId, updatedAt: new Date() })
        .where(eq(robokassaPayments.id, payment.id));
    }
    res.set("Cache-Control", "no-store").json({
      paymentStatus: payment.paymentStatus,
      invoiceId: payment.invoiceId,
      providerStateCode: providerState.stateCode,
      providerStatus: robokassaOperationStatusFromCode(providerState.stateCode),
      providerOperationId: providerState.operationId,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/storefront/owner/payments/robokassa/:paymentId/refunds", requireOwner, async (req, res, next) => {
  if (!piiCollectionEnabled() || !livePaymentsEnabled()) {
    res.status(503).json({ error: "Возвраты не вызываются из тестовой среды и не активированы для рабочих платежей." });
    return;
  }
  const idempotencyKey = requestIdempotencyKey(req);
  if (!idempotencyKey) {
    invalidRequestKey(res);
    return;
  }

  try {
    const config = getRobokassaConfig();
    const { tax } = getFiscalSettings();
    if (!config.password3) {
      res.status(503).json({ error: "Для API возвратов требуется отдельный Robokassa Password3." });
      return;
    }
    const paymentId = Array.isArray(req.params.paymentId) ? req.params.paymentId[0] : req.params.paymentId;
    const [payment] = await db.select().from(robokassaPayments).where(eq(robokassaPayments.id, paymentId)).limit(1);
    if (!payment || !["succeeded", "partially_refunded"].includes(payment.paymentStatus)) {
      res.status(409).json({ error: "Возврат возможен только по подтверждённому платежу." });
      return;
    }
    const [details] = await db
      .select()
      .from(orderCustomerDetails)
      .where(eq(orderCustomerDetails.orderId, payment.orderId))
      .limit(1);
    const orderItems = await db
      .select()
      .from(inventoryOrderItems)
      .where(eq(inventoryOrderItems.orderId, payment.orderId));
    if (!details || orderItems.length === 0) {
      res.status(409).json({ error: "Не удалось восстановить состав исходного заказа для возврата." });
      return;
    }
    const isPartial = req.body?.amountRub !== undefined;
    const requestedItems = isPartial ? req.body?.items : orderItems.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
    }));
    if (
      !Array.isArray(requestedItems)
      || requestedItems.length === 0
      || requestedItems.length > orderItems.length
      || requestedItems.some((item: unknown) =>
        !item
        || typeof item !== "object"
        || typeof (item as { productId?: unknown }).productId !== "string"
        || !Number.isSafeInteger((item as { quantity?: unknown }).quantity)
        || Number((item as { quantity: number }).quantity) < 1,
      )
    ) {
      res.status(400).json({ error: "Для частичного возврата укажите позиции и их количество." });
      return;
    }

    const normalizedItems = [...requestedItems as Array<{ productId: string; quantity: number }>]
      .sort((left, right) => left.productId.localeCompare(right.productId));
    if (new Set(normalizedItems.map((item) => item.productId)).size !== normalizedItems.length) {
      res.status(400).json({ error: "Укажите каждую позицию возврата только один раз." });
      return;
    }
    const originalQuantities = new Map(orderItems.map((item) => [item.productId, item.quantity]));
    const refundItems = normalizedItems.map((item) => {
      const unitPrice = CATALOG_UNIT_PRICES_RUB[item.productId];
      const name = CATALOG_PRODUCT_NAMES[item.productId];
      if (!unitPrice || !name || item.quantity > (originalQuantities.get(item.productId) ?? 0)) {
        throw new Error("REFUND_ITEM_INVALID");
      }
      return {
        Name: name,
        Quantity: item.quantity,
        Cost: unitPrice,
        Tax: tax,
        PaymentMethod: "FullPayment",
        PaymentObject: "Commodity",
      };
    });
    const productsRefundRub = normalizedItems.reduce(
      (total, item) => total + (CATALOG_UNIT_PRICES_RUB[item.productId] ?? 0) * item.quantity,
      0,
    );
    const includeDelivery = !isPartial || req.body?.includeDelivery === true;
    if (includeDelivery && details.deliveryCostRub > 0) {
      refundItems.push({
        Name: "Доставка",
        Quantity: 1,
        Cost: details.deliveryCostRub,
        Tax: tax,
        PaymentMethod: "FullPayment",
        PaymentObject: "Service",
      });
    }
    const amountRub = isPartial ? req.body.amountRub : productsRefundRub + details.deliveryCostRub;
    const expectedAmount = productsRefundRub + (includeDelivery || !isPartial ? details.deliveryCostRub : 0);
    if (
      !Number.isSafeInteger(amountRub)
      || amountRub <= 0
      || amountRub !== expectedAmount
      || amountRub > payment.amountRub - payment.refundedAmountRub
      || refundItems.some((item) => !item.Tax)
    ) {
      res.status(400).json({ error: "Сумма возврата не совпадает с исходными ценами и остатком платежа." });
      return;
    }

    let operationId = payment.operationId;
    if (!operationId) {
      const state = await getRobokassaOperationState({
        merchantLogin: config.merchantLogin,
        invoiceId: payment.invoiceId,
        password2: config.password2,
        hashAlgorithm: config.hashAlgorithm,
      });
      operationId = state.operationId;
      if (!operationId) {
        res.status(409).json({ error: "Robokassa ещё не вернула идентификатор операции для возврата." });
        return;
      }
      await db.update(robokassaPayments)
        .set({ operationId, updatedAt: new Date() })
        .where(eq(robokassaPayments.id, payment.id));
    }

    const fingerprint = JSON.stringify({
      paymentId,
      amountRub,
      items: normalizedItems,
      includeDelivery,
    });
    let refund: typeof robokassaRefunds.$inferSelect;
    let shouldSubmitRefund = false;
    try {
      const reservation = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(74192064)`);
        const [sameKey] = await tx
          .select()
          .from(robokassaRefunds)
          .where(eq(robokassaRefunds.idempotencyKey, idempotencyKey))
          .limit(1);
        if (sameKey) {
          if (sameKey.paymentId !== payment.id || sameKey.requestFingerprint !== fingerprint) {
            throw new Error("REFUND_IDEMPOTENCY_KEY_REUSED");
          }
          return { refund: sameKey, shouldSubmit: false };
        }
        const [sameRequest] = await tx
          .select()
          .from(robokassaRefunds)
          .where(eq(robokassaRefunds.requestFingerprint, fingerprint))
          .limit(1);
        if (sameRequest) return { refund: sameRequest, shouldSubmit: false };
        const [latestPayment] = await tx
          .select()
          .from(robokassaPayments)
          .where(eq(robokassaPayments.id, payment.id))
          .limit(1);
        const existingRefunds = await tx
          .select({
            requestFingerprint: robokassaRefunds.requestFingerprint,
            amountRub: robokassaRefunds.amountRub,
            status: robokassaRefunds.status,
          })
          .from(robokassaRefunds)
          .where(and(
            eq(robokassaRefunds.paymentId, payment.id),
            inArray(robokassaRefunds.status, ["pending", "succeeded"]),
          ));
        if (!isPartial && existingRefunds.length > 0) {
          throw new Error("REFUND_ALREADY_STARTED");
        }
        const alreadyRefundedQuantities = new Map<string, number>();
        let deliveryAlreadyRefunded = false;
        for (const existing of existingRefunds) {
          let previousRequest: {
            paymentId?: unknown;
            items?: unknown;
            includeDelivery?: unknown;
          };
          try {
            previousRequest = JSON.parse(existing.requestFingerprint);
          } catch {
            throw new Error("REFUND_HISTORY_UNREADABLE");
          }
          if (
            previousRequest.paymentId !== payment.id
            || !Array.isArray(previousRequest.items)
            || typeof previousRequest.includeDelivery !== "boolean"
          ) {
            throw new Error("REFUND_HISTORY_UNREADABLE");
          }
          for (const previousItem of previousRequest.items) {
            if (
              !previousItem
              || typeof previousItem !== "object"
              || typeof (previousItem as { productId?: unknown }).productId !== "string"
              || !Number.isSafeInteger((previousItem as { quantity?: unknown }).quantity)
              || Number((previousItem as { quantity: number }).quantity) < 1
            ) {
              throw new Error("REFUND_HISTORY_UNREADABLE");
            }
            const productId = (previousItem as { productId: string }).productId;
            const quantity = Number((previousItem as { quantity: number }).quantity);
            alreadyRefundedQuantities.set(
              productId,
              (alreadyRefundedQuantities.get(productId) ?? 0) + quantity,
            );
          }
          deliveryAlreadyRefunded ||= previousRequest.includeDelivery;
        }
        if (normalizedItems.some((item) =>
          item.quantity + (alreadyRefundedQuantities.get(item.productId) ?? 0)
            > (originalQuantities.get(item.productId) ?? 0),
        )) {
          throw new Error("REFUND_ITEM_ALREADY_REFUNDED");
        }
        if (includeDelivery && deliveryAlreadyRefunded) {
          throw new Error("REFUND_DELIVERY_ALREADY_REFUNDED");
        }
        const reservedRefundRub = existingRefunds
          .filter((existing) => existing.status === "pending")
          .reduce((total, existing) => total + existing.amountRub, 0);
        if (
          !latestPayment
          || amountRub > latestPayment.amountRub - latestPayment.refundedAmountRub - reservedRefundRub
        ) {
          throw new Error("REFUND_AMOUNT_EXCEEDED");
        }
        const [created] = await tx
          .insert(robokassaRefunds)
          .values({
            id: randomUUID(),
            paymentId: payment.id,
            idempotencyKey,
            requestFingerprint: fingerprint,
            amountRub,
            status: "pending",
          })
          .returning();
        return { refund: created, shouldSubmit: true };
      });
      refund = reservation.refund;
      shouldSubmitRefund = reservation.shouldSubmit;
    } catch (error) {
      if (error instanceof Error && error.message === "REFUND_IDEMPOTENCY_KEY_REUSED") {
        res.status(409).json({ error: "Этот ключ возврата уже использован для другого запроса." });
        return;
      }
      if (error instanceof Error && error.message === "REFUND_AMOUNT_EXCEEDED") {
        res.status(409).json({ error: "Сумма возвратов превысит сумму оплаченного заказа." });
        return;
      }
      if (error instanceof Error && error.message === "REFUND_ITEM_ALREADY_REFUNDED") {
        res.status(409).json({ error: "Количество возврата превышает ещё не возвращённое количество товара." });
        return;
      }
      if (error instanceof Error && error.message === "REFUND_DELIVERY_ALREADY_REFUNDED") {
        res.status(409).json({ error: "Стоимость доставки уже включена в другой возврат." });
        return;
      }
      if (error instanceof Error && error.message === "REFUND_ALREADY_STARTED") {
        res.status(409).json({ error: "После частичного возврата укажите оставшиеся позиции и сумму отдельным запросом." });
        return;
      }
      if (error instanceof Error && error.message === "REFUND_HISTORY_UNREADABLE") {
        res.status(409).json({ error: "Историю возвратов нельзя сверить автоматически; проверьте её в кабинете Robokassa." });
        return;
      }
      throw error;
    }

    if (refund.requestId) {
      res.set("Cache-Control", "no-store").json({ requestId: refund.requestId, status: refund.status });
      return;
    }
    if (!shouldSubmitRefund) {
      if (refund.status === "pending") {
        res.status(202).set("Cache-Control", "no-store").json({
          status: "pending",
          message: "Заявка уже отправляется или ожидает сверки; повторный запрос в Robokassa не выполнен.",
        });
        return;
      }
      res.status(409).json({ error: "Предыдущая заявка на возврат завершилась ошибкой; проверьте её в кабинете Robokassa." });
      return;
    }
    const refundPayload: Record<string, unknown> = { OpKey: operationId, InvoiceItems: refundItems };
    if (isPartial) refundPayload.RefundSum = Number(amountRub.toFixed(2));
    const jwt = createRobokassaRefundJwt(refundPayload, config.password3);
    const response = await fetch("https://services.robokassa.ru/RefundService/Refund/Create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(jwt),
    });
    const responseBody = await response.json() as { success?: boolean; requestId?: string | null; message?: string };
    if (!response.ok || responseBody.success !== true || !responseBody.requestId) {
      await db.update(robokassaRefunds)
        .set({ status: "failed", updatedAt: new Date() })
        .where(eq(robokassaRefunds.id, refund.id));
      res.status(502).json({ error: "Robokassa не приняла заявку на возврат.", providerMessage: responseBody.message ?? null });
      return;
    }
    await db.update(robokassaRefunds)
      .set({ requestId: responseBody.requestId, updatedAt: new Date() })
      .where(eq(robokassaRefunds.id, refund.id));
    res.set("Cache-Control", "no-store").json({ requestId: responseBody.requestId, status: "pending" });
  } catch (error) {
    if (error instanceof Error && error.message === "REFUND_ITEM_INVALID") {
      res.status(400).json({ error: "Позиция возврата не входит в исходный заказ или имеет неверное количество." });
      return;
    }
    next(error);
  }
});

router.get("/storefront/owner/payments/robokassa/refunds/:requestId", requireOwner, async (req, res, next) => {
  if (!piiCollectionEnabled() || !livePaymentsEnabled()) {
    res.status(503).json({ error: "Проверка статуса возврата не активирована." });
    return;
  }
  try {
    const requestId = Array.isArray(req.params.requestId) ? req.params.requestId[0] : req.params.requestId;
    const [refund] = await db.select().from(robokassaRefunds).where(eq(robokassaRefunds.requestId, requestId)).limit(1);
    if (!refund) {
      res.status(404).json({ error: "Заявка на возврат не найдена." });
      return;
    }
    const response = await fetch(
      `https://services.robokassa.ru/RefundService/Refund/GetState?id=${encodeURIComponent(requestId)}`,
    );
    if (!response.ok) throw new Error(`Robokassa refund state returned HTTP ${response.status}.`);
    const state = await response.json() as { requestId?: string; amount?: number; label?: string };
    if (typeof state.label !== "string") {
      throw new Error("Robokassa returned an unreadable refund status.");
    }
    const providerStatus = robokassaRefundStatusFromProviderLabel(state.label);
    if (
      providerStatus === "succeeded"
      && !robokassaRefundAmountMatches(state.amount, refund.amountRub)
    ) {
      res.status(502).json({ error: "Сумма подтверждённого возврата не совпала с заявкой." });
      return;
    }
    const updatedRefund = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(74192064)`);
      const [latestRefund] = await tx
        .select()
        .from(robokassaRefunds)
        .where(eq(robokassaRefunds.id, refund.id))
        .limit(1);
      if (!latestRefund || latestRefund.status !== "pending") return latestRefund ?? refund;

      const [payment] = await tx
        .select()
        .from(robokassaPayments)
        .where(eq(robokassaPayments.id, latestRefund.paymentId))
        .limit(1);
      if (!payment) throw new Error("Robokassa refund payment was not found.");

      if (providerStatus === "succeeded") {
        const refundedAmountRub = payment.refundedAmountRub + latestRefund.amountRub;
        if (refundedAmountRub > payment.amountRub) {
          throw new Error("Robokassa confirmed refunds exceed the original payment.");
        }
        const paymentStatus = refundedAmountRub === payment.amountRub ? "refunded" : "partially_refunded";
        await tx.update(robokassaPayments)
          .set({ refundedAmountRub, paymentStatus, updatedAt: new Date() })
          .where(eq(robokassaPayments.id, payment.id));
        if (paymentStatus === "refunded") {
          await tx.update(orderCustomerDetails)
            .set({ paymentStatus: "refunded" })
            .where(eq(orderCustomerDetails.orderId, payment.orderId));
        }
      }
      const [updated] = await tx.update(robokassaRefunds)
        .set({ status: providerStatus, updatedAt: new Date() })
        .where(eq(robokassaRefunds.id, latestRefund.id))
        .returning();
      return updated;
    });
    res.set("Cache-Control", "no-store").json({
      refundId: refund.id,
      status: updatedRefund.status,
      providerState: state,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/storefront/owner/payments/robokassa/:orderId/receipt", requireOwner, async (req, res, next) => {
  if (!piiCollectionEnabled() || !livePaymentsEnabled()) {
    res.status(503).json({ error: "Проверка фискальных чеков не активирована." });
    return;
  }
  const fiscalShopIdentifier = process.env.ROBOKASSA_FISCAL_SHOP_IDENTIFIER?.trim();
  if (!fiscalShopIdentifier) {
    res.status(503).json({ error: "Не задан идентификатор магазина для API фискальных чеков." });
    return;
  }
  try {
    const config = getRobokassaConfig();
    const orderId = Array.isArray(req.params.orderId) ? req.params.orderId[0] : req.params.orderId;
    const [payment] = await db.select().from(robokassaPayments).where(eq(robokassaPayments.orderId, orderId)).orderBy(desc(robokassaPayments.createdAt)).limit(1);
    if (!payment?.operationId) {
      res.status(409).json({ error: "Сначала проверьте платёж и сохраните идентификатор операции Robokassa." });
      return;
    }
    const jwt = createRobokassaFiscalJwt({
      ShopLocator: { Identifier: fiscalShopIdentifier },
      ReceiptLocators: [{ OpKey: payment.operationId }],
    }, config.merchantLogin, config.password1);
    const response = await fetch("https://services.robokassa.ru/Fiscalization.Api.External/Receipt/List", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(jwt),
    });
    if (!response.ok) throw new Error(`Robokassa fiscal status returned HTTP ${response.status}.`);
    const fiscalResponse = await response.json();
    res.set("Cache-Control", "no-store").json({ receipt: fiscalResponse });
  } catch (error) {
    next(error);
  }
});

export default router;
