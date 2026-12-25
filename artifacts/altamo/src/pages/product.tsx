import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { Layout } from '@/components/layout';
import { getProductColors, getProductDisplayName, getProductMaterials, getProductMeasurements, getProductSeries, publicProducts } from '@/data/products';
import { resolveProductCopy, splitDescriptionParagraphs } from '@/data/product-copy';
import { Button } from '@/components/ui/button';
import { useShop } from '@/hooks/use-shop';
import { useInventory } from '@/hooks/use-inventory';
import { apiUrl } from '@/lib/api-url';
import { getCatalogImageSources } from '@/lib/catalog-image';
import { PhotoRequestDialog } from '@/components/photo-request-dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { useGetProductCopies } from '@workspace/api-client-react';
import { useQuery } from '@tanstack/react-query';
import { WishlistButton } from '@/components/wishlist-button';
import { DeliveryExceptionsNotice } from '@/components/delivery-exceptions-notice';
import { CollectionDescriptionParagraph } from '@/components/collection-description-paragraph';
import { RelatedCollection } from '@/components/related-collection';

export default function ProductDetail({ params }: { params: { id: string } }) {
  // A fresh view per product resets the selected photo and tab when moving between cards.
  return <ProductView key={params.id} params={params} />;
}

function ProductView({ params }: { params: { id: string } }) {
  const [, setLocation] = useLocation();
  const [activeImg, setActiveImg] = useState(0);
  const [activeTab, setActiveTab] = useState('attributes');
  const productCopiesQuery = useGetProductCopies();
  const productArticleQuery = useQuery({
    queryKey: ['product-article', params.id],
    queryFn: async () => {
      const response = await fetch(apiUrl(`/api/product-articles/${encodeURIComponent(params.id)}`));
      if (!response.ok) throw new Error('Не удалось загрузить артикул товара');
      return response.json() as Promise<{ item: { article: string } | null }>;
    },
  });
  const product = publicProducts.find(p => p.id === params.id);
  const { addToCart, toggleWishlist, wishlist, isAtLimit } = useShop();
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
  const thumbImages = product.images.map(getCatalogImageSources);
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

  const formatPriceNumber = (price: number) => {
    return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(price);
  };

  const hasOwnDescription = Boolean(shortDescription.trim() || itemDescription.trim());
  const collectionBlock = collectionDescription.trim() ? (
    <section className={hasOwnDescription ? 'mt-10' : 'mb-10'} aria-labelledby="product-collection-description-title">
      <h2 id="product-collection-description-title" className="font-serif text-2xl mb-3">
        {collectionName ? `О коллекции ${collectionName}` : 'О коллекции'}
      </h2>
      <div className="space-y-4 text-sm leading-[1.8] font-light text-muted-foreground font-serif italic">
        {splitDescriptionParagraphs(collectionDescription).map((paragraph, index) => (
          <CollectionDescriptionParagraph key={index} text={paragraph} />
        ))}
      </div>
    </section>
  ) : null;

  return (
    <Layout>
      <div className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-12 lg:gap-24">
          {/* Image Gallery */}
          <div className="space-y-4">
            <div className="night-photo aspect-[3/4] w-full relative overflow-hidden bg-muted">
              {mainImage ? (
                <img
                  src={product.images[activeImg] ?? mainImage}
                  alt={product.name}
                  className="w-full h-full object-contain"
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-muted-foreground/30 font-serif text-2xl">ALTAMO</div>
              )}
            </div>
            {thumbImages.length > 1 && (
              <div className="grid grid-cols-3 gap-4">
                {thumbImages.map((sources, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveImg(i)}
                    className={`night-photo product-gallery-thumbnail relative aspect-[4/5] overflow-hidden border-2 transition-colors ${activeImg === i ? 'border-primary' : 'border-transparent'} bg-muted`}
                    aria-label={`Фото ${i + 1}`}
                    aria-pressed={activeImg === i}
                    data-active={activeImg === i ? 'true' : 'false'}
                  >
                    <img
                      src={sources.src}
                      srcSet={sources.srcSet}
                      sizes="(max-width: 640px) 33vw, 160px"
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Details */}
          <div className="product-detail-surface flex flex-col pt-4 md:pt-8">
            <div className="mb-[21px] md:mb-[25px]">
              {(product.brand || productSeries) && (
                <span className="mb-[21px] block text-[0.68rem] uppercase tracking-[0.1em] text-muted-foreground md:mb-[25px]">
                  {[product.brand, productSeries].filter(Boolean).join(' · ')}
                </span>
              )}
              <h1 className="font-serif text-3xl leading-tight md:text-5xl">{productTitle}</h1>
              {shortDescription && (
                <p className="mt-3 font-light leading-[1.55] text-foreground/80 md:mt-4">
                  {shortDescription}
                </p>
              )}
            </div>
            {productCopiesQuery.isError && (
              <p role="status" className="mb-4 text-xs text-muted-foreground">
                Не удалось загрузить сохранённые тексты. Показаны исходные описания карточки.
              </p>
            )}
            <div className="mb-[17px] flex items-baseline justify-between gap-4 md:mb-[21px]">
              <div className="text-left text-[26px] font-normal tracking-tight md:text-[31px]">
                {isSoldOut ? (
                  'Продан'
                ) : product.price === null ? (
                  'Цена уточняется'
                ) : (
                  <>
                    {formatPriceNumber(product.price)}
                    <span className="ml-1.5 font-sans text-[0.78em] font-light">₽</span>
                  </>
                )}
              </div>
              {isSingleCopy && !isSoldOut && (
                <p className="text-right text-xs font-light leading-tight tracking-[0.05em] text-muted-foreground">
                  В единственном экземпляре
                </p>
              )}
            </div>
            <div className="mb-8 md:mb-12">
              <div className="flex gap-4">
                <Button 
                  className="night-buy flex-1 bg-primary text-primary-foreground hover:bg-primary/90 rounded-none uppercase tracking-widest text-xs h-12"
                  disabled={product.price === null || isSoldOut || isAtLimit(product.id)}
                  onClick={() => addToCart(product.id)}
                >
                  {isSoldOut ? 'Товар продан' : product.price === null ? 'Цена уточняется' : isAtLimit(product.id) ? 'Уже в корзине' : 'Добавить в корзину'}
                </Button>
                <WishlistButton
                  isWishlisted={isWishlisted}
                  onToggle={() => toggleWishlist(product.id)}
                  variant="outline"
                  className="night-wish h-12 w-12 rounded-none border-border hover:bg-muted"
                  iconSizeClassName="h-5 w-5"
                  activeIconClassName="fill-primary text-primary"
                  inactiveIconClassName="text-foreground"
                />
              </div>
              <PhotoRequestDialog product={product} productTitle={productTitle} />
            </div>
            {itemDescription && (
              <section className="mb-10" aria-labelledby="product-item-description-title">
                <h2 id="product-item-description-title" className="font-serif text-2xl mb-3">
                  О предмете
                </h2>
                <div className="space-y-4 text-sm leading-[1.8] font-light text-muted-foreground">
                  {itemDescription.split(/\n\s*\n/u).map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                </div>
              </section>
            )}
            {!hasOwnDescription && collectionBlock}

            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <TabsList className="mb-8 h-auto w-full justify-start rounded-none border-b border-border bg-transparent p-0">
                <TabsTrigger value="attributes" className="mr-8 rounded-none bg-transparent px-0 pb-4 pt-0 text-xs font-normal uppercase tracking-widest text-muted-foreground shadow-none data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none">Характеристики</TabsTrigger>
                <TabsTrigger value="delivery" className="rounded-none bg-transparent px-0 pb-4 pt-0 text-xs font-normal uppercase tracking-widest text-muted-foreground shadow-none data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none">Доставка</TabsTrigger>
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
              </TabsContent>
              <TabsContent value="delivery" className="text-sm font-light leading-relaxed text-foreground/80">
                <div className="space-y-6">
                  <section aria-labelledby="delivery-moscow-title" className="space-y-4">
                    <h3 id="delivery-moscow-title" className="font-serif text-base font-medium text-foreground">
                      Доставка по Москве в пределах МКАД
                    </h3>
                    <div>
                      <p className="mb-2 font-medium text-foreground">Стоимость</p>
                      <ul className="list-disc space-y-1 pl-5">
                        <li>От 8 000 ₽ — бесплатно.</li>
                        <li>Менее 8 000 ₽ — 490 ₽.</li>
                      </ul>
                    </div>
                    <div>
                      <p className="mb-2 font-medium text-foreground">Сроки</p>
                      <ul className="list-disc space-y-1 pl-5">
                        <li>До 15:00 — в день заказа.</li>
                        <li>После 15:00 — на следующий день.</li>
                        <li>Срочная и вечерняя доставка — по согласованию. Стоимость и сроки определяются индивидуально.</li>
                      </ul>
                    </div>
                    <DeliveryExceptionsNotice className="text-xs italic leading-relaxed text-muted-foreground" />
                  </section>

                  <section aria-labelledby="delivery-pickup-title" className="space-y-3 border-t border-border pt-6">
                    <h3 id="delivery-pickup-title" className="font-serif text-base font-medium text-foreground">
                      Самовывоз
                    </h3>
                    <p><span className="font-medium text-foreground">Стоимость:</span> бесплатно.</p>
                    <p><span className="font-medium text-foreground">Сроки:</span> по предварительному звонку.</p>
                    <p><span className="font-medium text-foreground">Адрес:</span> Москва, Садовническая ул., д. 57, стр. 1.</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Только выдача предварительно оплаченных заказов. Шоурум не предусмотрен.
                    </p>
                  </section>

                  <section aria-labelledby="delivery-outside-title" className="space-y-3 border-t border-border pt-6">
                    <h3 id="delivery-outside-title" className="font-serif text-base font-medium text-foreground">
                      Доставка за МКАД
                    </h3>
                    <p><span className="font-medium text-foreground">Стоимость:</span> рассчитывается индивидуально.</p>
                    <p><span className="font-medium text-foreground">Сроки:</span> по согласованию.</p>
                  </section>

                  <section aria-labelledby="delivery-russia-title" className="space-y-3 border-t border-border pt-6">
                    <h3 id="delivery-russia-title" className="font-serif text-base font-medium text-foreground">
                      Доставка по России · СДЭК
                    </h3>
                    <p><span className="font-medium text-foreground">Стоимость:</span> по тарифам СДЭК.</p>
                    <p><span className="font-medium text-foreground">Сроки:</span> рассчитываются индивидуально при оформлении заказа.</p>
                  </section>
                </div>
              </TabsContent>
            </Tabs>
            {hasOwnDescription && collectionBlock}
            {activeTab === 'attributes' && (
              <div className={hasOwnDescription && collectionBlock ? 'mt-10' : 'mt-4'}>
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
              </div>
            )}
          </div>
        </div>
        <RelatedCollection product={product} />
      </div>
    </Layout>
  );
}
