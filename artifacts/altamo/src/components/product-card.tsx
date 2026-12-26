import React from 'react';
import { Link } from 'wouter';
import { motion, useInView } from 'framer-motion';
import { useShop } from '@/hooks/use-shop';
import { useInventory } from '@/hooks/use-inventory';
import { Button } from './ui/button';
import { WishlistButton } from '@/components/wishlist-button';
import { rememberCatalogProductClick } from '@/components/scroll-restoration';
import { getCountryNameInEnglish, getPrimaryProductMeasurement, getProductDisplayName, getProductSeries, type Product } from '@/data/products';
import { getCatalogImageSources } from '@/lib/catalog-image';

type ProductCardProps = {
  product: Product;
  mobileCatalog?: boolean;
  featured?: boolean;
  inHorizontalScroller?: boolean;
  mobileEditorial?: boolean;
  showCountryWhenBrandMissing?: boolean;
  curatorGallery?: boolean;
  imagePriority?: 'high' | 'eager' | 'auto';
};

export function ProductCard({
  product,
  mobileCatalog = false,
  featured = false,
  inHorizontalScroller = false,
  mobileEditorial = false,
  showCountryWhenBrandMissing = false,
  curatorGallery = false,
  imagePriority = 'auto',
}: ProductCardProps) {
  const { wishlist, toggleWishlist, addToCart, isAtLimit } = useShop();
  const { soldOutIds } = useInventory();
  const [imageIndex, setImageIndex] = React.useState(0);
  const imageSwipeStart = React.useRef<{ x: number; y: number } | null>(null);
  const suppressImageClick = React.useRef(false);
  const preloadRef = React.useRef<HTMLDivElement>(null);
  const isNearCatalogViewport = useInView(preloadRef, { once: true, margin: '1500px 0px' });
  const catalogImageSizes = curatorGallery
    ? '(max-width: 639px) 144px, (max-width: 1023px) 175px, 200px'
    : featured
      ? '(max-width: 1280px) 95vw, 1200px'
      : '(max-width: 1023px) 50vw, 25vw';
  const isWishlisted = wishlist.includes(product.id);
  const isSoldOut = soldOutIds.includes(product.id);
  const primaryMeasurement = getPrimaryProductMeasurement(product);
  const series = getProductSeries(product);
  const cardName = getProductDisplayName(product);
  const [loadedImageIndexes, setLoadedImageIndexes] = React.useState(() => new Set([0]));
  const [originalFallbackImageIndexes, setOriginalFallbackImageIndexes] = React.useState(
    () => new Set<number>(),
  );
  const formatCuratorBrand = (brand: string) => brand;
  const cardMetadataParts = product.brand
    ? [product.brand, series]
    : [showCountryWhenBrandMissing ? getCountryNameInEnglish(product.country) : '', series];
  const cardMetadata = curatorGallery
    ? (product.brand ? formatCuratorBrand(product.brand) : '')
    : cardMetadataParts.filter(Boolean).join(' · ');

  const formatPrice = (price: number) =>
    new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: 'RUB',
      maximumFractionDigits: 0,
    }).format(price);
  const priceLabel = product.price === null ? 'Цена уточняется' : formatPrice(product.price);
  const selectImage = (index: number) => {
    setLoadedImageIndexes(current => current.has(index) ? current : new Set([...current, index]));
    setImageIndex(index);
  };
  const moveImage = (direction: -1 | 1) => {
    selectImage(Math.max(0, Math.min(product.images.length - 1, imageIndex + direction)));
  };

  return (
    <motion.div
      ref={preloadRef}
      data-catalog-product-id={mobileCatalog ? product.id : undefined}
      className={`group flex flex-col gap-4 ${featured ? 'col-span-full' : ''}`}
      initial={inHorizontalScroller ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
      whileInView={inHorizontalScroller ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, margin: inHorizontalScroller ? '-60px 0px' : '-60px' }}
      transition={{ duration: 0.7, ease: [0.25, 0.1, 0.25, 1] }}
    >
      <div
        className={`relative overflow-hidden ${curatorGallery ? 'night-photo aspect-[2/3] rounded-md' : 'night-photo catalog-card-media aspect-[3/4] rounded-2xl'}`}
        style={{
          backgroundColor: curatorGallery
            ? '#11100F'
            : mobileCatalog
              ? 'var(--catalog-image-background, #F3EEE5)'
              : '#F3EEE5',
          ...(curatorGallery
            ? {}
            : {
                outline: mobileCatalog
                  ? '1px solid var(--catalog-image-outline, rgba(80, 69, 50, 0.10))'
                  : '1px solid rgba(80, 69, 50, 0.10)',
              }),
        }}
      >
        <Link
          href={`/product/${product.id}`}
          aria-label={`Открыть ${product.name}`}
          className={`absolute inset-0 z-0 block ${inHorizontalScroller ? 'touch-auto' : 'touch-pan-y'}`}
          onPointerDown={event => {
            if (inHorizontalScroller || product.images.length < 2) return;
            imageSwipeStart.current = { x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={event => {
            const start = imageSwipeStart.current;
            imageSwipeStart.current = null;
            if (inHorizontalScroller || !start || product.images.length < 2) return;
            const deltaX = event.clientX - start.x;
            const deltaY = event.clientY - start.y;
            if (Math.abs(deltaX) < 36 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.2) return;
            event.preventDefault();
            suppressImageClick.current = true;
            window.setTimeout(() => {
              suppressImageClick.current = false;
            }, 400);
            moveImage(deltaX < 0 ? 1 : -1);
          }}
          onPointerCancel={() => {
            imageSwipeStart.current = null;
          }}
          onClickCapture={event => {
            if (!suppressImageClick.current) {
              if (mobileCatalog) rememberCatalogProductClick(product.id);
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            suppressImageClick.current = false;
          }}
          onDragStart={event => event.preventDefault()}
        >
          <span className="sr-only">{product.name}</span>
        </Link>

        <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <div
            className="flex h-full transition-transform duration-300 ease-out"
            style={{
              width: `${Math.max(product.images.length, 1) * 100}%`,
              transform: `translateX(-${imageIndex * (100 / Math.max(product.images.length, 1))}%)`,
            }}
          >
            {product.images.length > 0 ? product.images.map((image, index) => (
              <div
                key={`${product.id}-image-${index}`}
                className="relative h-full shrink-0"
                style={{ width: `${100 / product.images.length}%` }}
              >
                {(() => {
                  const sources = mobileCatalog ? getCatalogImageSources(image) : { src: image };
                  const shouldLoad = loadedImageIndexes.has(index);
                  const useOriginalFallback = originalFallbackImageIndexes.has(index);
                  const hasOptimizedSource = sources.src !== image || Boolean(sources.srcSet);
                  const isPrimaryCover = index === 0;
                  const isHighPriority = isPrimaryCover && imagePriority === 'high';
                  const isEager = isPrimaryCover && (
                    imagePriority === 'high'
                    || imagePriority === 'eager'
                    || (mobileCatalog && isNearCatalogViewport)
                  );
                  return (
                    <img
                      src={shouldLoad ? (useOriginalFallback ? image : sources.src) : undefined}
                      srcSet={shouldLoad && !useOriginalFallback ? sources.srcSet : undefined}
                      sizes={mobileCatalog ? catalogImageSizes : undefined}
                      alt=""
                      draggable={false}
                      loading={isEager ? 'eager' : 'lazy'}
                      fetchPriority={isHighPriority ? 'high' : undefined}
                      decoding="async"
                      className={`absolute inset-0 h-full w-full ${curatorGallery ? 'object-cover' : 'object-contain'}`}
                      onError={() => {
                        if (!hasOptimizedSource || useOriginalFallback) return;
                        setOriginalFallbackImageIndexes(current => (
                          current.has(index) ? current : new Set([...current, index])
                        ));
                      }}
                    />
                  );
                })()}
              </div>
            )) : (
              <div className="h-full w-full" />
            )}
          </div>
        </div>

        {!curatorGallery && product.images.length > 1 && (
          <div
            className="absolute bottom-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0"
            aria-label="Фотографии товара"
          >
            {product.images.map((_, index) => (
              <button
                key={`${product.id}-photo-dot-${index}`}
                type="button"
                aria-label={`Фото ${index + 1} из ${product.images.length}`}
                aria-current={imageIndex === index ? 'true' : undefined}
                className="flex h-5 w-2 items-center justify-center focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/50"
                onClick={event => {
                  event.preventDefault();
                  event.stopPropagation();
                  selectImage(index);
                }}
              >
                <span
                  className={`h-[3px] w-[3px] rounded-full transition-opacity ${
                    imageIndex === index ? 'bg-white/55 opacity-80' : 'bg-white/30 opacity-55'
                  }`}
                />
              </button>
            ))}
          </div>
        )}

        {!curatorGallery && (
          <WishlistButton
            isWishlisted={isWishlisted}
            onToggle={() => toggleWishlist(product.id)}
            className="night-card-heart absolute top-3 right-3 glass rounded-full w-9 h-9 text-white/80 hover:text-white transition-all duration-300 z-10"
            iconSizeClassName="h-4 w-4"
            activeIconClassName="fill-white text-white"
          />
        )}

        {!curatorGallery && (
          <div className="absolute bottom-0 left-0 right-0 p-3 translate-y-full group-hover:translate-y-0 transition-transform duration-400 ease-out z-10">
            <Button
              className="w-full glass-dark text-white hover:bg-white/20 border-white/20 rounded-xl uppercase tracking-widest text-[10px] h-11 font-medium"
              disabled={product.price === null || isSoldOut || isAtLimit(product.id)}
              onClick={() => addToCart(product.id)}
            >
              {isSoldOut ? 'Продан' : product.price === null ? 'Цена уточняется' : isAtLimit(product.id) ? 'Уже в корзине' : 'В корзину'}
            </Button>
          </div>
        )}
      </div>

      <div
        className={`night-card-caption flex flex-col ${
          curatorGallery
            ? 'items-center gap-1 text-center'
            : mobileEditorial
              ? 'gap-0.5 md:gap-1'
              : 'gap-1'
        } px-1`}
      >
        {!curatorGallery && cardMetadata && (
          <span className="night-card-meta uppercase tracking-[0.08em] opacity-70 text-[10px]">
            {cardMetadata}
          </span>
        )}
        <Link
          href={`/product/${product.id}`}
          onClick={() => {
            if (mobileCatalog) rememberCatalogProductClick(product.id);
          }}
        >
          <h3
            data-testid={`product-name-${product.id}`}
            className={`font-serif cursor-pointer hover:opacity-70 transition-opacity leading-snug break-words ${
              curatorGallery ? 'text-[13px] text-[#F2EDE2]' : 'text-lg'
            }`}
          >
            {cardName}
          </h3>
          {!curatorGallery && primaryMeasurement && (
            <span className={`night-card-meta mt-1 ${mobileEditorial ? 'hidden md:block' : 'block'} text-[10px] normal-case tracking-[0.08em] opacity-70`}>
              {primaryMeasurement}
            </span>
          )}
        </Link>
        {curatorGallery && cardMetadata && (
          <span className="night-card-meta font-serif text-[12px] tracking-normal text-[#C8C0B3]/80">
            {cardMetadata}
          </span>
        )}
        <span className={`night-card-price text-sm font-medium mt-1 tracking-wide opacity-90 ${mobileEditorial ? 'hidden md:block' : ''}`}>
          {priceLabel}
        </span>
      </div>
    </motion.div>
  );
}
