import React, { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Layout } from '@/components/layout';
import { ProductCard } from '@/components/product-card';
import products, { type Product } from '@/data/products';
import { collectionDescriptions } from '@/data/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Grid2X2, Rows3, Search, X } from 'lucide-react';
import { useInventory } from '@/hooks/use-inventory';

type CatalogView = 'large' | 'compact';
type CatalogCategory = {
  slug: string;
  label: string;
  subcategories: string[];
  productCategories?: string[];
  productNameIncludes?: string[];
};
type CatalogGridEntry =
  | { type: 'product'; key: string; product: Product; featured: boolean }
  | { type: 'collection-copy'; key: string; product: Product; mobileSpan: number; desktopSpan: number };

const catalogCategories: CatalogCategory[] = [
  { slug: 'tea-coffee-pairs-trios', label: 'Чайные пары / Кофейные пары / Трио', subcategories: ['Чайные пары', 'Кофейные пары', 'Трио'] },
  { slug: 'sets', label: 'Наборы', subcategories: ['Наборы'] },
  { slug: 'teapots', label: 'Чайники/ Кофейники', subcategories: ['Чайники', 'Кофейники'] },
  { slug: 'sugar-bowls', label: 'Сахарницы', subcategories: ['Сахарницы'] },
  { slug: 'salt-cellars', label: 'Солонки', subcategories: ['Солонки'] },
  { slug: 'egg-cups', label: 'Пашотницы', subcategories: ['Пашотница'], productNameIncludes: ['пашотница'] },
  { slug: 'milk-jugs', label: 'Молочники', subcategories: ['Молочники', 'Кувшины'], productNameIncludes: ['молочник'] },
  { slug: 'dishes', label: 'Блюда', subcategories: ['Блюда'] },
  { slug: 'cake-stands', label: 'Тортницы', subcategories: ['Тортницы'] },
  { slug: 'sauceboats', label: 'Соусники', subcategories: ['Соусники'] },
  { slug: 'salad-bowls', label: 'Салатники', subcategories: ['Салатники'] },
  { slug: 'plates', label: 'Тарелки', subcategories: ['Тарелки'] },
  { slug: 'rosettes', label: 'Розетки', subcategories: ['Розетки'] },
  { slug: 'pials', label: 'Пиалы', subcategories: ['Пиалы'] },
  { slug: 'soup-tureens', label: 'Супницы', subcategories: ['Супницы'] },
  { slug: 'candlesticks', label: 'Подсвечники', subcategories: ['Подсвечники'] },
  { slug: 'butter-dishes', label: 'Масленки', subcategories: ['Масленки'], productNameIncludes: ['для масла'] },
  { slug: 'glassware', label: 'Бокалы / Стопки / Рюмки', subcategories: ['Бокалы', 'Стопки', 'Рюмки'] },
  { slug: 'cutlery', label: 'Приборы', subcategories: ['Приборы'] },
  { slug: 'tiered-stands', label: 'Этажерки', subcategories: ['Этажерки'] },
  { slug: 'trays', label: 'Подносы', subcategories: ['Подносы'] },
  { slug: 'vases', label: 'Вазы', subcategories: ['Вазы'] },
  { slug: 'decor', label: 'Декор', subcategories: ['Декор'], productCategories: ['Декор'] },
];

const catalogViewStorageKey = 'altamo-catalog-view-preference';

function matchesCatalogCategory(product: Product, category: CatalogCategory) {
  const matchesSubcategory = category.subcategories.some(
    subcategory => subcategory.toLowerCase() === product.subcategory.toLowerCase(),
  );
  const matchesProductCategory = category.productCategories?.some(
    productCategory => productCategory.toLowerCase() === product.category.toLowerCase(),
  ) ?? false;
  const matchesProductName = category.productNameIncludes?.some(
    phrase => product.name.toLowerCase().includes(phrase.toLowerCase()),
  ) ?? false;

  return matchesSubcategory || matchesProductCategory || matchesProductName;
}

function formatColorName(color: string) {
  const trimmedColor = color.trim();
  return trimmedColor
    ? `${trimmedColor.charAt(0).toLocaleUpperCase('ru-RU')}${trimmedColor.slice(1)}`
    : trimmedColor;
}

function formatManufacturerName(brand: string) {
  return brand
    .toLocaleLowerCase('ru-RU')
    .replace(/(^|\s)\S/gu, character => character.toLocaleUpperCase('ru-RU'));
}

function formatProductCount(count: number) {
  const lastTwoDigits = count % 100;
  const lastDigit = count % 10;

  if (lastTwoDigits >= 11 && lastTwoDigits <= 14) return `${count} предметов`;
  if (lastDigit === 1) return `${count} предмет`;
  if (lastDigit >= 2 && lastDigit <= 4) return `${count} предмета`;
  return `${count} предметов`;
}

function getInitialCatalogView(): CatalogView {
  if (typeof window === 'undefined') return 'compact';
  const saved = window.localStorage.getItem(catalogViewStorageKey);
  if (saved === 'large' || saved === 'compact') return saved;
  return 'compact';
}

export default function Catalog({ params }: { params?: { category?: string } }) {
  const { soldOutIds } = useInventory();
  const [, setLocation]                            = useLocation();
  const [search, setSearch]                       = useState('');
  const [isSearchOpen, setIsSearchOpen]           = useState(false);
  const [sort, setSort]                           = useState('newest');
  const [catalogView, setCatalogView]             = useState<CatalogView>(getInitialCatalogView);
  const categoryFilter                            = params?.category ? decodeURIComponent(params.category) : null;
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedBrands, setSelectedBrands]       = useState<string[]>([]);
  const [selectedCollections, setSelectedCollections] = useState<string[]>([]);
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>([]);
  const [selectedColors, setSelectedColors]       = useState<string[]>([]);
  const [selectedCountries, setSelectedCountries] = useState<string[]>([]);
  const [minPrice, setMinPrice]                   = useState('');
  const [maxPrice, setMaxPrice]                   = useState('');
  const selectedCatalogCategory = catalogCategories.find(category => category.slug === categoryFilter);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const b = q.get('brand');
    if (b) setSelectedBrands([decodeURIComponent(b)]);
  }, []);

  const allBrands    = [...new Set(products.map(p => p.brand))];
  const allCollections = [...new Set(products.map(p => p.collection))]
    .filter(collection => Boolean(collection) && collection !== 'Винтажная коллекция');
  const allMaterials = [...new Set(products.flatMap(p => p.material))]
    .filter(material => material !== 'Фарфор и металл');
  const allColors = [...new Set(products.flatMap(p => p.color.map(formatColorName)))];
  const allCountries = [...new Set(products.map(p => p.country))];
  const selectedCollectionDescription = selectedCollections.length === 1
    ? collectionDescriptions[selectedCollections[0]]
    : undefined;
  const hasActiveFilters = Boolean(
    categoryFilter
    || selectedCategories.length
    || search
    || selectedBrands.length
    || selectedCollections.length
    || selectedMaterials.length
    || selectedColors.length
    || selectedCountries.length
    || minPrice
    || maxPrice,
  );

  function toggleFilter(val: string, state: string[], setState: (v: string[]) => void) {
    setState(state.includes(val) ? state.filter(v => v !== val) : [...state, val]);
  }

  function chooseCatalogView(view: CatalogView) {
    setCatalogView(view);
    window.localStorage.setItem(catalogViewStorageKey, view);
  }

  function toggleCategory(slug: string) {
    if (categoryFilter) {
      if (categoryFilter === slug && selectedCategories.length === 0) {
        setLocation('/catalog');
        return;
      }
      setLocation('/catalog');
    }
    toggleFilter(slug, selectedCategories, setSelectedCategories);
  }

  const filteredProducts = products.filter(p => {
    if (soldOutIds.includes(p.id)) return false;
    if (selectedCategories.length > 0) {
      const matchesAnySelectedCategory = selectedCategories.some(slug => {
        const category = catalogCategories.find(option => option.slug === slug);
        return category ? matchesCatalogCategory(p, category) : false;
      });
      if (!matchesAnySelectedCategory) return false;
    } else if (categoryFilter && selectedCatalogCategory) {
      if (!matchesCatalogCategory(p, selectedCatalogCategory)) return false;
    } else if (categoryFilter && p.category.toLowerCase() !== categoryFilter.toLowerCase() && p.subcategory.toLowerCase() !== categoryFilter.toLowerCase()) {
      return false;
    }
    if (search && !p.name.toLowerCase().includes(search.toLowerCase()) && !p.brand.toLowerCase().includes(search.toLowerCase())) return false;
    if (selectedBrands.length > 0 && !selectedBrands.includes(p.brand)) return false;
    if (selectedCollections.length > 0 && !selectedCollections.includes(p.collection)) return false;
    if (selectedMaterials.length > 0 && !selectedMaterials.some(m => p.material.includes(m))) return false;
    if (selectedColors.length > 0) {
      const productColors = p.color.map(formatColorName);
      if (!selectedColors.some(color => productColors.includes(color))) return false;
    }
    if (selectedCountries.length > 0 && !selectedCountries.includes(p.country)) return false;
    if ((minPrice || maxPrice) && p.price === null) return false;
    if (minPrice && p.price !== null && p.price < Number(minPrice)) return false;
    if (maxPrice && p.price !== null && p.price > Number(maxPrice)) return false;
    return true;
  });
  if (sort !== 'newest') {
    filteredProducts.sort((a, b) => {
      if (a.price === null) return b.price === null ? 0 : 1;
      if (b.price === null) return -1;
      return sort === 'price-asc' ? a.price - b.price : b.price - a.price;
    });
  }
  const collectionPositions = new Map<string, number>();
  const featuredProductIds = new Set<string>();
  for (const product of filteredProducts) {
    const collectionKey = product.collection.trim() || '__without_collection__';
    const position = collectionPositions.get(collectionKey) ?? 0;
    if (position === 0 || position % 5 === 0) featuredProductIds.add(product.id);
    collectionPositions.set(collectionKey, position + 1);
  }
  const catalogGridEntries: CatalogGridEntry[] = [];
  let mobileColumnsUsed = 0;
  let desktopColumnsUsed = 0;

  const addCollectionCopy = (product: Product, key: string) => {
    const mobileSpan = mobileColumnsUsed > 0 ? 2 - mobileColumnsUsed : 0;
    const desktopSpan = desktopColumnsUsed > 0 ? 3 - desktopColumnsUsed : 0;
    if (mobileSpan === 0 && desktopSpan === 0) return;

    catalogGridEntries.push({
      type: 'collection-copy',
      key,
      product,
      mobileSpan,
      desktopSpan,
    });
    mobileColumnsUsed = 0;
    desktopColumnsUsed = 0;
  };

  for (const product of filteredProducts) {
    const featured = featuredProductIds.has(product.id);
    if (catalogView === 'compact' && featured && (mobileColumnsUsed > 0 || desktopColumnsUsed > 0)) {
      addCollectionCopy(product, `collection-copy-before-${product.id}`);
    }

    catalogGridEntries.push({
      type: 'product',
      key: product.id,
      product,
      featured,
    });

    if (catalogView === 'compact' && !featured) {
      mobileColumnsUsed = (mobileColumnsUsed + 1) % 2;
      desktopColumnsUsed = (desktopColumnsUsed + 1) % 3;
    } else {
      mobileColumnsUsed = 0;
      desktopColumnsUsed = 0;
    }
  }

  if (
    catalogView === 'compact'
    && filteredProducts.length > 0
    && (mobileColumnsUsed > 0 || desktopColumnsUsed > 0)
  ) {
    addCollectionCopy(filteredProducts[filteredProducts.length - 1], 'collection-copy-after-last-product');
  }

  return (
    <Layout>
      <div
        className="catalog-surface flex-1 bg-[#F3EEE5]"
        style={{
          '--foreground':         '31 24% 22%',   /* #504532 bolotny */
          '--muted-foreground':   '31 12% 46%',   /* muted warm brown */
          '--border':             '31 14% 72%',   /* soft warm border */
          '--input':              '38 30% 90%',   /* light input bg */
          '--secondary':          '38 30% 90%',
          '--primary':            '31 24% 22%',
          '--primary-foreground': '38 37% 93%',
          color: '#504532',
        } as React.CSSProperties}
      >
        <div className="container mx-auto px-4 py-12">

          {/* Header */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-6 md:mb-12 gap-6 pb-4 md:pb-6 border-b border-border">
            <div>
              <h1 className="font-serif text-5xl">
                {selectedCategories.length === 1
                  ? catalogCategories.find(category => category.slug === selectedCategories[0])?.label
                  : selectedCategories.length > 1
                    ? 'Выбранные категории'
                    : selectedCatalogCategory?.label ?? (categoryFilter ? categoryFilter.charAt(0).toUpperCase() + categoryFilter.slice(1) : 'Все предметы')}
              </h1>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 w-full md:w-auto items-stretch sm:items-end">
              <div className="flex items-center justify-between sm:justify-start gap-4">
                {hasActiveFilters && (
                  <p className="text-xs uppercase tracking-widest text-muted-foreground md:mr-2">
                    {formatProductCount(filteredProducts.length)}
                  </p>
                )}
                <div className="flex items-center gap-2" role="group" aria-label="Вид каталога">
                  <span className="text-[10px] uppercase tracking-widest text-muted-foreground hidden xl:inline">Вид</span>
                  <button
                    type="button"
                    aria-label="Показывать крупные карточки"
                    aria-pressed={catalogView === 'large'}
                    onClick={() => chooseCatalogView('large')}
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                      catalogView === 'large'
                        ? 'border-[#504532] bg-[#504532] text-[#F3EEE5]'
                        : 'border-[#504532]/30 text-[#504532]/40 hover:text-[#504532]'
                    }`}
                  >
                    <Rows3 className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Показывать компактную сетку"
                    aria-pressed={catalogView === 'compact'}
                    onClick={() => chooseCatalogView('compact')}
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                      catalogView === 'compact'
                        ? 'border-[#504532] bg-[#504532] text-[#F3EEE5]'
                        : 'border-[#504532]/30 text-[#504532]/40 hover:text-[#504532]'
                    }`}
                  >
                    <Grid2X2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              {isSearchOpen && (
                <Input
                  autoFocus
                  placeholder="Поиск..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Escape') {
                      setSearch('');
                      setIsSearchOpen(false);
                    }
                  }}
                  className="md:hidden rounded-xl border-border bg-transparent w-full sm:w-64 h-10"
                />
              )}
              <Input
                placeholder="Поиск..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="hidden md:block rounded-xl border-border bg-transparent w-full sm:w-64 h-10"
              />
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  aria-label={isSearchOpen ? 'Закрыть поиск' : 'Открыть поиск'}
                  aria-expanded={isSearchOpen}
                  onClick={() => {
                    if (isSearchOpen) setSearch('');
                    setIsSearchOpen(open => !open);
                  }}
                  className={`md:hidden inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    isSearchOpen
                      ? 'bg-[#504532]/10 text-[#504532]'
                      : 'text-[#504532]/55 hover:bg-[#504532]/8 hover:text-[#504532]'
                  }`}
                >
                  {isSearchOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
                </button>
                <select
                  value={sort}
                  onChange={e => setSort(e.target.value)}
                  className="flex-1 sm:flex-none h-10 px-4 py-2 border border-border bg-transparent rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-primary uppercase tracking-widest text-xs min-w-[200px]"
                >
                  <option value="newest">Новые поступления</option>
                  <option value="price-asc">Сначала дешевле</option>
                  <option value="price-desc">Сначала дороже</option>
                </select>
              </div>
            </div>
          </div>

          {/* Sidebar + grid */}
          <div className="flex flex-col lg:flex-row gap-12">
            <aside className="w-full lg:w-64 shrink-0">
              <Accordion type="multiple" className="w-full">

                <AccordionItem value="category" className="border-border">
                  <AccordionTrigger className="font-serif text-lg hover:no-underline">Категории</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3 mt-2">
                      <div className="flex items-center space-x-3">
                        <Checkbox
                          id="category-all"
                          checked={selectedCategories.length === 0 && !categoryFilter}
                          onCheckedChange={() => {
                            setSelectedCategories([]);
                            setLocation('/catalog');
                          }}
                          className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                        />
                        <Label htmlFor="category-all" className="text-sm font-light cursor-pointer leading-none">
                          Все предметы
                        </Label>
                      </div>
                      {catalogCategories.map(category => (
                        <div key={category.slug} className="flex items-center space-x-3">
                          <Checkbox
                            id={`category-${category.slug}`}
                            checked={
                              selectedCategories.includes(category.slug)
                              || (categoryFilter === category.slug && selectedCategories.length === 0)
                            }
                            onCheckedChange={() => toggleCategory(category.slug)}
                            className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                          />
                          <Label htmlFor={`category-${category.slug}`} className="text-sm font-light cursor-pointer leading-none">
                            {category.label}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="brand" className="border-border">
                  <AccordionTrigger className="font-serif text-lg hover:no-underline">Мануфактура</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3 mt-2">
                      {allBrands.map(brand => (
                        <div key={brand} className="flex items-center space-x-3">
                          <Checkbox
                            id={`brand-${brand}`}
                            checked={selectedBrands.includes(brand)}
                            onCheckedChange={() => toggleFilter(brand, selectedBrands, setSelectedBrands)}
                            className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                          />
                          <Label htmlFor={`brand-${brand}`} className="text-sm font-light cursor-pointer leading-none">{formatManufacturerName(brand)}</Label>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="series" className="border-border">
                  <AccordionTrigger className="font-serif text-lg hover:no-underline">Серия</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3 mt-2">
                      {allCollections.map(collection => (
                        <div key={collection} className="flex items-center space-x-3">
                          <Checkbox
                            id={`series-${collection}`}
                            checked={selectedCollections.includes(collection)}
                            onCheckedChange={() => toggleFilter(collection, selectedCollections, setSelectedCollections)}
                            className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                          />
                          <Label htmlFor={`series-${collection}`} className="text-sm font-light cursor-pointer leading-none">{collection}</Label>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="material" className="border-border">
                  <AccordionTrigger className="font-serif text-lg hover:no-underline">Материал</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3 mt-2">
                      {allMaterials.map(mat => (
                        <div key={mat} className="flex items-center space-x-3">
                          <Checkbox
                            id={`mat-${mat}`}
                            checked={selectedMaterials.includes(mat)}
                            onCheckedChange={() => toggleFilter(mat, selectedMaterials, setSelectedMaterials)}
                            className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                          />
                          <Label htmlFor={`mat-${mat}`} className="text-sm font-light cursor-pointer leading-none">{mat}</Label>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="more-filters" className="border-border">
                  <AccordionTrigger className="font-serif text-lg hover:no-underline">Еще фильтры</AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-6 mt-2">
                      <section>
                        <h3 className="text-xs uppercase tracking-widest text-muted-foreground mb-3">Цвет</h3>
                        <div className="space-y-3">
                          {allColors.map(color => (
                            <div key={color} className="flex items-center space-x-3">
                              <Checkbox
                                id={`color-${color}`}
                                checked={selectedColors.includes(color)}
                                onCheckedChange={() => toggleFilter(color, selectedColors, setSelectedColors)}
                                className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                              />
                              <Label htmlFor={`color-${color}`} className="text-sm font-light cursor-pointer leading-none">{color}</Label>
                            </div>
                          ))}
                        </div>
                      </section>

                      <section>
                        <h3 className="text-xs uppercase tracking-widest text-muted-foreground mb-3">Страна</h3>
                        <div className="space-y-3">
                          {allCountries.map(country => (
                            <div key={country} className="flex items-center space-x-3">
                              <Checkbox
                                id={`country-${country}`}
                                checked={selectedCountries.includes(country)}
                                onCheckedChange={() => toggleFilter(country, selectedCountries, setSelectedCountries)}
                                className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                              />
                              <Label htmlFor={`country-${country}`} className="text-sm font-light cursor-pointer leading-none">{country}</Label>
                            </div>
                          ))}
                        </div>
                      </section>

                      <section>
                        <h3 className="text-xs uppercase tracking-widest text-muted-foreground mb-3">Цена</h3>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-2">
                            <Label htmlFor="min-price" className="text-xs font-light text-muted-foreground">От, ₽</Label>
                            <Input
                              id="min-price"
                              type="number"
                              min="0"
                              inputMode="numeric"
                              value={minPrice}
                              onChange={event => setMinPrice(event.target.value)}
                              className="h-10 rounded-xl border-border bg-transparent"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="max-price" className="text-xs font-light text-muted-foreground">До, ₽</Label>
                            <Input
                              id="max-price"
                              type="number"
                              min="0"
                              inputMode="numeric"
                              value={maxPrice}
                              onChange={event => setMaxPrice(event.target.value)}
                              className="h-10 rounded-xl border-border bg-transparent"
                            />
                          </div>
                        </div>
                      </section>
                    </div>
                  </AccordionContent>
                </AccordionItem>

              </Accordion>
            </aside>

            <div className="flex-1">
              {selectedCollectionDescription && (
                <section className="mb-10 max-w-3xl" aria-labelledby="collection-description-title">
                  <h2 id="collection-description-title" className="font-serif text-3xl mb-3">
                    {selectedCollections[0]}
                  </h2>
                  <p className="text-sm leading-7 font-light text-muted-foreground">
                    {selectedCollectionDescription}
                  </p>
                </section>
              )}
              {filteredProducts.length > 0 ? (
                <div className={catalogView === 'large'
                  ? 'grid grid-cols-1 gap-y-14'
                  : 'grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-3'}
                >
                  {catalogGridEntries.map(entry => {
                    if (entry.type === 'product') {
                      return (
                        <ProductCard
                          key={entry.key}
                          product={entry.product}
                          view={catalogView}
                          featured={catalogView === 'compact' && entry.featured}
                        />
                      );
                    }

                    const collection = entry.product.collection.trim();
                    const manufacturer = formatManufacturerName(entry.product.brand);
                    const title = collection || manufacturer;
                    const description = collectionDescriptions[collection]
                      ?? (collection
                        ? `${manufacturer} · серия ${collection}.`
                        : `Предметы без указанной серии от ${manufacturer}.`);
                    const spanClasses = [
                      entry.mobileSpan === 0 ? 'hidden' : '',
                      entry.desktopSpan > 0
                        ? entry.mobileSpan > 0
                          ? entry.desktopSpan === 2 ? 'lg:col-span-2' : ''
                          : entry.desktopSpan === 2 ? 'lg:block lg:col-span-2' : 'lg:block'
                        : 'lg:hidden',
                    ].join(' ');

                    return (
                      <section
                        key={entry.key}
                        className={spanClasses}
                        aria-label={`Коллекция ${title}`}
                      >
                        <div className="flex h-full min-h-[240px] flex-col justify-center rounded-2xl border border-[#504532]/15 bg-[#ebe5db] px-5 py-6 md:px-8">
                          <p className="text-[10px] uppercase tracking-[0.12em] text-[#504532]/60">
                            {manufacturer}
                          </p>
                          <h3 className="mt-3 font-serif text-2xl leading-tight text-[#504532]">
                            {title}
                          </h3>
                          <p className="mt-3 line-clamp-5 text-sm font-light leading-6 text-muted-foreground">
                            {description}
                          </p>
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="py-24 text-center bg-secondary/50 border border-border rounded-2xl">
                  <p className="text-muted-foreground mb-6 font-light">По вашему запросу ничего не найдено.</p>
                  <Button variant="outline" className="rounded-xl uppercase tracking-widest text-xs h-12 px-8 bg-transparent"
                    onClick={() => {
                      setSearch('');
                      setSelectedBrands([]);
                      setSelectedCollections([]);
                      setSelectedMaterials([]);
                      setSelectedColors([]);
                      setSelectedCountries([]);
                      setMinPrice('');
                      setMaxPrice('');
                    }}>
                    Сбросить фильтры
                  </Button>
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </Layout>
  );
}
