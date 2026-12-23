import { catalogProducts, getProductColors, getProductSeries, type Product } from '@/data/products';

// Base porcelain shades and gold trim vary between pieces of one decor, so they do not define a variant.
const nonVariantColors = new Set(['Белый', 'Молочный', 'Золотой']);

function getVariantKey(product: Product) {
  const colors = getProductColors(product);
  if (colors.length === 0) return 'unspecified';
  return colors.filter(color => !nonVariantColors.has(color)).sort().join('+');
}

/** Same manufacturer, series and colour/decor variant. */
export function isSameVariant(first: Product, second: Product) {
  const series = getProductSeries(first);
  return Boolean(series)
    && series === getProductSeries(second)
    && first.brand === second.brand
    && getVariantKey(first) === getVariantKey(second);
}

/** Other pieces of the same variant, in main catalogue order. */
export function getRelatedProducts(product: Product, unavailableIds: readonly string[]) {
  return catalogProducts.filter(item =>
    item.id !== product.id
    && item.price !== null
    && !unavailableIds.includes(item.id)
    && isSameVariant(product, item));
}
