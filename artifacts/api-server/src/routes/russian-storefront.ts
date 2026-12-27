import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { desc, eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  db,
  photoRequests,
  productBundleComponents,
  productBundleLimits,
  productInventory,
} from "@workspace/db";
import { CATALOG_UNIT_PRICES_RUB } from "../lib/catalog-prices";
import {
  availableQuantity,
  bundleLimitMapFromRows,
  bundleMapFromRows,
  expandOrderNeeds,
} from "../lib/stock";
import { piiCollectionEnabled } from "../lib/processing-gates";
import { ensureOrderContactSchema } from "../lib/order-contact-preferences";
import { ensureOrderDeliveryTermsSchema } from "../lib/order-delivery-terms";
import { resolveRobokassaHashAlgorithm, robokassaFiscalSettingsFromEnv } from "../lib/robokassa";
import { orderEmailsEnabled, smtpConfigFromEnv } from "../lib/order-mailer";
import { getRobokassaSignerHealth, robokassaSignerSocketPath } from "../lib/robokassa-signer-client";
import { requireOwner } from "./inventory";

const router: IRouter = Router();

/** Status files written by the server jobs only after a successful check; dates only. */
function serverCheckedAt(file: "backup" | "mail", field = "verifiedAt"): string | null {
  try {
    const status = JSON.parse(readFileSync(`/var/lib/altamo-status/${file}.json`, "utf8"));
    return typeof status[field] === "string" ? status[field] : null;
  } catch {
    return null;
  }
}

type QuoteItemInput = {
  productId: string;
  quantity: number;
  expectedUnitPrice?: number;
};

/**
 * Non-sensitive readiness probe for the Russian API contour.
 */
router.get("/storefront/readiness", async (_req, res) => {
  const robokassaTestMode = process.env.ROBOKASSA_TEST_MODE === "true";
  let robokassaFiscalSettingsReady = false;
  try {
    robokassaFiscalSettingsFromEnv();
    robokassaFiscalSettingsReady = true;
  } catch {
    // Invalid overrides keep fiscal checkout unavailable.
  }
  const signerSocket = robokassaSignerSocketPath();
  const signerHealth = signerSocket ? await getRobokassaSignerHealth(signerSocket) : null;
  const livePasswordsReady = signerSocket
    ? Boolean(signerHealth?.ok && signerHealth.liveConfigured)
    : process.env.NODE_ENV !== "production"
      && Boolean(process.env.ROBOKASSA_PASSWORD_1 && process.env.ROBOKASSA_PASSWORD_2);
  // Checkout needs this table; a false value after a release means roll back.
  const contactSchemaReady = await ensureOrderContactSchema().then(() => true, () => false);
  const deliveryTermsSchemaReady = await ensureOrderDeliveryTermsSchema().then(() => true, () => false);
  res.set("Cache-Control", "no-store").json({
    contactSchemaReady,
    deliveryTermsSchemaReady,
    // Git commit of the running build, embedded by build.mjs.
    buildCommit: process.env.ALTAMO_BUILD_COMMIT || null,
    piiCollectionEnabled: piiCollectionEnabled(),
    orderProcessingEnabled: process.env.NODE_ENV === "production"
      && piiCollectionEnabled()
      && process.env.ALTAMO_ORDER_PROCESSING_APPROVED === "true",
    robokassaFiscalSettingsReady,
    robokassaSignerIsolated: Boolean(signerHealth?.ok),
    closingReceiptEnabled: process.env.ROBOKASSA_SECOND_RECEIPT_ENABLED === "true",
    closingReceiptSignerReady: signerHealth?.receiptVersion === 2,
    robokassaConfigured: robokassaTestMode
      ? Boolean(
        process.env.ROBOKASSA_TEST_MERCHANT_LOGIN
        && process.env.ROBOKASSA_TEST_PASSWORD_1
        && process.env.ROBOKASSA_TEST_PASSWORD_2,
      )
      : Boolean(process.env.ROBOKASSA_MERCHANT_LOGIN && livePasswordsReady),
    robokassaTestMode,
    // Effective algorithm name only (never a password); null means payments are blocked.
    robokassaHashAlgorithm: resolveRobokassaHashAlgorithm(process.env.ROBOKASSA_HASH_ALGORITHM, robokassaTestMode),
    robokassaLivePaymentsEnabled: process.env.NODE_ENV === "production"
      && piiCollectionEnabled()
      && process.env.ROBOKASSA_TEST_MODE !== "true"
      && process.env.ROBOKASSA_LIVE_MODE_APPROVED === "true",
    cdekConfigured: Boolean(process.env.CDEK_CLIENT_ID && process.env.CDEK_CLIENT_SECRET),
    smtpConfigured: Boolean(smtpConfigFromEnv()),
    orderEmailsEnabled: orderEmailsEnabled(),
    backupVerifiedAt: serverCheckedAt("backup"),
    offsiteBackupVerifiedAt: serverCheckedAt("backup", "offsiteVerifiedAt"),
    mailVerifiedAt: serverCheckedAt("mail"),
  });
});

/**
 * Authoritative server-side verification of current stock (including bundle
 * component links and bundle caps) and unit prices (RUB). Does not collect PII.
 */
router.post("/storefront/quote", async (req, res, next) => {
  const { items } = req.body ?? {};
  if (
    !Array.isArray(items)
    || items.length === 0
    || items.length > 100
    || items.some(
      (item: unknown) =>
        !item
        || typeof item !== "object"
        || typeof (item as QuoteItemInput).productId !== "string"
        || !(item as QuoteItemInput).productId
        || !Number.isSafeInteger((item as QuoteItemInput).quantity)
        || (item as QuoteItemInput).quantity < 1
        || (item as QuoteItemInput).quantity > 10000
        || (
          (item as QuoteItemInput).expectedUnitPrice !== undefined
          && (
            !Number.isSafeInteger((item as QuoteItemInput).expectedUnitPrice)
            || Number((item as QuoteItemInput).expectedUnitPrice) <= 0
          )
        ),
    )
  ) {
    res.status(400).json({ error: "Состав корзины некорректен" });
    return;
  }

  const normalizedItems = items as QuoteItemInput[];

  try {
    const [stockRows, componentRows, limitRows] = await Promise.all([
      db.select().from(productInventory),
      db.select().from(productBundleComponents),
      db.select().from(productBundleLimits),
    ]);

    const stock = new Map(stockRows.map((row) => [row.productId, row.quantity]));
    const bundles = bundleMapFromRows(componentRows);
    const maxQuantities = bundleLimitMapFromRows(limitRows);

    // Verify per-item availability and combined component needs across bundles.
    const unavailableProductIds: string[] = [];
    for (const item of normalizedItems) {
      const available = availableQuantity(item.productId, bundles, stock, maxQuantities);
      if (available !== null && item.quantity > available) {
        unavailableProductIds.push(item.productId);
      }
    }

    const combinedNeeds = expandOrderNeeds(
      normalizedItems.map((item) => ({ productId: item.productId, quantity: item.quantity })),
      bundles,
    );
    for (const [componentId, needed] of combinedNeeds.entries()) {
      const current = stock.get(componentId);
      if (current !== undefined && needed > current && !unavailableProductIds.includes(componentId)) {
        unavailableProductIds.push(componentId);
      }
    }

    const priceMismatches: Array<{ productId: string; expectedUnitPrice: number; actualUnitPrice: number }> = [];
    const unknownPriceIds: string[] = [];
    let itemsSubtotalRub = 0;

    const quotedItems = normalizedItems.map((item) => {
      const actualUnitPrice = CATALOG_UNIT_PRICES_RUB[item.productId];
      if (actualUnitPrice === undefined) {
        unknownPriceIds.push(item.productId);
        return {
          productId: item.productId,
          quantity: item.quantity,
          unitPriceRub: 0,
          lineTotalRub: 0,
        };
      }
      if (item.expectedUnitPrice !== undefined && item.expectedUnitPrice !== actualUnitPrice) {
        priceMismatches.push({
          productId: item.productId,
          expectedUnitPrice: item.expectedUnitPrice,
          actualUnitPrice,
        });
      }
      const lineTotalRub = actualUnitPrice * item.quantity;
      itemsSubtotalRub += lineTotalRub;
      return {
        productId: item.productId,
        quantity: item.quantity,
        unitPriceRub: actualUnitPrice,
        lineTotalRub,
      };
    });

    if (unknownPriceIds.length > 0) {
      res.status(400).json({
        error: "Не удалось подтвердить цену одного или нескольких товаров",
        unknownPriceIds,
      });
      return;
    }

    const ok = unavailableProductIds.length === 0 && priceMismatches.length === 0;
    res.status(ok ? 200 : 409).set("Cache-Control", "no-store").json({
      ok,
      currency: "RUB",
      items: quotedItems,
      itemsSubtotalRub,
      unavailableProductIds,
      priceMismatches,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Customer photo request submission — strictly disabled unless ENABLE_PII_COLLECTION=true
 * on the Russian Yandex Cloud server.
 */
router.post("/storefront/photo-requests", async (req, res, next) => {
  if (!piiCollectionEnabled()) {
    res.status(503).json({
      error: "Приём заявок с персональными данными временно отключён до запуска российского сервера.",
    });
    return;
  }

  const {
    productId,
    productArticle,
    name,
    contactMethod,
    contactValue,
    message,
    consent,
    consentPolicyVersion,
  } = req.body ?? {};

  if (
    typeof productId !== "string"
    || !productId.trim()
    || typeof name !== "string"
    || !name.trim()
    || name.trim().length > 120
    || (contactMethod !== "phone" && contactMethod !== "email")
    || typeof contactValue !== "string"
    || !contactValue.trim()
    || contactValue.trim().length > 254
    || consent !== true
  ) {
    res.status(400).json({ error: "Проверьте корректность заполнения формы и согласие на обработку данных" });
    return;
  }

  try {
    const id = randomUUID();
    await db.insert(photoRequests).values({
      id,
      productId: productId.trim(),
      productArticle: typeof productArticle === "string" && productArticle.trim() ? productArticle.trim() : null,
      customerName: name.trim(),
      contactMethod,
      contactValue: contactValue.trim(),
      message: typeof message === "string" && message.trim() ? message.trim().slice(0, 1000) : null,
      consentAcceptedAt: new Date(),
      consentPolicyVersion: typeof consentPolicyVersion === "string" && consentPolicyVersion.trim()
        ? consentPolicyVersion.trim().slice(0, 64)
        : "v1",
      status: "new",
    });

    res.status(201).set("Cache-Control", "no-store").json({ id, status: "new" });
  } catch (error) {
    next(error);
  }
});

router.get("/storefront/owner/photo-requests", requireOwner, async (_req, res, next) => {
  if (!piiCollectionEnabled()) {
    res.set("Cache-Control", "no-store").json({ enabled: false, requests: [] });
    return;
  }

  try {
    const requests = await db
      .select()
      .from(photoRequests)
      .orderBy(desc(photoRequests.createdAt))
      .limit(200);
    res.set("Cache-Control", "no-store").json({ enabled: true, requests });
  } catch (error) {
    next(error);
  }
});

router.patch("/storefront/owner/photo-requests/:id", requireOwner, async (req, res, next) => {
  if (!piiCollectionEnabled()) {
    res.status(503).json({ error: "Сбор заявок не активен на этом сервере" });
    return;
  }

  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const { status } = req.body ?? {};
  if (status !== "new" && status !== "replied" && status !== "closed") {
    res.status(400).json({ error: "Недопустимый статус заявки" });
    return;
  }

  try {
    const [updated] = await db
      .update(photoRequests)
      .set({ status })
      .where(eq(photoRequests.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Заявка не найдена" });
      return;
    }
    res.set("Cache-Control", "no-store").json({ request: updated });
  } catch (error) {
    next(error);
  }
});

export default router;
