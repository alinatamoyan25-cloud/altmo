import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, asc, eq, gte, inArray, isNotNull, ne, or } from "drizzle-orm";
import nodemailer from "nodemailer";
import {
  db,
  inventoryOrderItems,
  inventoryOrders,
  orderCustomerDetails,
  orderContactPreferences,
  orderDeliveryTerms,
  orderEmailNotifications,
} from "@workspace/db";
import { logger } from "./logger";
import { buildOrderEmail, buildOwnerOrderNotice, type OrderEmailJob } from "./order-email-message";
import {
  errorCode,
  orderEmailsEnabled,
  orderEmailsSince,
  processOrderEmailQueue,
  smtpConfigFromEnv,
  smtpTransportOptions,
  type NotificationStore,
} from "./order-mailer";
import { photoRequestsByOrder } from "./order-photo-requests";
import { ensureOrderContactSchema } from "./order-contact-preferences";
import { ensureOrderDeliveryTermsSchema } from "./order-delivery-terms";

const store: NotificationStore<OrderEmailJob> = {
  async listReady() {
    await Promise.all([ensureOrderContactSchema(), ensureOrderDeliveryTermsSchema()]);
    const rows = await db
      .select({
        id: orderEmailNotifications.id,
        notificationType: orderEmailNotifications.notificationType,
        orderId: orderEmailNotifications.orderId,
        // This row is inserted in the same payment-success transaction; use it for fixed email theme selection.
        paymentSucceededAt: orderEmailNotifications.createdAt,
        email: orderCustomerDetails.email,
        fullName: orderCustomerDetails.fullName,
        phone: orderCustomerDetails.phone,
        deliveryMethod: orderCustomerDetails.deliveryMethod,
        deliveryCostRub: orderCustomerDetails.deliveryCostRub,
        deliveryCostStatus: orderDeliveryTerms.deliveryCostStatus,
        deliveryPaymentStatus: orderDeliveryTerms.deliveryPaymentStatus,
        contactMethod: orderContactPreferences.contactMethod,
        messenger: orderContactPreferences.messenger,
        itemsSubtotalRub: orderCustomerDetails.itemsSubtotalRub,
        totalAmountRub: orderCustomerDetails.totalAmountRub,
        trackingNumber: inventoryOrders.trackingNumber,
        additionalPhotosRequested: inventoryOrders.additionalPhotosRequested,
      })
      .from(orderEmailNotifications)
      .innerJoin(inventoryOrders, eq(inventoryOrders.id, orderEmailNotifications.orderId))
      .innerJoin(orderCustomerDetails, eq(orderCustomerDetails.orderId, orderEmailNotifications.orderId))
      .leftJoin(orderDeliveryTerms, eq(orderDeliveryTerms.orderId, orderEmailNotifications.orderId))
      .leftJoin(orderContactPreferences, eq(orderContactPreferences.orderId, orderEmailNotifications.orderId))
      .where(and(
        eq(orderEmailNotifications.status, "prepared"),
        // Older rows are never sent: enabling letters must not release a backlog.
        gte(orderEmailNotifications.createdAt, orderEmailsSince()!),
        ne(inventoryOrders.status, "cancelled"),
        or(
          and(eq(orderEmailNotifications.notificationType, "paid_confirmation"), eq(orderCustomerDetails.paymentStatus, "succeeded")),
          and(
            eq(orderEmailNotifications.notificationType, "shipped"),
            eq(inventoryOrders.orderStatus, "shipped"),
            isNotNull(inventoryOrders.trackingNumber),
            ne(inventoryOrders.trackingNumber, ""),
          ),
          and(
            eq(orderEmailNotifications.notificationType, "pickup_ready"),
            eq(inventoryOrders.orderStatus, "ready_for_pickup"),
          ),
        ),
      ))
      .orderBy(asc(orderEmailNotifications.createdAt))
      .limit(10);
    if (rows.length === 0) return [];
    const items = await db
      .select()
      .from(inventoryOrderItems)
      .where(inArray(inventoryOrderItems.orderId, rows.map((row) => row.orderId)));
    // A failure here must not hold back the letters; the order list still shows the request.
    const photoRequests = await photoRequestsByOrder(rows.map((row) => row.orderId)).catch(() => {
      logger.error("Photo request details are not available for order letters");
      return new Map<string, never>();
    });
    return rows.map((row) => ({
      ...row,
      items: items.filter((item) => item.orderId === row.orderId),
      photoRequest: photoRequests.get(row.orderId) ?? null,
    }));
  },
  async claim(id) {
    const claimed = await db
      .update(orderEmailNotifications)
      .set({ status: "failed" })
      .where(and(eq(orderEmailNotifications.id, id), eq(orderEmailNotifications.status, "prepared")))
      .returning({ id: orderEmailNotifications.id });
    return claimed.length === 1;
  },
  async markSent(id) {
    await db.update(orderEmailNotifications).set({ status: "sent" }).where(eq(orderEmailNotifications.id, id));
  },
};

export function startOrderEmailWorker(intervalMs = 60_000) {
  if (!orderEmailsEnabled()) return;
  const config = smtpConfigFromEnv();
  if (!config) {
    logger.error("Order emails are enabled but SMTP settings are incomplete; nothing will be sent");
    return;
  }
  const transport = nodemailer.createTransport(smtpTransportOptions(config));
  const assetDirectory = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../email-assets",
  );
  let running = false;
  const tick = async () => {
    if (running || !orderEmailsEnabled()) return;
    running = true;
    try {
      await processOrderEmailQueue({
        store,
        verify: () => transport.verify(),
        send: async (job) => {
          if (job.notificationType === "paid_confirmation") {
            // First, and never blocking the buyer's letter.
            await transport.sendMail(buildOwnerOrderNotice(job, config.user)).catch((error: unknown) => {
              logger.error({ notificationId: job.id, code: errorCode(error) }, "Owner order notice was not sent");
            });
          }
          await transport.sendMail(buildOrderEmail(job, config.user, assetDirectory));
        },
        log: logger,
      });
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      logger.error({ code: typeof code === "string" ? code : "UNKNOWN" }, "Order email queue check failed");
    } finally {
      running = false;
    }
  };
  setInterval(() => void tick(), intervalMs).unref();
}
