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
};

export function ProductCard({ product, view = 'compact' }: ProductCardProps) {
  const { wishlist, toggleWishlist, addToCart } = useShop();
  const { soldOutIds } = useInventory();
  const isWishlisted = wishlist.includes(product.id);
  const isSoldOut = soldOutIds.includes(product.id);
  const imageUrl = product.images[0];
  const primaryMeasurement = getPrimaryProductMeasurement(product);
  const cardBrand = product.collection === 'Maria White'
    ? `${product.brand} · ${product.collection}`
    : product.brand;
  const cardName = product.collection === 'Maria White'
    ? primaryMeasurement
      ? `${product.name.replace(' · Maria White', '')} · ${primaryMeasurement}`
      : product.name.replace(' · Maria White', '')
    : product.name;

  const formatPrice = (price: number) =>
    new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: 'RUB',
      maximumFractionDigits: 0,
    }).format(price);
  const priceLabel = product.price === null ? 'Цена уточняется' : formatPrice(product.price);

  return (
    <motion.div
      className="group flex flex-col gap-4"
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
        <span className={`text-[10px] uppercase tracking-[0.08em] ${product.collection === 'Maria White' ? 'opacity-75' : 'opacity-60'}`}>
          {cardBrand}
        </span>
        <Link href={`/product/${product.id}`}>
          <h3 className={`font-serif ${product.collection === 'Maria White' ? 'text-[16.2px]' : 'text-lg'} cursor-pointer hover:opacity-70 transition-opacity line-clamp-1 leading-snug`}>
            {cardName}
          </h3>
        </Link>
        {primaryMeasurement && product.collection !== 'Maria White' && (
          <span className="text-[10px] tracking-[0.03em] opacity-60">{primaryMeasurement}</span>
        )}
        <span className={`text-sm font-medium ${product.collection === 'Maria White' ? 'mt-0' : 'mt-1'} tracking-wide opacity-90`}>
          {priceLabel}
        </span>
      </div>
    </motion.div>
  );
}
