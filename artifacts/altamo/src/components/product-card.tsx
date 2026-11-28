import React from 'react';
import { Link } from 'wouter';
import { Heart } from 'lucide-react';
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
  const isWishlisted = wishlist.includes(product.id);
  const isSoldOut = soldOutIds.includes(product.id);
  const imageUrl = product.images[0];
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
        <Link href={`/product/${product.id}`}>
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={product.name}
              className="absolute inset-0 w-full h-full object-contain cursor-pointer"
            />
          ) : (
            <div className="absolute inset-0" />
          )}
        </Link>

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
