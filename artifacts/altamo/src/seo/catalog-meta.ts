import {
  catalogProducts,
  getPrimaryProductMeasurement,
  getProductColors,
  getProductDisplayName,
  getProductMaterials,
  getProductMeasurements,
  getProductSeries,
  publicProducts,
  type Product,
} from '@/data/products';
import { catalogCategories, matchesCatalogCategory } from '@/data/catalog-categories';
import { collectionSlug } from './collection-slug';
import { publicUrl } from './public-url';
import { defaultImage, type PageMeta } from './static-meta';

export function productImage(product: Product) {
  const source = product.images[0];
  if (!source) return defaultImage;
  const version = source.split('?v=')[1];
  return `/og/${encodeURIComponent(product.id)}.jpg${version ? `?v=${version}` : ''}`;
}

export function productName(product: Product) {
  let name = getProductDisplayName(product);
  for (const part of [product.brand, getProductSeries(product)]) {
    if (part && !name.toLowerCase().includes(part.toLowerCase())) name += ` ${part}`;
  }
  return name;
}

function uniqueLabels() {
  const labels = new Map(publicProducts.map(product => [product.id, productName(product)]));
  const extras: ((product: Product) => string | undefined)[] = [
    product => getPrimaryProductMeasurement(product),
    product => getProductColors(product).join(', ').toLowerCase(),
    product => product.article && `арт. ${product.article}`,
    product => `№ ${product.id}`,
  ];
  // Add the first single detail that tells same-named items apart; keep titles short.
  for (const extra of extras) {
    const groups = new Map<string, Product[]>();
    for (const product of publicProducts) {
      const label = labels.get(product.id)!;
      groups.set(label, [...(groups.get(label) ?? []), product]);
    }
    groups.forEach((group, label) => {
      if (group.length < 2) return;
      const additions = group.map(extra);
      const counts = additions.map(value => additions.filter(other => other === value).length);
      group.forEach((product, index) => {
        if (additions[index] && counts[index] === 1) labels.set(product.id, `${label}, ${additions[index]}`);
      });
    });
  }
  return labels;
}

const labels = uniqueLabels();

export function productFacts(product: Product) {
  const materials = product.materialDisplay ?? getProductMaterials(product).join(', ');
  const colors = getProductColors(product).join(', ');
  return [
    ...getProductMeasurements(product).map(({ label, value }) => `${label.toLowerCase()}: ${value}`),
    materials && `материал: ${materials.toLowerCase()}`,
    colors && `цвет: ${colors.toLowerCase()}`,
    product.country && `страна: ${product.country}`,
  ].filter((fact): fact is string => Boolean(fact));
}

function productSummary(product: Product) {
  const name = productName(product);
  const price = product.price === null ? '' : ` Цена ${product.price.toLocaleString('ru-RU')} ₽.`;
  let facts = '';
  for (const fact of productFacts(product)) {
    if (name.length + facts.length + fact.length > 150) break;
    facts += `${facts ? '; ' : ': '}${fact}`;
  }
  return `${name}${facts}.${price}`;
}

const summaryCounts = new Map<string, number>();
for (const product of publicProducts) {
  const summary = productSummary(product);
  summaryCounts.set(summary, (summaryCounts.get(summary) ?? 0) + 1);
}

export function productMeta(product: Product): PageMeta {
  const summary = productSummary(product);
  const identifier = product.article ? `Арт. ${product.article}` : `Предмет № ${product.id}`;
  return {
    path: `/product/${product.id}`,
    title: `${labels.get(product.id) ?? productName(product)} — купить в ALTAMO`,
    description: (summaryCounts.get(summary) ?? 0) > 1 ? `${summary} ${identifier}.` : summary,
    image: productImage(product),
    type: 'product',
  };
}

export function productJsonLd(product: Product, origin: string, availability?: 'InStock' | 'OutOfStock') {
  const meta = productMeta(product);
  const url = publicUrl(origin, meta.path);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: productName(product),
    description: meta.description,
    // A product without its own photo must not claim the generic preview as its image.
    ...(product.images.length > 0 ? { image: `${origin}${meta.image}` } : {}),
    url,
    ...(product.article ? { sku: product.article } : {}),
    ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
    ...(product.price === null ? {} : {
      offers: {
        '@type': 'Offer',
        url,
        price: product.price,
        priceCurrency: 'RUB',
        ...(availability ? { availability: `https://schema.org/${availability}` } : {}),
      },
    }),
  };
}

export function collectionNames() {
  return [...new Set(catalogProducts.map(getProductSeries))].filter(Boolean);
}

export function collectionProducts(name: string) {
  return catalogProducts.filter(product => getProductSeries(product) === name);
}

export function collectionMeta(name: string): PageMeta {
  const items = collectionProducts(name);
  const brands = [...new Set(items.map(product => product.brand).filter(Boolean))];
  const title = brands.length === 1 && !name.includes(brands[0]) ? `${brands[0]} ${name}` : name;
  const porcelain = items.every(product => {
    const materials = getProductMaterials(product);
    return materials.length > 0 && materials.every(material => /фарфор$/iu.test(material));
  });
  const kinds = [...new Set(items.map(product => product.subcategory.toLowerCase()))].slice(0, 6).join(', ');
  return {
    path: `/collections/${collectionSlug(name)}`,
    title: `${title} — коллекция ${porcelain ? 'винтажного фарфора' : 'винтажной посуды'} | ALTAMO`,
    description: `Коллекция ${title} в ALTAMO: ${kinds}. Предметов в каталоге: ${items.length}.`,
    image: productImage(items.find(product => product.images.length > 0) ?? items[0]),
  };
}

export const categoryPages = [
  { slug: 'посуда', label: 'Посуда', items: catalogProducts.filter(product => product.category === 'Посуда') },
  ...catalogCategories.map(category => ({
    slug: category.slug,
    label: category.label,
    items: catalogProducts.filter(product => matchesCatalogCategory(product, category)),
  })),
].filter(category => category.items.length > 0);

export function categoryMeta(category: (typeof categoryPages)[number]): PageMeta {
  return {
    path: `/catalog/${category.slug}`,
    title: `${category.label} — винтажные предметы | ALTAMO`,
    description: `${category.label} в каталоге ALTAMO. Предметов: ${category.items.length}.`,
    image: productImage(category.items.find(product => product.images.length > 0) ?? category.items[0]),
  };
}

export function findPageMeta(path: string): PageMeta | undefined {
  const [, section, rest] = path.split('/');
  if (section === 'product') {
    const product = publicProducts.find(item => item.id === rest);
    return product && productMeta(product);
  }
  if (section === 'collections') {
    const name = collectionNames().find(item => collectionSlug(item) === rest);
    return name ? collectionMeta(name) : undefined;
  }
  const category = categoryPages.find(item => item.slug === rest);
  return section === 'catalog' && category ? categoryMeta(category) : undefined;
}
