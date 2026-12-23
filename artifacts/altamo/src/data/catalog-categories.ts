import type { Product } from '@/data/products';

export type CatalogCategory = {
  slug: string;
  label: string;
  subcategories: string[];
  productCategories?: string[];
  productNameIncludes?: string[];
};

export const catalogCategories: CatalogCategory[] = [
  { slug: 'tea-coffee-pairs-trios', label: 'Чайные пары / Кофейные пары / Трио', subcategories: ['Чайные пары', 'Кофейные пары', 'Трио'] },
  { slug: 'teapots', label: 'Чайники / Кофейники', subcategories: ['Чайники', 'Кофейники'] },
  { slug: 'sugar-bowls', label: 'Сахарницы', subcategories: ['Сахарницы'] },
  { slug: 'milk-jugs', label: 'Молочники', subcategories: ['Молочники', 'Кувшины'], productNameIncludes: ['молочник'] },
  { slug: 'plates', label: 'Тарелки', subcategories: ['Тарелки'] },
  { slug: 'dishes', label: 'Блюда', subcategories: ['Блюда'] },
  { slug: 'salad-bowls', label: 'Салатники', subcategories: ['Салатники'] },
  { slug: 'bowls', label: 'Чаши', subcategories: ['Чаши'] },
  { slug: 'soup-tureens', label: 'Супницы', subcategories: ['Супницы'] },
  { slug: 'sauceboats', label: 'Соусники', subcategories: ['Соусники'] },
  { slug: 'salt-cellars', label: 'Солонки', subcategories: ['Солонки'] },
  { slug: 'spice-jars', label: 'Банки для специй', subcategories: ['Банки для специй'] },
  { slug: 'butter-dishes', label: 'Маслёнки', subcategories: ['Масленки'], productNameIncludes: ['для масла'] },
  { slug: 'egg-cups', label: 'Пашотницы', subcategories: ['Пашотница'], productNameIncludes: ['пашотница'] },
  { slug: 'pials', label: 'Пиалы', subcategories: ['Пиалы'] },
  { slug: 'rosettes', label: 'Розетки', subcategories: ['Розетки'] },
  { slug: 'glassware', label: 'Бокалы / Стопки / Рюмки', subcategories: ['Бокалы', 'Стопки', 'Рюмки'] },
  { slug: 'decanters', label: 'Штофы', subcategories: ['Штофы'] },
  { slug: 'cutlery', label: 'Приборы', subcategories: ['Приборы'] },
  { slug: 'cake-stands', label: 'Тортницы', subcategories: ['Тортницы'] },
  { slug: 'trays', label: 'Подносы', subcategories: ['Подносы'] },
  { slug: 'tiered-stands', label: 'Этажерки', subcategories: ['Этажерки'] },
  { slug: 'candlesticks', label: 'Подсвечники', subcategories: ['Подсвечники'] },
  { slug: 'vases', label: 'Вазы', subcategories: ['Вазы'] },
  { slug: 'decor', label: 'Декор', subcategories: ['Декор'], productCategories: ['Декор'] },
  { slug: 'bathroom', label: 'Для ванной', subcategories: ['Предметы для ванной'] },
];

export function matchesCatalogCategory(product: Product, category: CatalogCategory) {
  const productSubcategories = [product.subcategory, ...(product.additionalFilterSubcategories ?? [])];
  const matchesSubcategory = category.subcategories.some(subcategory =>
    productSubcategories.some(productSubcategory =>
      subcategory.toLowerCase() === productSubcategory.toLowerCase(),
    ),
  );
  const matchesProductCategory = category.productCategories?.some(
    productCategory => productCategory.toLowerCase() === product.category.toLowerCase(),
  ) ?? false;
  const matchesProductName = category.productNameIncludes?.some(
    phrase => product.name.toLowerCase().includes(phrase.toLowerCase()),
  ) ?? false;

  return matchesSubcategory || matchesProductCategory || matchesProductName;
}
