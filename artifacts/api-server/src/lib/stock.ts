export type BundleComponent = {
  componentProductId: string;
  quantityPerBundle: number;
};

export type OrderRequestItem = {
  productId: string;
  quantity: number;
};

export type StockMap = ReadonlyMap<string, number>;
export type BundleMap = ReadonlyMap<string, readonly BundleComponent[]>;
export type BundleLimitMap = ReadonlyMap<string, number>;

export function expandProductNeeds(
  productId: string,
  quantity: number,
  bundles: BundleMap,
  path = new Set<string>(),
): Map<string, number> {
  const components = bundles.get(productId);
  if (!components?.length) return new Map([[productId, quantity]]);
  if (path.has(productId)) throw new Error("BUNDLE_COMPOSITION_CYCLE");

  const nextPath = new Set(path);
  nextPath.add(productId);
  const needs = new Map<string, number>();

  for (const component of components) {
    const componentQuantity = quantity * component.quantityPerBundle;
    if (!Number.isSafeInteger(componentQuantity)) throw new Error("BUNDLE_QUANTITY_OVERFLOW");

    for (const [leafId, leafQuantity] of expandProductNeeds(
      component.componentProductId,
      componentQuantity,
      bundles,
      nextPath,
    )) {
      const combined = (needs.get(leafId) ?? 0) + leafQuantity;
      if (!Number.isSafeInteger(combined)) throw new Error("BUNDLE_QUANTITY_OVERFLOW");
      needs.set(leafId, combined);
    }
  }

  return needs;
}

export function expandOrderNeeds(items: readonly OrderRequestItem[], bundles: BundleMap) {
  const needs = new Map<string, number>();
  for (const item of items) {
    for (const [leafId, quantity] of expandProductNeeds(item.productId, item.quantity, bundles)) {
      const combined = (needs.get(leafId) ?? 0) + quantity;
      if (!Number.isSafeInteger(combined)) throw new Error("BUNDLE_QUANTITY_OVERFLOW");
      needs.set(leafId, combined);
    }
  }
  return needs;
}

export function availableQuantity(
  productId: string,
  bundles: BundleMap,
  stock: StockMap,
  maxQuantities: BundleLimitMap = new Map(),
): number | null {
  const isBundle = Boolean(bundles.get(productId)?.length);
  const needs = expandProductNeeds(productId, 1, bundles);

  if (!isBundle) return stock.get(productId) ?? null;

  let available = Number.POSITIVE_INFINITY;
  for (const [componentId, quantityPerBundle] of needs) {
    const quantity = stock.get(componentId);
    if (quantity === undefined) return 0;
    available = Math.min(available, Math.floor(quantity / quantityPerBundle));
  }

  const calculatedAvailability = Number.isFinite(available) ? available : 0;
  return Math.min(calculatedAvailability, maxQuantities.get(productId) ?? Number.POSITIVE_INFINITY);
}

export function bundleMapFromRows(
  rows: readonly { bundleProductId: string; componentProductId: string; quantityPerBundle: number }[],
): Map<string, BundleComponent[]> {
  const bundles = new Map<string, BundleComponent[]>();
  for (const row of rows) {
    const components = bundles.get(row.bundleProductId) ?? [];
    components.push({
      componentProductId: row.componentProductId,
      quantityPerBundle: row.quantityPerBundle,
    });
    bundles.set(row.bundleProductId, components);
  }
  return bundles;
}

export function bundleLimitMapFromRows(
  rows: readonly { bundleProductId: string; maxQuantity: number }[],
): Map<string, number> {
  return new Map(rows.map((row) => [row.bundleProductId, row.maxQuantity]));
}

/** Stock that was never entered is unverified: the cart holds one unit at most, orders none. */
export const UNTRACKED_CART_LIMIT = 1;

/** How many units of a product still fit beside the other cart lines (shared components included). */
export function orderableQuantity(
  productId: string,
  bundles: BundleMap,
  stock: StockMap,
  maxQuantities: BundleLimitMap,
  others: readonly OrderRequestItem[] = [],
): number {
  const taken = expandOrderNeeds(others, bundles);
  const remaining = new Map(stock);
  for (const [leafId, quantity] of taken) {
    const current = remaining.get(leafId);
    if (current !== undefined) remaining.set(leafId, Math.max(0, current - quantity));
  }
  return availableQuantity(productId, bundles, remaining, maxQuantities)
    ?? Math.max(0, UNTRACKED_CART_LIMIT - (taken.get(productId) ?? 0));
}
