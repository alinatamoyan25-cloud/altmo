export const ownerOrderStatuses = [
  "awaiting_payment",
  "paid",
  "preparing",
  "shipped",
  "ready_for_pickup",
  "received",
  "cancelled",
] as const;

export type OwnerOrderStatus = (typeof ownerOrderStatuses)[number];
export type InventoryReservationStatus = "reserved" | "completed" | "cancelled";
export type OrderEmailNotificationType = "paid_confirmation" | "shipped" | "pickup_ready";

export function isNewSuccessfulPayment(
  currentStatus: string,
  nextStatus: string | null,
): boolean {
  return currentStatus === "pending" && nextStatus === "succeeded";
}

export function resolveOwnerOrderStatus(
  orderStatus: OwnerOrderStatus | null,
  inventoryStatus: InventoryReservationStatus,
): OwnerOrderStatus {
  if (orderStatus) return orderStatus;
  if (inventoryStatus === "completed") return "received";
  if (inventoryStatus === "cancelled") return "cancelled";
  return "awaiting_payment";
}

export function notificationTypeForOrderStatus(
  status: OwnerOrderStatus,
): OrderEmailNotificationType | null {
  if (status === "paid") return "paid_confirmation";
  if (status === "shipped") return "shipped";
  if (status === "ready_for_pickup") return "pickup_ready";
  return null;
}
