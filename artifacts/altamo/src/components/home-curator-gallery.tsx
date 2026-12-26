import React from 'react';
import { motion } from 'framer-motion';
import { Link } from 'wouter';
import { ProductCard } from '@/components/product-card';
import { getProductColors, getProductSeries, publicProducts } from '@/data/products';

const featuredProducts = publicProducts.filter(
  product =>
    getProductSeries(product) === 'Burgenland' &&
    getProductColors(product).includes('Синий'),
);

export default function HomeCuratorGallery() {
  return (
    <div
      data-testid="home-curator-gallery-scroller"
      className="curator-gallery-rail flex snap-x snap-proximity flex-nowrap gap-6 overflow-x-auto overflow-y-hidden touch-auto pb-4 sm:gap-7"
    >
      {featuredProducts.map((product, i) => (
        <motion.div
          key={product.id}
          className="w-[144px] shrink-0 snap-start sm:w-[175px] lg:w-[200px]"
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true, margin: '-60px 0px' }}
          transition={{ duration: 0.8, delay: Math.min(i, 5) * 0.08, ease: [0.25, 0.1, 0.25, 1] }}
        >
          <ProductCard
            product={product}
            inHorizontalScroller
            mobileCatalog
            mobileEditorial
            curatorGallery
            imagePriority={i < 2 ? 'eager' : 'auto'}
          />
        </motion.div>
      ))}
    </div>
  );
}
