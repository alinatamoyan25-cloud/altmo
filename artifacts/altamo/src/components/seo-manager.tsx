import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { useInventory } from '@/hooks/use-inventory';
import { publicUrl } from '@/seo/public-url';
import { homeDescription, staticPages, type PageMeta } from '@/seo/static-meta';

const origin = `https://${import.meta.env.VITE_CANONICAL_HOST || 'altamo.store'}`;

function setTag(selector: string, tag: 'meta' | 'link', attributes: Record<string, string>) {
  let element = document.head.querySelector(selector);
  if (!element) {
    element = document.createElement(tag);
    document.head.append(element);
  }
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
}

function applyMeta(meta: PageMeta) {
  const url = publicUrl(origin, meta.path);
  const image = `${origin}${meta.image}`;
  document.title = meta.title;
  setTag('meta[name="description"]', 'meta', { name: 'description', content: meta.description });
  setTag('meta[name="robots"]', 'meta', { name: 'robots', content: meta.noindex ? 'noindex, nofollow' : 'index, follow' });
  setTag('link[rel="canonical"]', 'link', { rel: 'canonical', href: url });
  const social = { title: meta.title, description: meta.description, image };
  for (const [name, content] of Object.entries(social)) {
    setTag(`meta[property="og:${name}"]`, 'meta', { property: `og:${name}`, content });
    setTag(`meta[name="twitter:${name}"]`, 'meta', { name: `twitter:${name}`, content });
  }
  setTag('meta[property="og:url"]', 'meta', { property: 'og:url', content: url });
  setTag('meta[property="og:type"]', 'meta', { property: 'og:type', content: meta.type ?? 'website' });
}

export function SeoManager() {
  const [location] = useLocation();
  const { ready, soldOutIds } = useInventory();

  useEffect(() => {
    let cancelled = false;
    let path = location.replace(/(.)\/$/u, '$1');
    try {
      path = decodeURI(path);
    } catch {
      // Keep the raw path.
    }
    const removeJsonLd = () => document.getElementById('altamo-product-jsonld')?.remove();
    const notFound: PageMeta = {
      path, title: 'ALTAMO', description: homeDescription, image: '/og/default.jpg', noindex: true,
    };
    const staticPage = staticPages.find(page => page.path === path);

    if (staticPage) {
      removeJsonLd();
      applyMeta(staticPage);
      return;
    }

    void import('@/seo/catalog-meta').then(({ findPageMeta, productJsonLd }) =>
      import('@/data/products').then(({ publicProducts }) => {
        if (cancelled) return;
        removeJsonLd();
        applyMeta(findPageMeta(path) ?? notFound);
        const product = publicProducts.find(item => `/product/${item.id}` === path);
        if (!product) return;
        const script = document.createElement('script');
        script.id = 'altamo-product-jsonld';
        script.type = 'application/ld+json';
        const availability = ready ? (soldOutIds.includes(product.id) ? 'OutOfStock' : 'InStock') : undefined;
        script.textContent = JSON.stringify(productJsonLd(product, origin, availability));
        document.head.append(script);
      }),
    );

    return () => { cancelled = true; };
  }, [location, ready, soldOutIds]);

  return null;
}
