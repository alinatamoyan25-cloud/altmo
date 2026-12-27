export type DeliveryMethod = "mkad" | "pickup" | "outside_mkad" | "russia_cdek";

export function calculateDeliveryCost(subtotal: number, method: DeliveryMethod | null): number | null {
  if (method === null) return null;
  if (method === "pickup") return 0;
  if (method === "mkad") return subtotal >= 8_000 ? 0 : 490;
  return null;
}
