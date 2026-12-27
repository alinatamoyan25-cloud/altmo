import { CATALOG_PRODUCT_NAMES, CATALOG_UNIT_PRICES_RUB } from "./catalog-prices.ts";
import type { RobokassaReceiptItem } from "./robokassa";

/** Adds only actual positive delivery charges; a separate shipping payment has no zero-value receipt line. */
export function productReceiptItems(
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
