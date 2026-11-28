import React from 'react';
import { Link } from 'wouter';
import { ChevronLeft, ChevronRight, Heart } from 'lucide-react';
import { motion } from 'framer-motion';
import { useShop } from '@/hooks/use-shop';
import { useInventory } from '@/hooks/use-inventory';
import { Button } from './ui/button';
import { getPrimaryProductMeasurement, type Product } from '@/data/products';

type ProductCardProps = {
  product: Product;
  view?: 'large' | 'compact';
  featured?: boolean;
};

export function ProductCard({ product, view = 'compact', featured = false }: ProductCardProps) {
  const { wishlist, toggleWishlist, addToCart } = useShop();
  const { soldOutIds } = useInventory();
  const [imageIndex, setImageIndex] = React.useState(0);
  const imageSwipeStart = React.useRef<{ x: number; y: number } | null>(null);
  const suppressImageClick = React.useRef(false);
  const isWishlisted = wishlist.includes(product.id);
  const isSoldOut = soldOutIds.includes(product.id);
  const primaryMeasurement = getPrimaryProductMeasurement(product);
  const seriesSeparator = ' · ';
  const seriesIndex = product.name.lastIndexOf(seriesSeparator);
  const series = seriesIndex >= 0
    ? product.name.slice(seriesIndex + seriesSeparator.length)
    : '';
  const cardName = seriesIndex >= 0 ? product.name.slice(0, seriesIndex) : product.name;
  const cardBrand = series ? `${product.brand} · ${series}` : product.brand;

  const formatPrice = (price: number) =>
    new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: 'RUB',
      maximumFractionDigits: 0,
    }).format(price);
  const priceLabel = product.price === null ? 'Цена уточняется' : formatPrice(product.price);
  const moveImage = (direction: -1 | 1) => {
    setImageIndex(current => Math.max(0, Math.min(product.images.length - 1, current + direction)));
  };

  return (
    <motion.div
      className={`group flex flex-col gap-4 ${
        featured && view === 'compact'
          ? 'col-span-2 w-full max-w-2xl justify-self-center lg:col-span-4'
          : ''
      }`}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.7, ease: [0.25, 0.1, 0.25, 1] }}
    >
      <div
        className="relative overflow-hidden rounded-2xl aspect-[3/4]"
        style={{
          backgroundColor: '#F3EEE5',
          outline: '1px solid rgba(80, 69, 50, 0.10)',
        }}
      >
        <Link
          href={`/product/${product.id}`}
          aria-label={`Открыть ${product.name}`}
          className="absolute inset-0 z-0 block touch-pan-y"
          onPointerDown={event => {
            if (product.images.length < 2) return;
            imageSwipeStart.current = { x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={event => {
            const start = imageSwipeStart.current;
            imageSwipeStart.current = null;
            if (!start || product.images.length < 2) return;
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
            if (!suppressImageClick.current) return;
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
                <img
                  src={image}
                  alt=""
                  draggable={false}
                  className="absolute inset-0 h-full w-full object-contain"
                />
              </div>
            )) : (
              <div className="h-full w-full" />
            )}
          </div>
        </div>

        {product.images.length > 1 && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Предыдущее фото"
              disabled={imageIndex === 0}
              className="absolute left-2 top-1/2 z-20 h-9 w-9 -translate-y-1/2 rounded-full glass text-white disabled:opacity-30 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
              onClick={event => {
                event.preventDefault();
                event.stopPropagation();
                moveImage(-1);
              }}
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Следующее фото"
              disabled={imageIndex === product.images.length - 1}
              className="absolute right-2 top-1/2 z-20 h-9 w-9 -translate-y-1/2 rounded-full glass text-white disabled:opacity-30 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
              onClick={event => {
                event.preventDefault();
                event.stopPropagation();
                moveImage(1);
              }}
            >
              <ChevronRight className="h-5 w-5" />
            </Button>
            <span className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full glass px-2.5 py-1 text-[10px] text-white pointer-events-none">
              {imageIndex + 1} / {product.images.length}
            </span>
          </>
        )}

        <Button
          variant="ghost"
          size="icon"
          className="absolute top-3 right-3 glass rounded-full w-9 h-9 text-white/80 hover:text-white transition-all duration-300 z-10"
          onClick={() => toggleWishlist(product.id)}
        >
          <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-white text-white' : ''}`} />
        </Button>

        <div className="absolute bottom-0 left-0 right-0 p-3 translate-y-full group-hover:translate-y-0 transition-transform duration-400 ease-out z-10">
          <Button
            className="w-full glass-dark text-white hover:bg-white/20 border-white/20 rounded-xl uppercase tracking-widest text-[10px] h-11 font-medium"
            disabled={product.price === null || isSoldOut}
            onClick={() => addToCart(product.id)}
          >
            {isSoldOut ? 'Продан' : product.price === null ? 'Цена уточняется' : 'В корзину'}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-1 px-1">
        <span className="text-[10px] uppercase tracking-[0.08em] opacity-60">
          {cardBrand}
        </span>
        <Link href={`/product/${product.id}`}>
          <h3 className={`font-serif ${featured ? 'text-xl md:text-2xl' : 'text-lg'} cursor-pointer hover:opacity-70 transition-opacity line-clamp-2 leading-snug`}>
            {cardName}{primaryMeasurement ? ` · ${primaryMeasurement}` : ''}
          </h3>
        </Link>
        <span className={`${featured ? 'text-base' : 'text-sm'} font-medium mt-1 tracking-wide opacity-90`}>
          {priceLabel}
        </span>
      </div>
    </motion.div>
  );
}
