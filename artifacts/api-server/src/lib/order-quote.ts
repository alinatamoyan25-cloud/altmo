import { CATALOG_PRODUCT_NAMES, CATALOG_UNIT_PRICES_RUB } from "./catalog-prices.ts";

export type CheckoutDeliveryMethod = "mkad" | "pickup" | "outside_mkad" | "russia_cdek";
export type CheckoutItemInput = { productId: string; quantity: number };

export function calculateServerDeliveryCost(
  itemsSubtotalRub: number,
  method: CheckoutDeliveryMethod,
): number | null {
  if (method === "pickup") return 0;
  if (method === "mkad") return itemsSubtotalRub >= 8_000 ? 0 : 490;
  return null;
}

export function quoteCatalogOrder(
  items: CheckoutItemInput[],
  deliveryMethod: CheckoutDeliveryMethod,
) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    throw new Error("INVALID_ORDER_ITEMS");
  }
  if (!["mkad", "pickup", "outside_mkad", "russia_cdek"].includes(deliveryMethod)) {
    throw new Error("INVALID_DELIVERY_METHOD");
  }
  if (items.some((item) =>
    !item
    || typeof item.productId !== "string"
    || !item.productId
    || !Number.isSafeInteger(item.quantity)
    || item.quantity < 1
    || item.quantity > 10_000
  )) {
    throw new Error("INVALID_ORDER_ITEMS");
  }
  if (new Set(items.map((item) => item.productId)).size !== items.length) {
    throw new Error("DUPLICATE_ORDER_ITEMS");
  }

  const lines = items.map((item) => {
    const unitPriceRub = CATALOG_UNIT_PRICES_RUB[item.productId];
    const name = CATALOG_PRODUCT_NAMES[item.productId];
    if (!unitPriceRub || !name) throw new Error("UNKNOWN_ORDER_PRODUCT");
    const lineTotalRub = unitPriceRub * item.quantity;
    if (!Number.isSafeInteger(lineTotalRub) || lineTotalRub <= 0) {
      throw new Error("ORDER_AMOUNT_OUT_OF_RANGE");
    }
    return { productId: item.productId, quantity: item.quantity, unitPriceRub, lineTotalRub, name };
  });

  const itemsSubtotalRub = lines.reduce((sum, line) => sum + line.lineTotalRub, 0);
  if (!Number.isSafeInteger(itemsSubtotalRub) || itemsSubtotalRub <= 0) {
    throw new Error("ORDER_AMOUNT_OUT_OF_RANGE");
  }
  const deliveryCostRub = calculateServerDeliveryCost(itemsSubtotalRub, deliveryMethod);
  if (deliveryCostRub === null) throw new Error("DELIVERY_QUOTE_REQUIRED");
  const totalAmountRub = itemsSubtotalRub + deliveryCostRub;
  if (!Number.isSafeInteger(totalAmountRub)) throw new Error("ORDER_AMOUNT_OUT_OF_RANGE");

  return { lines, itemsSubtotalRub, deliveryCostRub, totalAmountRub };
}
