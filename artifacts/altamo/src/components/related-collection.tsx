import { Link } from 'wouter';
import { ProductCard } from '@/components/product-card';
import { getRelatedProducts } from '@/data/collection-variants';
import { getProductSeries, type Product } from '@/data/products';
import { useInventory } from '@/hooks/use-inventory';
import { collectionSlug } from '@/seo/collection-slug';

export function RelatedCollection({ product }: { product: Product }) {
  const { ready, soldOutIds } = useInventory();
  // Wait for stock status so that sold pieces are never offered.
  const items = ready ? getRelatedProducts(product, soldOutIds) : [];
  if (items.length === 0) return null;

  return (
    <section className="mt-12 md:mt-20" aria-labelledby="product-related-title">
      <h2 id="product-related-title" className="font-serif text-2xl mb-5">Из этой коллекции</h2>
      <div
        data-testid="related-collection-scroller"
        className="grid snap-x snap-mandatory grid-flow-col auto-cols-[calc(50%-0.375rem)] gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain touch-auto pb-3 [scrollbar-width:none] sm:auto-cols-[calc(50%-0.75rem)] sm:gap-6 md:[scrollbar-width:thin] lg:auto-cols-[calc(25%-1.125rem)] [&::-webkit-scrollbar]:hidden"
      >
        {items.map(item => (
          <div key={item.id} className="min-w-0 snap-start">
            <ProductCard product={item} mobileCatalog showCountryWhenBrandMissing inHorizontalScroller />
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-end">
        <Link
          data-testid="link-all-collection"
          href={`/collections/${collectionSlug(getProductSeries(product))}?item=${encodeURIComponent(product.id)}`}
          className="inline-block text-sm font-light underline-offset-4 hover:underline"
        >
          Вся коллекция →
        </Link>
      </div>
    </section>
  );
}
