import React from 'react';
import { Link } from 'wouter';
import { Heart } from 'lucide-react';
import { motion } from 'framer-motion';
import { useShop } from '@/hooks/use-shop';
import { Button } from './ui/button';
import { productImages, darkBgProducts } from '@/data/product-images';

type ProductCardProps = {
  product: {
    id: string;
    name: string;
    brand: string;
    price: number;
    category: string;
  };
  view?: 'large' | 'compact';
};

export function ProductCard({ product, view = 'compact' }: ProductCardProps) {
  const { wishlist, toggleWishlist, addToCart } = useShop();
  const isWishlisted = wishlist.includes(product.id);
  const imageUrl = productImages[product.id];

  const formatPrice = (price: number) =>
    new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: 'RUB',
      maximumFractionDigits: 0,
    }).format(price);

  return (
    <motion.div
      className="group flex flex-col gap-0"
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-50px' }}
      transition={{ duration: 0.75, ease: [0.25, 0.1, 0.25, 1] }}
    >
      {/* ── Image container ────────────────────────────────────── */}
      <div
        className={`relative overflow-hidden ${
          view === 'large' ? 'aspect-[5/4] md:aspect-[4/3]' : 'aspect-[3/4]'
        } bg-[#0F0C0A] border border-[#B09060]/18 group-hover:border-[#B09060]/45`}
        style={{ transition: 'border-color 0.45s ease' }}
      >
        <Link href={`/product/${product.id}`}>
          {imageUrl ? (
            <motion.img
              src={imageUrl}
              alt={product.name}
              className="absolute inset-0 w-full h-full object-cover cursor-pointer"
              whileHover={{ scale: 1.05 }}
              transition={{ duration: 0.7, ease: [0.25, 0.1, 0.25, 1] }}
            />
          ) : (
            <div className="absolute inset-0 bg-[#1A1410]" />
          )}

          {/* Hover vignette */}
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/12 transition-colors duration-500 cursor-pointer" />
        </Link>

        {/* Wishlist button */}
        <button
          aria-label={isWishlisted ? 'Убрать из избранного' : 'Добавить в избранное'}
          className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center bg-[#F3EEE5]/75 backdrop-blur-sm text-[#0F0C0A]/60 hover:text-[#6B1C39] hover:bg-[#F3EEE5]/95 transition-all duration-250 z-10"
          onClick={() => toggleWishlist(product.id)}
        >
          <Heart
            className={`h-3.5 w-3.5 ${isWishlisted ? 'fill-[#6B1C39] text-[#6B1C39]' : ''}`}
          />
        </button>

        {/* "В корзину" — slides up on hover */}
        <div className="absolute bottom-0 left-0 right-0 translate-y-full group-hover:translate-y-0 transition-transform duration-450 ease-out z-10">
          <Button
            className="w-full bg-[#0F0C0A]/92 text-[#F3EEE5] hover:bg-[#6B1C39] border-0 rounded-none uppercase tracking-[0.22em] text-[9px] h-11 font-medium transition-colors duration-300"
            onClick={() => addToCart(product.id)}
          >
            В корзину
          </Button>
        </div>

        {/* Thin top accent — barely visible, appears on hover */}
        <div className="absolute top-0 left-0 right-0 h-px bg-[#6B1C39]/0 group-hover:bg-[#6B1C39]/55 transition-colors duration-450" />
      </div>

      {/* ── Text block ─────────────────────────────────────────── */}
      <div className="flex flex-col gap-1 pt-4 pb-1 px-0.5">
        {/* Brand — burgundy tiny caps */}
        <span className="text-[9px] uppercase tracking-[0.28em] text-[#6B1C39]/65 font-medium">
          {product.brand}
        </span>

        {/* Name — large light serif */}
        <Link href={`/product/${product.id}`}>
          <h3 className="font-serif font-light cursor-pointer text-[#0F0C0A] hover:text-[#504532] transition-colors duration-300 leading-snug tracking-wide"
            style={{ fontSize: view === 'large' ? '1.5rem' : '1.15rem' }}
          >
            {product.name}
          </h3>
        </Link>

        {/* Thin rule */}
        <div className="h-px bg-[#504532]/15 mt-1 mb-2" />

        {/* Price */}
        <span className="text-xs tracking-[0.18em] text-[#504532]/80 uppercase">
          {product.price > 0 ? formatPrice(product.price) : 'По запросу'}
        </span>
      </div>
    </motion.div>
  );
}
