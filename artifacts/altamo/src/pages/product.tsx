import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { Layout } from '@/components/layout';
import { getProductColors, getProductDisplayName, getProductMaterials, getProductMeasurementSummary, getProductMeasurements, getProductSeries, publicProducts } from '@/data/products';
import { resolveProductCopy, splitDescriptionParagraphs } from '@/data/product-copy';
import { Button } from '@/components/ui/button';
import { useShop } from '@/hooks/use-shop';
import { useInventory } from '@/hooks/use-inventory';
import { PhotoRequestDialog } from '@/components/photo-request-dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { useGetProductCopies } from '@workspace/api-client-react';
import { useQuery } from '@tanstack/react-query';
import { WishlistButton } from '@/components/wishlist-button';

export default function ProductDetail({ params }: { params: { id: string } }) {
  const [, setLocation] = useLocation();
  const [activeImg, setActiveImg] = useState(0);
  const productCopiesQuery = useGetProductCopies();
  const productArticleQuery = useQuery({
    queryKey: ['product-article', params.id],
    queryFn: async () => {
      const response = await fetch(`/api/product-articles/${encodeURIComponent(params.id)}`);
      if (!response.ok) throw new Error('Не удалось загрузить артикул товара');
      return response.json() as Promise<{ item: { article: string } | null }>;
    },
  });
  const product = publicProducts.find(p => p.id === params.id);
  const { addToCart, toggleWishlist, wishlist } = useShop();
  const { singleCopyIds, soldOutIds } = useInventory();

  if (!product) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-24 text-center">
          <h1 className="font-serif text-3xl mb-4">Предмет не найден</h1>
          <Button variant="outline" onClick={() => setLocation('/catalog')} className="rounded-none uppercase tracking-widest text-xs">
            В каталог
          </Button>
        </div>
      </Layout>
    );
  }

  const isWishlisted = wishlist.includes(product.id);
  const isSingleCopy = singleCopyIds.includes(product.id);
  const isSoldOut = soldOutIds.includes(product.id);
  const mainImage = product.images[0];
  const thumbImages = product.images;
  const measurementSummary = getProductMeasurementSummary(product);
  const productSeries = getProductSeries(product);
  const productTitle = getProductDisplayName(product);
  const collectionName = product.collection && product.collection !== 'Винтажная коллекция'
    ? product.collection
    : productSeries;
  const savedCopy = productCopiesQuery.data?.items.find(item => item.productId === product.id);
  const { shortDescription, itemDescription, collectionDescription } = resolveProductCopy(product, savedCopy);
  const productMeasurements = getProductMeasurements(product);
  const article = productArticleQuery.data?.item?.article ?? product.article;
  const compositionLabels = new Set(['Состав набора', 'В составе']);
  const setComposition = productMeasurements.filter(measurement => compositionLabels.has(measurement.label));
  const setComponents = product.setComponents ?? [];
  const repeatedSetMeasurementLabels = new Set(
    setComponents.length > 0 ? ['Объём чашки', 'Диаметр блюдец'] : [],
  );
  const otherMeasurements = productMeasurements.filter(
    measurement =>
      !compositionLabels.has(measurement.label) &&
      !repeatedSetMeasurementLabels.has(measurement.label),
  );
  const productMaterialText = product.materialDisplay ?? getProductMaterials(product).join(', ');

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(price);
  };

  return (
    <Layout>
      <div className="container mx-auto px-4 py-12 product-detail-page">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 md:gap-12 lg:gap-24">
          {/* Image Gallery */}
          <div className="space-y-4">
            <div className="aspect-[3/4] w-full relative overflow-hidden bg-muted">
              {mainImage ? (
                <img
                  src={thumbImages[activeImg] ?? mainImage}
                  alt={product.name}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-muted-foreground/30 font-serif text-2xl">ALTAMO</div>
              )}
            </div>
            {thumbImages.length > 1 && (
              <div className="grid grid-cols-3 gap-4">
                {thumbImages.map((src, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveImg(i)}
                    className={`aspect-[4/5] overflow-hidden border-2 transition-colors ${activeImg === i ? 'border-primary' : 'border-transparent'} bg-muted`}
                    aria-label={`Фото ${i + 1}`}
                  >
                    <img src={src} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Details */}
          <div className="flex flex-col pt-4 md:pt-8 product-detail-copy">
            {(product.brand || productSeries) && (
              <span className="product-detail-manufacturer uppercase tracking-[0.08em] text-xs text-muted-foreground mb-4">
                {[product.brand, productSeries].filter(Boolean).join(' · ')}
              </span>
            )}
            <h1 className="product-detail-title font-serif text-3xl md:text-5xl mb-4 md:mb-6 leading-tight">{productTitle}</h1>
            {measurementSummary && (
              <span className="product-detail-measurements text-xs tracking-[0.15em] text-muted-foreground mb-4">{measurementSummary}</span>
            )}
            <div className="product-detail-price text-2xl font-medium mb-4 md:mb-8">
              {isSoldOut ? 'Продан' : product.price === null ? 'Цена уточняется' : formatPrice(product.price)}
            </div>

            {shortDescription && (
              <p className="product-short-description text-foreground/80 leading-relaxed font-light mb-10">
                {shortDescription}
              </p>
            )}
            {productCopiesQuery.isError && (
              <p role="status" className="mb-4 text-xs text-muted-foreground">
                Не удалось загрузить сохранённые тексты. Показаны исходные описания карточки.
              </p>
            )}
            <div className="product-detail-buy-block mb-8 md:mb-12">
              {isSingleCopy && !isSoldOut && (
                <p className="product-single-copy-note mb-3 text-xs font-light tracking-[0.12em] text-muted-foreground">
                  В единственном экземпляре
                </p>
              )}
              <div className="flex gap-4">
                <Button 
                  className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90 rounded-none uppercase tracking-widest text-xs h-14"
                  disabled={product.price === null || isSoldOut}
                  onClick={() => addToCart(product.id)}
                >
                  {isSoldOut ? 'Товар продан' : product.price === null ? 'Цена уточняется' : 'Добавить в корзину'}
                </Button>
                <WishlistButton
                  isWishlisted={isWishlisted}
                  onToggle={() => toggleWishlist(product.id)}
                  variant="outline"
                  className="h-14 w-14 rounded-none border-border hover:bg-muted"
                  iconSizeClassName="h-5 w-5"
                  activeIconClassName="fill-primary text-primary"
                  inactiveIconClassName="text-foreground"
                />
              </div>
              <PhotoRequestDialog product={product} productTitle={productTitle} />
            </div>
            {itemDescription && (
              <section className="product-item-description mb-10" aria-labelledby="product-item-description-title">
                <h2 id="product-item-description-title" className="font-serif text-2xl mb-3">
                  О предмете
                </h2>
                <div className="space-y-4 text-sm leading-7 font-light text-muted-foreground">
                  {itemDescription.split(/\n\s*\n/u).map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                </div>
              </section>
            )}
            <Tabs defaultValue="attributes" className="product-detail-tabs w-full">
              <TabsList className="w-full justify-start rounded-none border-b border-border h-auto p-0 bg-transparent mb-8">
                <TabsTrigger value="attributes" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-0 pb-4 mr-8 uppercase tracking-widest text-xs">Характеристики</TabsTrigger>
                <TabsTrigger value="delivery" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-0 pb-4 uppercase tracking-widest text-xs">Доставка</TabsTrigger>
              </TabsList>
              <TabsContent value="attributes" className="text-sm font-light space-y-4">
                {setComposition.map(measurement => (
                  <div key={measurement.label} className="flex justify-between gap-4 border-b border-border/50 pb-2">
                    <span className="shrink-0 whitespace-nowrap text-muted-foreground">{measurement.label}</span>
                    <span className="min-w-0 text-right">{measurement.value}</span>
                  </div>
                ))}
                {setComponents.map(component => (
                  <div key={`${component.label}-${component.value}`} className="flex justify-between gap-4 border-b border-border/50 pb-2">
                    <span className="shrink-0 whitespace-nowrap text-muted-foreground">{component.label}</span>
                    <span className="min-w-0 text-right">{component.value}</span>
                  </div>
                ))}
                {product.brand && (
                  <div className="flex justify-between border-b border-border/50 pb-2">
                    <span className="text-muted-foreground">{product.brandLabel ?? 'Мануфактура'}</span>
                    <span>{product.brand}</span>
                  </div>
                )}
                {product.manufacturer && (
                  <div className="flex justify-between border-b border-border/50 pb-2">
                    <span className="text-muted-foreground">Производитель</span>
                    <span>{product.manufacturer}</span>
                  </div>
                )}
                {product.series && (
                  <div className="flex justify-between border-b border-border/50 pb-2">
                    <span className="text-muted-foreground">Серия</span>
                    <span>{product.series}</span>
                  </div>
                )}
                {product.collection && (
                  <div className="flex justify-between border-b border-border/50 pb-2">
                    <span className="text-muted-foreground">Коллекция</span>
                    <span>{product.collection}</span>
                  </div>
                )}
                {otherMeasurements.map(measurement => (
                  <div key={measurement.label} className="flex justify-between border-b border-border/50 pb-2">
                    <span className="text-muted-foreground">{measurement.label}</span>
                    <span>{measurement.value}</span>
                  </div>
                ))}
                {productMaterialText && (
                  <div className="flex justify-between border-b border-border/50 pb-2">
                    <span className="text-muted-foreground">Материал</span>
                    <span>{productMaterialText}</span>
                  </div>
                )}
                {getProductColors(product).length > 0 && (
                  <div className="flex justify-between border-b border-border/50 pb-2">
                    <span className="text-muted-foreground">Цвет</span>
                    <div className="flex flex-wrap justify-end gap-2">
                      {getProductColors(product).map(color => (
                        <span key={color} className="rounded-sm border border-border/60 px-2 py-0.5 text-xs">
                          {color}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {product.country && (
                  <div className="flex justify-between border-b border-border/50 pb-2">
                    <span className="text-muted-foreground">Страна</span>
                    <span>{product.country}</span>
                  </div>
                )}
                {article && (
                  <div className="flex justify-between border-b border-border/50 pb-2">
                    <span className="text-muted-foreground">Артикул</span>
                    <span>{article}</span>
                  </div>
                )}
                <div className="flex items-start gap-2 pt-3 pl-3 border-l-2 border-border">
                  <span className="text-muted-foreground/60 text-xs leading-relaxed italic">
                    <span className="block font-semibold not-italic text-foreground/70 mb-1">Дорогой друг,</span>
                    мы дарим вторую жизнь вещам, у которых уже есть своя история. Мы тщательно отбираем для вас самое лучшее, но просим помнить: некоторые предметы могут иметь следы времени и бытования — для винтажных вещей это абсолютно естественно.
                  </span>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-muted-foreground/20 text-muted-foreground/60 text-[9px] font-medium cursor-default leading-none mt-0.5 flex-shrink-0">!</span>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs text-xs leading-relaxed">
                        Из любви и большого уважения к нашим покупателям, по вашему желанию, после оформления заказа наш менеджер свяжется с вами для направления самых детальных фото со всех возможных ракурсов.
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
              </TabsContent>
              <TabsContent value="delivery" className="text-sm font-light leading-relaxed text-foreground/80">
                <p className="mb-4">Мы осуществляем бережную доставку антикварных и хрупких предметов специализированными курьерскими службами с полной страховкой груза.</p>
                <p>Доставка по Москве: 1-2 рабочих дня.<br/>Доставка по России: 3-7 рабочих дней.</p>
              </TabsContent>
            </Tabs>
            {collectionDescription && (
              <section className="product-collection-section mb-10" aria-labelledby="product-collection-description-title">
                <h2 id="product-collection-description-title" className="product-collection-title font-serif text-2xl mb-3">
                  {collectionName ? `О коллекции ${collectionName}` : 'О коллекции'}
                </h2>
                <div className="product-collection-copy space-y-4 text-sm leading-7 font-light text-muted-foreground">
                  {splitDescriptionParagraphs(collectionDescription).map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
