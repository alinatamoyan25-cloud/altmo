import { publicProducts, type Product } from '@/data/products';
import { collectionDescriptions } from '@/data/collections';
import { getDefaultProductCopy, splitDescriptionParagraphs } from '@/data/product-copy';
import {
  categoryMeta, categoryPages, collectionMeta, collectionNames, collectionProducts,
  productFacts, productJsonLd, productMeta, productName,
} from './catalog-meta';
import { publicUrl } from './public-url';
import { staticPages, type PageMeta } from './static-meta';

export function escapeHtml(value: string) {
  return value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;');
}

const heading = (text: string) => `<h1>${escapeHtml(text)}</h1>`;
const paragraphs = (text: string) => splitDescriptionParagraphs(text).map(p => `<p>${escapeHtml(p)}</p>`).join('');
const links = (items: { href: string; text: string }[]) =>
  `<ul>${items.map(({ href, text }) => `<li><a href="${escapeHtml(publicUrl('', href))}">${escapeHtml(text)}</a></li>`).join('')}</ul>`;
const productLinks = (items: Product[]) =>
  links(items.map(product => ({ href: `/product/${product.id}`, text: productName(product) })));

type Page = PageMeta & { body: string; jsonLd?: object };

export function render(origin: string) {
  const collections = collectionNames().map(name => ({ name, meta: collectionMeta(name) }));
  const navigation = links([
    { href: '/catalog', text: 'Каталог' },
    ...categoryPages.map(category => ({ href: `/catalog/${category.slug}`, text: category.label })),
    ...collections.map(({ name, meta }) => ({ href: meta.path, text: name })),
  ]);
  const pages: Page[] = [
    ...staticPages.map(meta => ({
      ...meta,
      body: meta.noindex ? '' : heading(meta.title) + paragraphs(meta.description)
        + (meta.path === '/' ? navigation : '')
        + (meta.path === '/catalog' ? navigation + productLinks(publicProducts) : ''),
    })),
    ...categoryPages.map(category => ({
      ...categoryMeta(category),
      body: heading(category.label) + productLinks(category.items),
    })),
    ...collections.map(({ name, meta }) => ({
      ...meta,
      body: heading(name) + paragraphs(collectionDescriptions[name] ?? meta.description)
        + productLinks(collectionProducts(name)),
    })),
    ...publicProducts.map(product => {
      const copy = getDefaultProductCopy(product);
      return {
        ...productMeta(product),
        jsonLd: productJsonLd(product, origin),
        body: heading(productName(product))
          + paragraphs(copy.shortDescription)
          + (product.price === null ? '' : `<p>${product.price.toLocaleString('ru-RU')} ₽</p>`)
          + paragraphs(copy.itemDescription)
          + `<ul>${productFacts(product).map(fact => `<li>${escapeHtml(fact)}</li>`).join('')}</ul>`
          + paragraphs(copy.collectionDescription),
      };
    }),
  ];
  const images = publicProducts
    .filter(product => product.images.length > 0)
    .map(product => ({ id: product.id, source: product.images[0] }));
  return { pages, images };
}
