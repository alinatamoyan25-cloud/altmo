import { createHmac, createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { Router, type IRouter, type RequestHandler } from "express";
import {
  db,
  inventoryOrderAllocations,
  inventoryOrderItems,
  inventoryOrders,
  orderEmailNotifications,
  orderCustomerDetails,
  orderPhotoRequests,
  orderContactPreferences,
  orderDeliveryTerms,
  productBundleComponents,
  productBundleLimits,
  productInventory,
} from "@workspace/db";
import {
  availableQuantity,
  bundleLimitMapFromRows,
  bundleMapFromRows,
  expandOrderNeeds,
  orderableQuantity,
} from "../lib/stock";
import {
  notificationTypeForOrderStatus,
  ownerOrderStatuses,
  resolveOwnerOrderStatus,
  type OwnerOrderStatus,
} from "../lib/order-workflow";
import { orderProcessingEnabled, piiCollectionEnabled } from "../lib/processing-gates";
import { finalReceiptsByOrder, recordHandover, runFinalReceiptQueue } from "../lib/final-receipt-server";
import { checkoutDeliveryTerms, quoteCatalogOrder, type CheckoutDeliveryMethod } from "../lib/order-quote";
import { parsePhotoContact, type PhotoContact } from "../lib/photo-contact";
import { ensureOrderPhotoRequestSchema, photoRequestsByOrder } from "../lib/order-photo-requests";
import { contactPreferencesByOrder, ensureOrderContactSchema } from "../lib/order-contact-preferences";
import { parseContactPreference, type ContactPreference } from "../lib/contact-preference";
import { deliveryTermsByOrder, ensureOrderDeliveryTermsSchema } from "../lib/order-delivery-terms";

const router: IRouter = Router();
const ownerCookieName = "altamo_owner_session";
const sessionDurationSeconds = 8 * 60 * 60;
const loginWindowMs = 15 * 60 * 1000;
const maxLoginAttempts = 10;
const failedLogins = new Map<string, { count: number; startedAt: number }>();

function sessionSignature(expiresAt: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not configured");
  return createHmac("sha256", secret).update(expiresAt).digest("base64url");
}

function isOwnerSessionValid(token: unknown): boolean {
  if (typeof token !== "string") return false;
  const [expiresAt, signature, extra] = token.split(".");
  if (!expiresAt || !signature || extra !== undefined) return false;
  if (!/^\d+$/.test(expiresAt) || Number(expiresAt) <= Math.floor(Date.now() / 1000)) return false;

  const expected = Buffer.from(sessionSignature(expiresAt));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export const requireOwner: RequestHandler = (req, res, next) => {
  if (!isOwnerSessionValid(req.cookies?.[ownerCookieName])) {
    res.status(401).json({ error: "Требуется вход владельца" });
    return;
  }
  next();
};

function resolveOwnerCookiePolicy() {
  const rawSameSite = (process.env.COOKIE_SAMESITE ?? "").toLowerCase();
  const sameSite: "strict" | "lax" | "none" =
    rawSameSite === "none" || rawSameSite === "lax" || rawSameSite === "strict"
      ? rawSameSite
      : "strict";
  const secure = sameSite === "none" ? true : process.env.NODE_ENV === "production";
  return { sameSite, secure };
}

function setOwnerCookie(res: Parameters<RequestHandler>[1], expiresAt: string) {
  const token = `${expiresAt}.${sessionSignature(expiresAt)}`;
  const { sameSite, secure } = resolveOwnerCookiePolicy();
  res.cookie(ownerCookieName, token, {
    httpOnly: true,
    secure,
    sameSite,
    path: "/api",
    maxAge: sessionDurationSeconds * 1000,
  });
}

function clearOwnerCookie(res: Parameters<RequestHandler>[1]) {
  const { sameSite, secure } = resolveOwnerCookiePolicy();
  res.clearCookie(ownerCookieName, {
    httpOnly: true,
    secure,
    sameSite,
    path: "/api",
  });
}

function validQuantity(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 10000;
}

const ensuredSingleCopyDefaultsPromise = db
  .insert(productInventory)
  .values({ productId: "68", quantity: 1 })
  .onConflictDoNothing()
  .catch(() => undefined);

export async function readInventoryStatus() {
  await ensuredSingleCopyDefaultsPromise;
  const [stockRows, componentRows, limitRows] = await Promise.all([
    db.select().from(productInventory),
    db.select().from(productBundleComponents),
    db.select().from(productBundleLimits),
  ]);
  const stock = new Map(stockRows.map((row) => [row.productId, row.quantity]));
  const bundles = bundleMapFromRows(componentRows);
  const maxQuantities = bundleLimitMapFromRows(limitRows);
  const productIds = new Set([...stock.keys(), ...bundles.keys()]);
  const soldOutIds: string[] = [];
  const singleCopyIds: string[] = [];

  for (const productId of productIds) {
    const quantity = availableQuantity(productId, bundles, stock, maxQuantities);
    if (quantity === null) continue;
    if (quantity === 0) soldOutIds.push(productId);
    if (quantity === 1) singleCopyIds.push(productId);
  }

  return { soldOutIds, singleCopyIds };
}

router.get("/inventory/status", async (_req, res, next) => {
  try {
    const status = await readInventoryStatus();
    res.set("Cache-Control", "no-store").json(status);
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/check", async (req, res, next) => {
  const { productId, quantity, others = [] } = req.body ?? {};
  if (
    !Array.isArray(others)
    || others.length > 100
    || others.some((item) =>
      !item || typeof item.productId !== "string" || !validQuantity(item.quantity))
    || 
    typeof productId !== "string"
    || !productId
    || !Number.isSafeInteger(quantity)
    || quantity < 1
    || quantity > 10000
  ) {
    res.status(400).json({ error: "Укажите товар и корректное количество" });
    return;
  }

  try {
    const [stockRows, componentRows, limitRows] = await Promise.all([
      db.select().from(productInventory),
      db.select().from(productBundleComponents),
      db.select().from(productBundleLimits),
    ]);
    const stock = new Map(stockRows.map((row) => [row.productId, row.quantity]));
    const bundles = bundleMapFromRows(componentRows);
    const maxQuantities = bundleLimitMapFromRows(limitRows);
    const available = orderableQuantity(productId, bundles, stock, maxQuantities, others);
    const allowed = quantity <= available;
    // The number is disclosed only at the limit, to correct an outdated cart.
    res.set("Cache-Control", "no-store").json(allowed ? { allowed } : { allowed, maxQuantity: available });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/owner/login", (req, res) => {
  const adminPassword = process.env.ALTAMO_ADMIN_PASSWORD;
  const sessionSecret = process.env.SESSION_SECRET;
  if (!adminPassword || !sessionSecret) {
    res.status(503).json({ error: "Доступ владельца ещё не настроен" });
    return;
  }

  const address = req.ip ?? "unknown";
  const now = Date.now();
  const attempts = failedLogins.get(address);
  if (attempts && now - attempts.startedAt < loginWindowMs && attempts.count >= maxLoginAttempts) {
    res.status(429).json({ error: "Слишком много попыток. Попробуйте позже." });
    return;
  }

  const supplied = req.body?.password;
  if (typeof supplied !== "string") {
    res.status(400).json({ error: "Введите пароль" });
    return;
  }

  const suppliedHash = createHash("sha256").update(supplied).digest();
  const expectedHash = createHash("sha256").update(adminPassword).digest();
  if (!timingSafeEqual(suppliedHash, expectedHash)) {
    if (!attempts || now - attempts.startedAt >= loginWindowMs) {
      failedLogins.set(address, { count: 1, startedAt: now });
    } else {
      failedLogins.set(address, { ...attempts, count: attempts.count + 1 });
    }
    res.status(401).json({ error: "Неверный пароль" });
    return;
  }

  failedLogins.delete(address);
  const expiresAt = String(Math.floor(now / 1000) + sessionDurationSeconds);
  setOwnerCookie(res, expiresAt);
  res.set("Cache-Control", "no-store").json({ authenticated: true });
});

router.post("/inventory/owner/logout", (_req, res) => {
  clearOwnerCookie(res);
  res.json({ authenticated: false });
});

router.get("/inventory/owner", requireOwner, async (_req, res, next) => {
  try {
    const [rows, componentRows, limitRows] = await Promise.all([
      db.select().from(productInventory),
      db.select().from(productBundleComponents),
      db.select().from(productBundleLimits),
    ]);
    const stock = new Map(rows.map((row) => [row.productId, row.quantity]));
    const bundles = bundleMapFromRows(componentRows);
    const maxQuantities = bundleLimitMapFromRows(limitRows);
    const bundleAvailability = [...bundles].map(([bundleProductId, components]) => ({
      bundleProductId,
      components,
      maxQuantity: maxQuantities.get(bundleProductId) ?? null,
      availableQuantity: availableQuantity(bundleProductId, bundles, stock, maxQuantities),
    }));
    res.set("Cache-Control", "no-store").json({ items: rows, bundles: bundleAvailability });
  } catch (error) {
    next(error);
  }
});

router.get("/inventory/owner/bundles", requireOwner, async (_req, res, next) => {
  try {
    const [rows, stockRows, limitRows] = await Promise.all([
      db.select().from(productBundleComponents),
      db.select().from(productInventory),
      db.select().from(productBundleLimits),
    ]);
    const bundles = bundleMapFromRows(rows);
    const stock = new Map(stockRows.map((row) => [row.productId, row.quantity]));
    const maxQuantities = bundleLimitMapFromRows(limitRows);
    res.set("Cache-Control", "no-store").json({
      bundles: [...bundles].map(([bundleProductId, components]) => ({
        bundleProductId,
        components,
        maxQuantity: maxQuantities.get(bundleProductId) ?? null,
        availableQuantity: availableQuantity(bundleProductId, bundles, stock, maxQuantities),
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.put("/inventory/owner/:productId", requireOwner, async (req, res, next) => {
  const productId = Array.isArray(req.params.productId)
    ? req.params.productId[0]
    : req.params.productId;
  const { quantity } = req.body ?? {};
  if (!productId || !validQuantity(quantity)) {
    res.status(400).json({ error: "Количество должно быть целым числом от 0 до 10000" });
    return;
  }

  try {
    const item = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(74192063)`);
      const [bundle] = await tx
        .select({ bundleProductId: productBundleComponents.bundleProductId })
        .from(productBundleComponents)
        .where(eq(productBundleComponents.bundleProductId, productId))
        .limit(1);
      if (bundle) throw new Error("BUNDLE_STOCK_IS_DERIVED");

      const [saved] = await tx
        .insert(productInventory)
        .values({ productId, quantity })
        .onConflictDoUpdate({
          target: productInventory.productId,
          set: { quantity, updatedAt: new Date() },
        })
        .returning();
      return saved;
    });
    res.set("Cache-Control", "no-store").json({ item });
  } catch (error) {
    if (error instanceof Error && error.message === "BUNDLE_STOCK_IS_DERIVED") {
      res.status(409).json({ error: "Остаток комплекта рассчитывается по его составу" });
      return;
    }
    next(error);
  }
});

router.put("/inventory/owner/:bundleProductId/components", requireOwner, async (req, res, next) => {
  const bundleProductId = Array.isArray(req.params.bundleProductId)
    ? req.params.bundleProductId[0]
    : req.params.bundleProductId;
  const { components, maxQuantity } = req.body ?? {};
  const hasMaxQuantity = Object.hasOwn(req.body ?? {}, "maxQuantity");

  if (
    !bundleProductId
    || !Array.isArray(components)
    || components.length > 30
    || components.some((component) =>
      !component
      || typeof component.componentProductId !== "string"
      || !component.componentProductId
      || component.componentProductId === bundleProductId
      || !Number.isSafeInteger(component.quantityPerBundle)
      || component.quantityPerBundle < 1
      || component.quantityPerBundle > 10000
    )
    || (hasMaxQuantity && maxQuantity !== null && !validQuantity(maxQuantity))
    || (components.length === 0 && hasMaxQuantity && maxQuantity !== null)
  ) {
    res.status(400).json({ error: "Проверьте состав комплекта, лимит и количество составляющих" });
    return;
  }

  const componentIds = components.map((component: { componentProductId: string }) => component.componentProductId);
  if (new Set(componentIds).size !== componentIds.length) {
    res.status(400).json({ error: "Один артикул можно добавить в состав только один раз" });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(74192063)`);
      const rows = await tx.select().from(productBundleComponents);
      const proposedRows = [
        ...rows.filter((row) => row.bundleProductId !== bundleProductId),
        ...components.map((component: { componentProductId: string; quantityPerBundle: number }) => ({
          bundleProductId,
          componentProductId: component.componentProductId,
          quantityPerBundle: component.quantityPerBundle,
        })),
      ];
      const proposedBundles = bundleMapFromRows(proposedRows);
      try {
        for (const productId of proposedBundles.keys()) {
          expandOrderNeeds([{ productId, quantity: 1 }], proposedBundles);
        }
      } catch (error) {
        if (error instanceof Error && error.message === "BUNDLE_COMPOSITION_CYCLE") {
          throw new Error("BUNDLE_COMPOSITION_CYCLE");
        }
        throw new Error("BUNDLE_QUANTITY_OVERFLOW");
      }

      await tx
        .delete(productBundleComponents)
        .where(eq(productBundleComponents.bundleProductId, bundleProductId));
      if (components.length > 0) {
        await tx.insert(productBundleComponents).values(
          components.map((component: { componentProductId: string; quantityPerBundle: number }) => ({
            bundleProductId,
            componentProductId: component.componentProductId,
            quantityPerBundle: component.quantityPerBundle,
          })),
        );
      }

      if (components.length === 0 || hasMaxQuantity) {
        await tx
          .delete(productBundleLimits)
          .where(eq(productBundleLimits.bundleProductId, bundleProductId));
        if (components.length > 0 && typeof maxQuantity === "number") {
          await tx.insert(productBundleLimits).values({
            bundleProductId,
            maxQuantity,
          });
        }
      }

      const [stockRows, limitRows] = await Promise.all([
        tx.select().from(productInventory),
        tx.select().from(productBundleLimits),
      ]);
      const stock = new Map(stockRows.map((row) => [row.productId, row.quantity]));
      const maxQuantities = bundleLimitMapFromRows(limitRows);
      return {
        bundleProductId,
        components: proposedBundles.get(bundleProductId) ?? [],
        maxQuantity: maxQuantities.get(bundleProductId) ?? null,
        availableQuantity: availableQuantity(bundleProductId, proposedBundles, stock, maxQuantities),
      };
    });
    res.set("Cache-Control", "no-store").json({ bundle: result });
  } catch (error) {
    if (error instanceof Error && error.message === "BUNDLE_COMPOSITION_CYCLE") {
      res.status(400).json({ error: "Состав не может образовывать циклическую связь" });
      return;
    }
    if (error instanceof Error && error.message === "BUNDLE_QUANTITY_OVERFLOW") {
      res.status(400).json({ error: "Слишком большое суммарное количество составляющих" });
      return;
    }
    next(error);
  }
});

router.get("/inventory/owner/orders", requireOwner, async (_req, res, next) => {
  try {
    const orders = await db
      .select()
      .from(inventoryOrders)
      .orderBy(desc(inventoryOrders.createdAt))
      .limit(100);
    const orderIds = orders.map((order) => order.id);
    const items = orderIds.length
      ? await db
        .select()
        .from(inventoryOrderItems)
        .where(inArray(inventoryOrderItems.orderId, orderIds))
      : [];
    const customerDetails = piiCollectionEnabled() && orderIds.length
      ? await db
        .select()
        .from(orderCustomerDetails)
        .where(inArray(orderCustomerDetails.orderId, orderIds))
      : [];
    const finalReceipts = await finalReceiptsByOrder(orderIds);
    const photoRequests = piiCollectionEnabled()
      ? await photoRequestsByOrder(orderIds)
      : new Map();
    const contactPreferences = piiCollectionEnabled()
      ? await contactPreferencesByOrder(orderIds)
      : new Map();
    const deliveryTerms = piiCollectionEnabled()
      ? await deliveryTermsByOrder(orderIds)
      : new Map();
    res.set("Cache-Control", "no-store").json({
      orders: orders.map((order) => ({
        id: order.id,
        inventoryStatus: order.status,
        orderStatus: resolveOwnerOrderStatus(
          order.orderStatus as OwnerOrderStatus | null,
          order.status as "reserved" | "completed" | "cancelled",
        ),
        trackingNumber: order.trackingNumber,
        additionalPhotosRequested: order.additionalPhotosRequested,
        createdAt: order.createdAt,
        items: items.filter((item) => item.orderId === order.id),
        customerDetails: customerDetails.find((details) => details.orderId === order.id) ?? null,
        photoRequest: photoRequests.get(order.id) ?? null,
        contactPreference: contactPreferences.get(order.id) ?? null,
        deliveryTerms: deliveryTerms.get(order.id) ?? null,
        finalReceipt: finalReceipts.get(order.id) ?? null,
      })),
    });
  } catch (error) {
    next(error);
  }
});

async function updateOwnerOrder(
  orderId: string,
  nextStatus: OwnerOrderStatus,
  trackingNumber: string | null | undefined,
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(74192063)`);
    const [order] = await tx
      .select()
      .from(inventoryOrders)
      .where(eq(inventoryOrders.id, orderId))
      .limit(1);
    if (!order) throw new Error("ORDER_NOT_FOUND");
    const currentStatus = resolveOwnerOrderStatus(
      order.orderStatus as OwnerOrderStatus | null,
      order.status as "reserved" | "completed" | "cancelled",
    );
    if (currentStatus === "cancelled" && nextStatus !== "cancelled") {
      throw new Error("ORDER_CANCELLED_LOCKED");
    }

    let reservationStatus = order.status;
    let cancelledAt = order.cancelledAt;
    let completedAt = order.completedAt;
    if (nextStatus === "cancelled" && order.status === "reserved") {
      const allocations = await tx
        .select()
        .from(inventoryOrderAllocations)
        .where(eq(inventoryOrderAllocations.orderId, orderId));
      for (const allocation of allocations) {
        await tx
          .insert(productInventory)
          .values({
            productId: allocation.productId,
            quantity: allocation.quantity,
          })
          .onConflictDoUpdate({
            target: productInventory.productId,
            set: {
              quantity: sql`${productInventory.quantity} + ${allocation.quantity}`,
              updatedAt: new Date(),
            },
          });
      }
      reservationStatus = "cancelled";
      cancelledAt = new Date();
    } else if (nextStatus === "received" && order.status === "reserved") {
      reservationStatus = "completed";
      completedAt = new Date();
    }

    const [updated] = await tx
      .update(inventoryOrders)
      .set({
        orderStatus: nextStatus,
        trackingNumber: trackingNumber === undefined ? order.trackingNumber : trackingNumber,
        status: reservationStatus,
        cancelledAt,
        completedAt,
      })
      .where(eq(inventoryOrders.id, orderId))
      .returning();

    if (currentStatus !== nextStatus) {
      const notificationType = notificationTypeForOrderStatus(nextStatus);
      if (notificationType) {
        await tx
          .insert(orderEmailNotifications)
          .values({
            id: randomUUID(),
            orderId,
            notificationType,
            status: "prepared",
          })
          .onConflictDoNothing({
            target: [orderEmailNotifications.orderId, orderEmailNotifications.notificationType],
          });
      }
    }

    if (!updated) throw new Error("ORDER_NOT_FOUND");
    // Confirmed handover queues the closing receipt in this same transaction.
    // Payment and shipment never do.
    if (nextStatus === "received" && currentStatus !== "received") {
      await recordHandover(tx, orderId);
    }
    return updated;
  });
}

function isOwnerOrderStatus(value: unknown): value is OwnerOrderStatus {
  return typeof value === "string" && ownerOrderStatuses.includes(value as OwnerOrderStatus);
}

function writeOrderUpdateError(error: unknown, res: Parameters<RequestHandler>[1], next: Parameters<RequestHandler>[2]) {
  if (error instanceof Error && error.message === "ORDER_NOT_FOUND") {
    res.status(404).json({ error: "Заказ не найден" });
    return;
  }
  if (error instanceof Error && error.message === "ORDER_CANCELLED_LOCKED") {
    res.status(409).json({ error: "Отменённый заказ нельзя открыть повторно. Оформите новый заказ." });
    return;
  }
  next(error);
}

router.patch("/inventory/owner/orders/:orderId", requireOwner, async (req, res, next) => {
  const orderId = Array.isArray(req.params.orderId) ? req.params.orderId[0] : req.params.orderId;
  const { orderStatus, trackingNumber } = req.body ?? {};
  if (!isOwnerOrderStatus(orderStatus)) {
    res.status(400).json({ error: "Выберите допустимый статус заказа" });
    return;
  }
  if (
    trackingNumber !== undefined
    && trackingNumber !== null
    && (
      typeof trackingNumber !== "string"
      || trackingNumber.trim().length > 80
      || (trackingNumber.trim() !== "" && !/^[A-Za-z0-9 -]+$/.test(trackingNumber.trim()))
    )
  ) {
    res.status(400).json({ error: "Трек-номер может содержать до 80 латинских букв, цифр, пробелов и дефисов" });
    return;
  }
  const normalizedTrackingNumber = trackingNumber === undefined
    ? undefined
    : typeof trackingNumber === "string" && trackingNumber.trim()
      ? trackingNumber.trim()
      : null;
  try {
    const updated = await updateOwnerOrder(orderId, orderStatus, normalizedTrackingNumber);
    if (orderStatus === "received") void runFinalReceiptQueue();
    const items = await db
      .select()
      .from(inventoryOrderItems)
      .where(eq(inventoryOrderItems.orderId, orderId));
    res.set("Cache-Control", "no-store").json({
      order: {
        id: updated.id,
        inventoryStatus: updated.status,
        orderStatus: resolveOwnerOrderStatus(
          updated.orderStatus as OwnerOrderStatus | null,
          updated.status as "reserved" | "completed" | "cancelled",
        ),
        trackingNumber: updated.trackingNumber,
        additionalPhotosRequested: updated.additionalPhotosRequested,
        createdAt: updated.createdAt,
        items,
      },
    });
  } catch (error) {
    writeOrderUpdateError(error, res, next);
  }
});

router.post("/inventory/owner/orders/:orderId/cancel", requireOwner, async (req, res, next) => {
  const orderId = Array.isArray(req.params.orderId) ? req.params.orderId[0] : req.params.orderId;
  try {
    const order = await updateOwnerOrder(orderId, "cancelled", undefined);
    res.set("Cache-Control", "no-store").json({ order });
  } catch (error) {
    writeOrderUpdateError(error, res, next);
  }
});

router.post("/inventory/owner/orders/:orderId/complete", requireOwner, async (req, res, next) => {
  const orderId = Array.isArray(req.params.orderId) ? req.params.orderId[0] : req.params.orderId;
  try {
    const order = await updateOwnerOrder(orderId, "received", undefined);
    void runFinalReceiptQueue();
    res.set("Cache-Control", "no-store").json({ order });
  } catch (error) {
    writeOrderUpdateError(error, res, next);
  }
});

router.post("/inventory/checkout", async (req, res, next) => {
  const {
    items,
    idempotencyKey,
    additionalPhotosRequested,
    deliveryMethod,
    fullName,
    firstName,
    lastName,
    phone,
    email,
    deliveryCity,
    deliveryAddress,
    consent,
    consentPolicyVersion,
    offerAccepted,
    offerVersion,
    photoContact,
    contactMethod,
    messenger,
  } = req.body ?? {};
  const isProduction = process.env.NODE_ENV === "production";
  // A page already open before the contact selector was released may still
  // complete with its original phone field. New checkouts use the named fields.
  const isLegacyContact = contactMethod === undefined && messenger === undefined;
  if (!orderProcessingEnabled()) {
    res.status(503).json({ error: "Оформление заказов отключено до отдельного запуска российской инфраструктуры." });
    return;
  }
  if (isProduction && !piiCollectionEnabled()) {
    res.status(503).json({ error: "Передача персональных данных и резервирование товаров отключены." });
    return;
  }
  if (additionalPhotosRequested !== undefined && typeof additionalPhotosRequested !== "boolean") {
    res.status(400).json({ error: "Выбор дополнительных фотографий некорректен" });
    return;
  }
  if (
    !Array.isArray(items)
    || items.length === 0
    || items.length > 100
    || items.some((item) =>
      !item
      || typeof item.productId !== "string"
      || !item.productId
      || !Number.isSafeInteger(item.quantity)
      || item.quantity < 1
      || item.quantity > 10000
    )
  ) {
    res.status(400).json({ error: "Состав заказа некорректен" });
    return;
  }
  let productionOrderDetails:
    | {
        fullName: string;
        deliveryTerms: ReturnType<typeof checkoutDeliveryTerms>;
        phone: string;
        email: string;
        deliveryMethod: CheckoutDeliveryMethod;
        deliveryCity: string;
        deliveryAddress: string;
        deliveryCostRub: number;
        itemsSubtotalRub: number;
        totalAmountRub: number;
        consentPolicyVersion: string;
        offerVersion: string;
      }
    | undefined;
  let contactPreference: ContactPreference | null = null;
  if (isProduction) {
    const activePrivacyVersion = process.env.ALTAMO_PRIVACY_POLICY_VERSION?.trim();
    const activeOfferVersion = process.env.ALTAMO_OFFER_VERSION?.trim();
    if (!activePrivacyVersion || !activeOfferVersion) {
      res.status(503).json({ error: "Версии утверждённых документов не настроены." });
      return;
    }
    if (
      typeof fullName !== "string"
      || !fullName.trim()
      || fullName.trim().length > 120
      || (!isLegacyContact && (typeof firstName !== "string" || !firstName.trim() || firstName.trim().length > 60))
      || (!isLegacyContact && (typeof lastName !== "string" || !lastName.trim() || lastName.trim().length > 60))
      || (isLegacyContact && (typeof phone !== "string" || !/^[+0-9() -]{6,32}$/.test(phone.trim())))
      || typeof email !== "string"
      || email.trim().length > 254
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      || typeof consentPolicyVersion !== "string"
      || consent !== true
      || consentPolicyVersion !== activePrivacyVersion
      || offerAccepted !== true
      || typeof offerVersion !== "string"
      || offerVersion !== activeOfferVersion
      || !["mkad", "pickup", "outside_mkad", "russia_cdek"].includes(deliveryMethod)
    ) {
      res.status(400).json({ error: "Проверьте контакты, условия получения и отдельные подтверждения документов." });
      return;
    }
    const method = deliveryMethod as CheckoutDeliveryMethod;
    if (!isLegacyContact) {
      contactPreference = parseContactPreference({ contactMethod, messenger, phone, deliveryMethod: method });
      if (!contactPreference) {
        res.status(400).json({ error: "Выберите способ связи и проверьте телефон и мессенджер." });
        return;
      }
    }
    let quote: ReturnType<typeof quoteCatalogOrder>;
    try {
      quote = quoteCatalogOrder(items as Array<{ productId: string; quantity: number }>, method);
    } catch (error) {
      if (error instanceof Error && error.message === "UNKNOWN_ORDER_PRODUCT") {
        res.status(400).json({ error: "В заказе есть товар без утверждённой цены." });
        return;
      }
      res.status(400).json({ error: "Состав заказа или расчёт суммы некорректен." });
      return;
    }
    if (
      method === "mkad"
      && (
        typeof deliveryCity !== "string"
        || deliveryCity.trim().toLocaleLowerCase("ru-RU") !== "москва"
      )
    ) {
      res.status(400).json({ error: "Укажите город Москва для курьерской доставки по МКАД." });
      return;
    }
    if (
      method !== "pickup"
      && (
        typeof deliveryCity !== "string"
        || !deliveryCity.trim()
        || deliveryCity.trim().length > 120
      )
    ) {
      res.status(400).json({ error: "Укажите город доставки." });
      return;
    }
    const city = method === "pickup" ? "Москва" : (deliveryCity as string).trim();
    const address = method === "pickup"
      ? "Самовывоз: Москва, Садовническая улица, д. 57, стр. 1"
      : typeof deliveryAddress === "string" ? deliveryAddress.trim() : "";
    if (method !== "pickup" && (!address || address.length > 500)) {
      res.status(400).json({ error: "Укажите адрес или пункт выдачи для доставки." });
      return;
    }
    productionOrderDetails = {
      fullName: fullName.trim(),
      phone: contactPreference ? contactPreference.phone : (phone as string).trim(),
      email: email.trim().toLowerCase(),
      deliveryMethod: method,
      deliveryCity: city,
      deliveryAddress: address,
      deliveryCostRub: quote.deliveryCostRub ?? 0,
      deliveryTerms: checkoutDeliveryTerms(quote.deliveryCostRub),
      itemsSubtotalRub: quote.itemsSubtotalRub,
      totalAmountRub: quote.totalAmountRub,
      consentPolicyVersion: activePrivacyVersion,
      offerVersion: activeOfferVersion,
    };
  }
  const includeAdditionalPhotos = additionalPhotosRequested === true;
  // Contacts are stored only on the Russian server, and only while the box is ticked.
  // A storefront page opened before this field existed sends none.
  let photoRequest: PhotoContact | null = null;
  if (productionOrderDetails && includeAdditionalPhotos) {
    // Photos go to the chosen channel; only an old page sends its own contact.
    photoRequest = parsePhotoContact(contactPreference
      ? {
        contactMethod: contactPreference.contactMethod,
        contactValue: contactPreference.contactMethod === "phone"
          ? contactPreference.phone
          : productionOrderDetails.email,
        messenger: contactPreference.messenger,
      }
      : photoContact);
    if (!photoRequest) {
      res.status(400).json({ error: "Проверьте, как прислать дополнительные фотографии." });
      return;
    }
  }

  const requestKey = idempotencyKey ?? randomUUID();
  if (
    typeof requestKey !== "string"
    || requestKey.length > 80
    || !/^[0-9a-f-]{36}$/i.test(requestKey)
  ) {
    res.status(400).json({ error: "Идентификатор оформления заказа некорректен" });
    return;
  }

  const requestedIds = items.map((item: { productId: string }) => item.productId);
  if (new Set(requestedIds).size !== requestedIds.length) {
    res.status(400).json({ error: "В заказе обнаружены повторяющиеся товары" });
    return;
  }

  try {
    if (photoRequest) await ensureOrderPhotoRequestSchema();
    if (contactPreference) await ensureOrderContactSchema();
    if (productionOrderDetails) await ensureOrderDeliveryTermsSchema();
    const orderId = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(74192063)`);
      const [existingOrder] = await tx
        .select()
        .from(inventoryOrders)
        .where(eq(inventoryOrders.idempotencyKey, requestKey))
        .limit(1);
      if (existingOrder) {
        const existingItems = await tx
          .select()
          .from(inventoryOrderItems)
          .where(eq(inventoryOrderItems.orderId, existingOrder.id));
        const sameItems = existingItems.length === items.length
          && existingOrder.additionalPhotosRequested === includeAdditionalPhotos
          && items.every((item: { productId: string; quantity: number }) =>
            existingItems.some((existing) =>
              existing.productId === item.productId && existing.quantity === item.quantity,
            ),
          );
        if (!sameItems) throw new Error("IDEMPOTENCY_KEY_REUSED");
        if (productionOrderDetails) {
          const [existingDetails] = await tx
            .select()
            .from(orderCustomerDetails)
            .where(eq(orderCustomerDetails.orderId, existingOrder.id))
            .limit(1);
          if (
            !existingDetails
            || existingDetails.fullName !== productionOrderDetails.fullName
            || existingDetails.phone !== productionOrderDetails.phone
            || existingDetails.email !== productionOrderDetails.email
            || existingDetails.deliveryMethod !== productionOrderDetails.deliveryMethod
            || existingDetails.deliveryCity !== productionOrderDetails.deliveryCity
            || existingDetails.deliveryAddress !== productionOrderDetails.deliveryAddress
            || existingDetails.deliveryCostRub !== productionOrderDetails.deliveryCostRub
            || existingDetails.itemsSubtotalRub !== productionOrderDetails.itemsSubtotalRub
            || existingDetails.totalAmountRub !== productionOrderDetails.totalAmountRub
            || existingDetails.consentPolicyVersion !== productionOrderDetails.consentPolicyVersion
            || existingDetails.offerVersion !== productionOrderDetails.offerVersion
          ) {
            throw new Error("IDEMPOTENCY_KEY_REUSED");
          }
        }
        if (contactPreference) {
          const [existingPreference] = await tx
            .select()
            .from(orderContactPreferences)
            .where(eq(orderContactPreferences.orderId, existingOrder.id))
            .limit(1);
          if (
            !existingPreference
            || existingPreference.contactMethod !== contactPreference.contactMethod
            || existingPreference.messenger !== contactPreference.messenger
          ) {
            throw new Error("IDEMPOTENCY_KEY_REUSED");
          }
        }
        if (productionOrderDetails) {
          const [existingTerms] = await tx
            .select()
            .from(orderDeliveryTerms)
            .where(eq(orderDeliveryTerms.orderId, existingOrder.id))
            .limit(1);
          if (
            !existingTerms
            || existingTerms.deliveryCostStatus !== productionOrderDetails.deliveryTerms.deliveryCostStatus
            || existingTerms.deliveryPaymentStatus !== productionOrderDetails.deliveryTerms.deliveryPaymentStatus
            || existingTerms.deliveryCostRub !== productionOrderDetails.deliveryTerms.deliveryCostRub
          ) {
            throw new Error("IDEMPOTENCY_KEY_REUSED");
          }
        }
        if (photoRequest) {
          const [existingPhotoRequest] = await tx
            .select()
            .from(orderPhotoRequests)
            .where(eq(orderPhotoRequests.orderId, existingOrder.id))
            .limit(1);
          if (
            !existingPhotoRequest
            || existingPhotoRequest.contactMethod !== photoRequest.contactMethod
            || existingPhotoRequest.contactValue !== photoRequest.contactValue
            || existingPhotoRequest.messenger !== photoRequest.messenger
            || existingPhotoRequest.message !== photoRequest.message
          ) {
            throw new Error("IDEMPOTENCY_KEY_REUSED");
          }
        }
        return existingOrder.id;
      }

      const [bundleRows, stockRows, limitRows] = await Promise.all([
        tx.select().from(productBundleComponents),
        tx.select().from(productInventory),
        tx.select().from(productBundleLimits),
      ]);
      const bundles = bundleMapFromRows(bundleRows);
      const stock = new Map(stockRows.map((row) => [row.productId, row.quantity]));
      const maxQuantities = bundleLimitMapFromRows(limitRows);
      const requestedItems = items as { productId: string; quantity: number }[];
      for (const item of requestedItems) {
        const available = availableQuantity(item.productId, bundles, stock, maxQuantities);
        if (available !== null && item.quantity > available) {
          throw new Error("INVENTORY_STOCK_CHANGED");
        }
      }

      const needs = expandOrderNeeds(requestedItems, bundles);
      const allocations: { productId: string; quantity: number }[] = [];
      for (const [productId, quantity] of [...needs].sort(([a], [b]) => a.localeCompare(b))) {
        // Fail closed: never create an order for stock that was never entered.
        if (!stock.has(productId)) throw new Error("INVENTORY_UNTRACKED");
        if ((stock.get(productId) ?? 0) < quantity) throw new Error("INVENTORY_STOCK_CHANGED");
        const updated = await tx
          .update(productInventory)
          .set({
            quantity: sql`${productInventory.quantity} - ${quantity}`,
            updatedAt: new Date(),
          })
          .where(and(
            eq(productInventory.productId, productId),
            gte(productInventory.quantity, quantity),
          ))
          .returning({ productId: productInventory.productId });
        if (updated.length === 0) throw new Error("INVENTORY_STOCK_CHANGED");
        allocations.push({ productId, quantity });
      }

      const [order] = await tx
        .insert(inventoryOrders)
        .values({
          id: randomUUID(),
          idempotencyKey: requestKey,
          status: "reserved",
          additionalPhotosRequested: includeAdditionalPhotos,
        })
        .returning({ id: inventoryOrders.id });
      await tx.insert(inventoryOrderItems).values(
        requestedItems.map((item) => ({
          orderId: order.id,
          productId: item.productId,
          quantity: item.quantity,
        })),
      );
      if (productionOrderDetails) {
        const acceptedAt = new Date();
        await tx.insert(orderCustomerDetails).values({
          orderId: order.id,
          ...productionOrderDetails,
          paymentProvider: "robokassa",
          paymentStatus: "pending",
          consentAcceptedAt: acceptedAt,
          consentPolicyVersion: productionOrderDetails.consentPolicyVersion,
          offerAcceptedAt: acceptedAt,
          offerVersion: productionOrderDetails.offerVersion,
        });
      }
      if (contactPreference) {
        await tx.insert(orderContactPreferences).values({
          orderId: order.id,
          contactMethod: contactPreference.contactMethod,
          messenger: contactPreference.messenger,
        });
      }
      if (productionOrderDetails) {
        await tx.insert(orderDeliveryTerms).values({
          orderId: order.id,
          ...productionOrderDetails.deliveryTerms,
        });
      }
      if (photoRequest) {
        await tx.insert(orderPhotoRequests).values({ orderId: order.id, ...photoRequest });
      }
      if (allocations.length > 0) {
        await tx.insert(inventoryOrderAllocations).values(
          allocations.map((allocation) => ({
            orderId: order.id,
            productId: allocation.productId,
            quantity: allocation.quantity,
          })),
        );
      }
      return order.id;
    });
    res.set("Cache-Control", "no-store").json({
      ordered: true,
      orderId,
      totalAmountRub: productionOrderDetails?.totalAmountRub,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "INVENTORY_UNTRACKED") {
      res.status(409).json({ error: "Наличие одного из товаров ещё не подтверждено. Напишите нам, чтобы оформить его." });
      return;
    }
    if (error instanceof Error && error.message === "INVENTORY_STOCK_CHANGED") {
      res.status(409).json({ error: "Остаток изменился. Обновите количество в корзине." });
      return;
    }
    if (error instanceof Error && error.message === "IDEMPOTENCY_KEY_REUSED") {
      res.status(409).json({ error: "Этот запрос оформления уже использован для другого состава заказа" });
      return;
    }
    if (
      error instanceof Error
      && (error.message === "BUNDLE_COMPOSITION_CYCLE" || error.message === "BUNDLE_QUANTITY_OVERFLOW")
    ) {
      res.status(409).json({ error: "Не удалось рассчитать состав комплекта. Проверьте его настройку." });
      return;
    }
    next(error);
  }
});

export default router;
