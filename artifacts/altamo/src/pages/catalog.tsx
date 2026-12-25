import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import { Layout } from '@/components/layout';
import { ProductCard } from '@/components/product-card';
import { catalogProducts, getProductFilterColors, getProductMaterials, getProductSeries, type Product } from '@/data/products';
import { rarityArticles } from '@/data/rarity-articles';
import { catalogCategories, matchesCatalogCategory } from '@/data/catalog-categories';
import { isSameVariant } from '@/data/collection-variants';
import { findCollectionBySlug } from '@/seo/collection-slug';
import { getCatalogCollectionDescription, splitDescriptionParagraphs } from '@/data/product-copy';
import { CollectionDescriptionParagraph } from '@/components/collection-description-paragraph';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Grid2X2, Plus, Rows3, Search, X } from 'lucide-react';
import { getCoatingFilterOptions, getMaterialFilterOptions, sortMaterialFilterOptions } from '@/lib/material-filter';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { sortProductFilterColors } from '@/lib/product-color';
import { useGetProductFilterColors } from '@workspace/api-client-react';

type CatalogView = 'large' | 'compact';
const catalogViewStorageKey = 'altamo-catalog-view-preference';

type SavedCatalogState = {
  search: string;
  isSearchOpen: boolean;
  quickCategoryOverride: 'all' | 'dishes' | 'decor' | 'rarities' | null;
  sort: string;
  selectedCategories: string[];
  selectedBrands: string[];
  brandSearch: string;
  selectedCollections: string[];
  seriesSearch: string;
  selectedMaterials: string[];
  selectedCoatings: string[];
  selectedColors: string[];
  selectedCountries: string[];
  minPrice: string;
  maxPrice: string;
};

function readStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function loadSavedCatalogState(storageKey: string): Partial<SavedCatalogState> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const quick = parsed.quickCategoryOverride;
    return {
      search: typeof parsed.search === 'string' ? parsed.search : '',
      isSearchOpen: Boolean(parsed.isSearchOpen),
      quickCategoryOverride:
        quick === 'all' || quick === 'dishes' || quick === 'decor' || quick === 'rarities'
          ? quick
          : null,
      sort: typeof parsed.sort === 'string' ? parsed.sort : 'newest',
      selectedCategories: readStringArray(parsed.selectedCategories).filter(slug =>
        catalogCategories.some(category => category.slug === slug),
      ),
      selectedBrands: [...new Set(readStringArray(parsed.selectedBrands).map(normalizeBrandValue))],
      brandSearch: typeof parsed.brandSearch === 'string' ? parsed.brandSearch : '',
      selectedCollections: readStringArray(parsed.selectedCollections),
      seriesSearch: typeof parsed.seriesSearch === 'string' ? parsed.seriesSearch : '',
      selectedMaterials: readStringArray(parsed.selectedMaterials),
      selectedCoatings: readStringArray(parsed.selectedCoatings),
      selectedColors: readStringArray(parsed.selectedColors),
      selectedCountries: [...new Set(readStringArray(parsed.selectedCountries).flatMap(getProductFilterCountries))],
      minPrice: typeof parsed.minPrice === 'string' ? parsed.minPrice : '',
      maxPrice: typeof parsed.maxPrice === 'string' ? parsed.maxPrice : '',
    };
  } catch {
    return {};
  }
}

const legacyBrandAliases: Record<string, string> = {
  'VILLEROY & BOCH': 'Villeroy & Boch',
  'WMF (вилочка)': 'WMF',
  'Rudolf Kammer': 'Rudolf Kämmer',
  'Gebruder Reiner': 'Gebrüder Reiner',
};

function normalizeBrandValue(brand: string): string {
  return legacyBrandAliases[brand] ?? brand;
}

function formatManufacturerName(brand: string) {
  return brand;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLocaleLowerCase('ru-RU');
}

export function getProductFilterCountries(country: string): string[] {
  if (!country) return [];
  const countries = country
    .split(',')
    .map(part => part.trim())
    .filter(Boolean)
    .map(part => (part === 'Англия' ? 'Великобритания' : part));
  return [...new Set(countries)];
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

export default function Catalog({ params }: { params?: { category?: string; collection?: string } }) {
  const filterColorsQuery = useGetProductFilterColors();
  const filterColorsByProductId = useMemo(
    () => new Map((filterColorsQuery.data?.items ?? []).map(item => [item.productId, item.colors])),
    [filterColorsQuery.data],
  );
  const [, setLocation]                            = useLocation();
  const categoryFilter                            = params?.category ? decodeURIComponent(params.category) : null;
  const routeCollection                           = useMemo(
    () => params?.collection ? findCollectionBySlug(params.collection, catalogProducts.map(getProductSeries)) : undefined,
    [params?.collection],
  );
  const variantItemId                             = routeCollection
    ? new URLSearchParams(window.location.search).get('item')
    : null;
  const variantAnchor                             = variantItemId
    ? catalogProducts.find(product => product.id === variantItemId)
    : undefined;
  const catalogStateStorageKey                    = `altamo-catalog-state-v1:${routeCollection ? `collection:${routeCollection}:${variantItemId ?? ''}` : categoryFilter ?? 'all'}`;
  const initialSavedState                         = useMemo(
    () => loadSavedCatalogState(catalogStateStorageKey),
    [catalogStateStorageKey],
  );
  const [search, setSearch]                       = useState(() => initialSavedState.search ?? '');
  const [isSearchOpen, setIsSearchOpen]           = useState(() => initialSavedState.isSearchOpen ?? false);
  const [isFiltersOpen, setIsFiltersOpen]         = useState(false);
  const [isTabletFiltersOpen, setIsTabletFiltersOpen] = useState(false);
  const [quickCategoryOverride, setQuickCategoryOverride] = useState<'all' | 'dishes' | 'decor' | 'rarities' | null>(
    () => initialSavedState.quickCategoryOverride ?? null,
  );
  const [sort, setSort]                           = useState(() => initialSavedState.sort ?? 'newest');
  const [catalogView, setCatalogView]             = useState<CatalogView>(getInitialCatalogView);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(() => initialSavedState.selectedCategories ?? []);
  const [selectedBrands, setSelectedBrands]       = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      const b = new URLSearchParams(window.location.search).get('brand');
      if (b) return [normalizeBrandValue(decodeURIComponent(b))];
    }
    return initialSavedState.selectedBrands ?? [];
  });
  const [brandSearch, setBrandSearch]             = useState(() => initialSavedState.brandSearch ?? '');
  const [selectedCollections, setSelectedCollections] = useState<string[]>(
    () => routeCollection ? [routeCollection] : initialSavedState.selectedCollections ?? [],
  );
  const [seriesSearch, setSeriesSearch]           = useState(() => initialSavedState.seriesSearch ?? '');
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>(() => initialSavedState.selectedMaterials ?? []);
  const [selectedCoatings, setSelectedCoatings]   = useState<string[]>(() => initialSavedState.selectedCoatings ?? []);
  const [selectedColors, setSelectedColors]       = useState<string[]>(() => initialSavedState.selectedColors ?? []);
  const [selectedCountries, setSelectedCountries] = useState<string[]>(() => initialSavedState.selectedCountries ?? []);
  const [minPrice, setMinPrice]                   = useState(() => initialSavedState.minPrice ?? '');
  const [maxPrice, setMaxPrice]                   = useState(() => initialSavedState.maxPrice ?? '');

  useEffect(() => {
    try {
      const snapshot: SavedCatalogState = {
        search,
        isSearchOpen,
        quickCategoryOverride,
        sort,
        selectedCategories,
        selectedBrands,
        brandSearch,
        selectedCollections,
        seriesSearch,
        selectedMaterials,
        selectedCoatings,
        selectedColors,
        selectedCountries,
        minPrice,
        maxPrice,
      };
      window.sessionStorage.setItem(catalogStateStorageKey, JSON.stringify(snapshot));
    } catch {
      // Ignore storage errors.
    }
  }, [
    catalogStateStorageKey,
    search,
    isSearchOpen,
    quickCategoryOverride,
    sort,
    selectedCategories,
    selectedBrands,
    brandSearch,
    selectedCollections,
    seriesSearch,
    selectedMaterials,
    selectedCoatings,
    selectedColors,
    selectedCountries,
    minPrice,
    maxPrice,
  ]);
  const selectedCatalogCategory = catalogCategories.find(category => category.slug === categoryFilter);
  const activeQuickCategory = selectedCategories.length > 0
    ? null
    : categoryFilter?.toLocaleLowerCase('ru-RU') === 'посуда'
      ? 'dishes'
      : categoryFilter === 'decor'
        ? 'decor'
        : categoryFilter
          ? null
          : quickCategoryOverride ?? 'all';

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const b = q.get('brand');
    if (b) setSelectedBrands([normalizeBrandValue(decodeURIComponent(b))]);
  }, []);

  const allBrands = useMemo(
    () =>
      [...new Set(catalogProducts.map(p => p.brand))]
        .filter(brand => Boolean(brand))
        .sort((first, second) => first.localeCompare(second, 'ru-RU', { sensitivity: 'base' })),
    [],
  );
  const visibleBrands = useMemo(
    () => {
      const normalizedQuery = normalizeSearchText(brandSearch.trim());
      if (!normalizedQuery) return allBrands;
      return allBrands.filter(brand =>
        normalizeSearchText(formatManufacturerName(brand)).includes(normalizedQuery),
      );
    },
    [allBrands, brandSearch],
  );
  const allCollections = useMemo(
    () =>
      [...new Set(catalogProducts.map(getProductSeries))]
        .filter(Boolean)
        .sort((first, second) => first.localeCompare(second, 'ru-RU', { sensitivity: 'base' })),
    [],
  );
  const visibleCollections = useMemo(
    () =>
      allCollections.filter(collection =>
        collection.toLocaleLowerCase('ru-RU').includes(seriesSearch.trim().toLocaleLowerCase('ru-RU')),
      ),
    [allCollections, seriesSearch],
  );
  const allMaterials = useMemo(
    () =>
      sortMaterialFilterOptions([
        ...new Set(catalogProducts.flatMap(product => getMaterialFilterOptions(getProductMaterials(product)))),
      ]),
    [],
  );
  const allCoatings = useMemo(
    () => getCoatingFilterOptions(catalogProducts.flatMap(getProductMaterials)),
    [],
  );
  const allColors = useMemo(
    () =>
      sortProductFilterColors([
        ...new Set(
          catalogProducts.flatMap(product =>
            getProductFilterColors(product, filterColorsByProductId.get(product.id)),
          ),
        ),
      ]),
    [filterColorsByProductId],
  );
  const allCountries = useMemo(
    () =>
      [...new Set(catalogProducts.flatMap(p => getProductFilterCountries(p.country)))]
        .sort((first, second) => first.localeCompare(second, 'ru-RU', { sensitivity: 'base' })),
    [],
  );
  const selectedCollectionName = selectedCollections.length === 1 ? selectedCollections[0] : null;

  const hasActiveFilters = Boolean(
    categoryFilter
    || selectedCategories.length
    || search
    || selectedBrands.length
    || selectedCollections.length
    || selectedMaterials.length
    || selectedCoatings.length
    || selectedColors.length
    || selectedCountries.length
    || minPrice
    || maxPrice,
  );
  const hasMobileAppliedFilters = Boolean(
    selectedCategories.length
    || selectedBrands.length
    || selectedCollections.length
    || selectedMaterials.length
    || selectedCoatings.length
    || selectedColors.length
    || selectedCountries.length
    || minPrice
    || maxPrice,
  );
  const selectedFilterCount = (
    (categoryFilter && selectedCategories.length === 0 ? 1 : 0)
    + selectedCategories.length
    + selectedBrands.length
    + selectedCollections.length
    + selectedMaterials.length
    + selectedCoatings.length
    + selectedColors.length
    + selectedCountries.length
    + (minPrice || maxPrice ? 1 : 0)
  );

  function toggleFilter(val: string, state: string[], setState: (v: string[]) => void) {
    setState(state.includes(val) ? state.filter(v => v !== val) : [...state, val]);
  }

  function chooseCatalogView(view: CatalogView) {
    setCatalogView(view);
    window.localStorage.setItem(catalogViewStorageKey, view);
  }

  function toggleCategory(slug: string) {
    setQuickCategoryOverride(null);
    if (categoryFilter) {
      if (categoryFilter === slug && selectedCategories.length === 0) {
        setLocation('/catalog');
        return;
      }
      setLocation('/catalog');
    }
    toggleFilter(slug, selectedCategories, setSelectedCategories);
  }

  function chooseQuickCategory(category: 'all' | 'dishes' | 'decor' | 'rarities') {
    setSelectedCategories([]);
    setQuickCategoryOverride(category === 'rarities' ? 'rarities' : null);

    if (category === 'dishes') {
      setLocation(`/catalog/${encodeURIComponent('Посуда')}`);
    } else if (category === 'decor') {
      setLocation('/catalog/decor');
    } else {
      setLocation('/catalog');
    }
  }

  function resetFilters() {
    setSelectedCategories([]);
    setSelectedBrands([]);
    setBrandSearch('');
    setSelectedCollections([]);
    setSeriesSearch('');
    setSelectedMaterials([]);
    setSelectedCoatings([]);
    setSelectedColors([]);
    setSelectedCountries([]);
    setMinPrice('');
    setMaxPrice('');
    setQuickCategoryOverride(null);

    if (categoryFilter || new URLSearchParams(window.location.search).has('brand')) {
      setLocation('/catalog');
    }
  }

  const filteredProducts = useMemo(() => {
    const result = catalogProducts.filter(p => {
      if (activeQuickCategory === 'rarities' && !rarityArticles.has(p.article ?? '')) return false;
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
      if (search && !p.name.toLowerCase().includes(search.toLowerCase()) && !p.brand.toLowerCase().includes(search.toLowerCase()) && !getProductSeries(p).toLowerCase().includes(search.toLowerCase())) return false;
      if (selectedBrands.length > 0 && !selectedBrands.includes(p.brand)) return false;
      if (selectedCollections.length > 0 && !selectedCollections.includes(getProductSeries(p))) return false;
      // Opened from a product card: keep to that card's colour variant while its series is selected.
      if (variantAnchor && selectedCollections.length === 1 && selectedCollections[0] === routeCollection
        && !isSameVariant(variantAnchor, p)) return false;
      if (selectedMaterials.length > 0 && !selectedMaterials.some(material => getMaterialFilterOptions(getProductMaterials(p)).includes(material))) return false;
      if (selectedCoatings.length > 0 && !selectedCoatings.some(coating => getCoatingFilterOptions(getProductMaterials(p)).includes(coating))) return false;
      if (selectedColors.length > 0) {
        const productColors = getProductFilterColors(p, filterColorsByProductId.get(p.id));
        if (!selectedColors.some(color => productColors.includes(color))) return false;
      }
      if (
        selectedCountries.length > 0
        && !getProductFilterCountries(p.country).some(country => selectedCountries.includes(country))
      ) return false;
      if ((minPrice || maxPrice) && p.price === null) return false;
      if (minPrice && p.price !== null && p.price < Number(minPrice)) return false;
      if (maxPrice && p.price !== null && p.price > Number(maxPrice)) return false;
      return true;
    });
    if (categoryFilter === 'decor' && sort === 'newest') {
      result.sort(
        (a, b) => Number(b.subcategory === 'Вазы') - Number(a.subcategory === 'Вазы'),
      );
    }
    if (sort !== 'newest') {
      result.sort((a, b) => {
        if (a.price === null) return b.price === null ? 0 : 1;
        if (b.price === null) return -1;
        return sort === 'price-asc' ? a.price - b.price : b.price - a.price;
      });
    }
    return result;
  }, [
    activeQuickCategory,
    selectedCategories,
    categoryFilter,
    selectedCatalogCategory,
    search,
    selectedBrands,
    selectedCollections,
    variantAnchor,
    routeCollection,
    selectedMaterials,
    selectedCoatings,
    selectedColors,
    filterColorsByProductId,
    selectedCountries,
    minPrice,
    maxPrice,
    sort,
  ]);

  // One heading for every screen size. Choosing several categories reads «Редкости», even within one group.
  const chosenCategoryTitle = activeQuickCategory === 'rarities'
    ? 'Раритеты'
    : selectedCategories.length > 1
      ? 'Редкости'
      : selectedCategories.length === 1
      ? catalogCategories.find(category => category.slug === selectedCategories[0])?.label
      : selectedCategories.length === 0 && categoryFilter
        ? selectedCatalogCategory?.label ?? categoryFilter.charAt(0).toUpperCase() + categoryFilter.slice(1)
        : undefined;
  const resultCategories = [...new Set(filteredProducts.map(product => product.category))];
  const groupTitle = chosenCategoryTitle
    ?? (resultCategories.length > 1 ? 'Редкости' : resultCategories[0] ?? 'Все предметы');
  const hasSeveralSeriesOrBrands = selectedCollections.length > 1 || selectedBrands.length > 1;
  const catalogTitle = !hasMobileAppliedFilters && !categoryFilter && activeQuickCategory !== 'rarities'
    ? 'Все предметы'
    : selectedCollections.length === 1
      ? selectedCollections[0]
      : selectedBrands.length === 1
        ? formatManufacturerName(selectedBrands[0])
        : !hasSeveralSeriesOrBrands && selectedMaterials.length === 1
          ? selectedMaterials[0]
          : groupTitle;
  const selectedCollectionDescription = selectedCollectionName
    ? getCatalogCollectionDescription(selectedCollectionName, filteredProducts)
    : "";
  const selectedCollectionDescriptionParagraphs = selectedCollectionDescription
    ? splitDescriptionParagraphs(selectedCollectionDescription)
    : [];

  const renderCatalogViewToggle = (mobileSubtle = false) => (
    <div className="flex items-center gap-2" role="group" aria-label="Вид каталога">
      <span className="text-[10px] uppercase tracking-widest text-muted-foreground hidden xl:inline">Вид</span>
      <button
        type="button"
        aria-label="Показывать крупные карточки"
        aria-pressed={catalogView === 'large'}
        onClick={() => chooseCatalogView('large')}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Rows3
          className={`h-4 w-4 transition-colors ${
            catalogView === 'large'
              ? mobileSubtle ? 'text-foreground/75' : 'text-foreground'
              : mobileSubtle ? 'text-foreground/30 hover:text-foreground/65' : 'text-foreground/40 hover:text-foreground'
          }`}
          aria-hidden="true"
        />
      </button>
      <button
        type="button"
        aria-label="Показывать компактную сетку"
        aria-pressed={catalogView === 'compact'}
        onClick={() => chooseCatalogView('compact')}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Grid2X2
          className={`h-4 w-4 transition-colors ${
            catalogView === 'compact'
              ? mobileSubtle ? 'text-foreground/75' : 'text-foreground'
              : mobileSubtle ? 'text-foreground/30 hover:text-foreground/65' : 'text-foreground/40 hover:text-foreground'
          }`}
          aria-hidden="true"
        />
      </button>
    </div>
  );

  const renderSortSelect = (className: string) => (
    <select
      value={sort}
      onChange={event => setSort(event.target.value)}
      className={className}
    >
      <option value="newest">Новые поступления</option>
      <option value="price-asc">Сначала дешевле</option>
      <option value="price-desc">Сначала дороже</option>
    </select>
  );

  const renderFilterControls = (idPrefix: string) => (
    <Accordion type="multiple" className="w-full">
      <AccordionItem value="category" className="border-border">
        <AccordionTrigger className="font-serif text-lg hover:no-underline">Категории</AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3 mt-2">
            <div className="flex items-center space-x-3">
              <Checkbox
                id={`${idPrefix}-category-all`}
                checked={selectedCategories.length === 0 && !categoryFilter}
                onCheckedChange={() => {
                  setSelectedCategories([]);
                  setQuickCategoryOverride('all');
                  setLocation('/catalog');
                }}
                className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
              />
              <Label htmlFor={`${idPrefix}-category-all`} className="text-sm font-light cursor-pointer leading-none">
                Все предметы
              </Label>
            </div>
            {catalogCategories.map(category => (
              <div key={category.slug} className="flex items-center space-x-3">
                <Checkbox
                  id={`${idPrefix}-category-${category.slug}`}
                  checked={
                    selectedCategories.includes(category.slug)
                    || (categoryFilter === category.slug && selectedCategories.length === 0)
                  }
                  onCheckedChange={() => toggleCategory(category.slug)}
                  className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                />
                <Label htmlFor={`${idPrefix}-category-${category.slug}`} className="text-sm font-light cursor-pointer leading-none">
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
            <Input
              type="search"
              aria-label="Поиск по мануфактуре"
              placeholder="Найти мануфактуру…"
              value={brandSearch}
              onChange={event => setBrandSearch(event.target.value)}
              className="h-9 rounded-lg border-border bg-transparent text-sm"
            />
            {visibleBrands.map(brand => (
              <div key={brand} className="flex items-center space-x-3">
                <Checkbox
                  id={`${idPrefix}-brand-${brand}`}
                  checked={selectedBrands.includes(brand)}
                  onCheckedChange={() => toggleFilter(brand, selectedBrands, setSelectedBrands)}
                  className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                />
                <Label htmlFor={`${idPrefix}-brand-${brand}`} className="text-sm font-light cursor-pointer leading-none">
                  {formatManufacturerName(brand)}
                </Label>
              </div>
            ))}
            {visibleBrands.length === 0 && (
              <p className="text-sm font-light text-muted-foreground">Мануфактуры не найдены</p>
            )}
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="series" className="border-border">
        <AccordionTrigger className="font-serif text-lg hover:no-underline">Серия</AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3 mt-2">
            <Input
              type="search"
              aria-label="Поиск по серии"
              placeholder="Найти серию"
              value={seriesSearch}
              onChange={event => setSeriesSearch(event.target.value)}
              className="h-9 rounded-lg border-border bg-transparent text-sm"
            />
            {visibleCollections.map(collection => (
              <div key={collection} className="flex items-center space-x-3">
                <Checkbox
                  id={`${idPrefix}-series-${collection}`}
                  checked={selectedCollections.includes(collection)}
                  onCheckedChange={() => toggleFilter(collection, selectedCollections, setSelectedCollections)}
                  className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                />
                <Label htmlFor={`${idPrefix}-series-${collection}`} className="text-sm font-light cursor-pointer leading-none">
                  {collection}
                </Label>
              </div>
            ))}
            {visibleCollections.length === 0 && (
              <p className="text-sm font-light text-muted-foreground">Серии не найдены</p>
            )}
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="color" className="border-border">
        <AccordionTrigger className="font-serif text-lg hover:no-underline">Цвет</AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3 mt-2">
            {allColors.map(color => (
              <div key={color} className="flex items-center space-x-3">
                <Checkbox
                  id={`${idPrefix}-color-${color}`}
                  checked={selectedColors.includes(color)}
                  onCheckedChange={() => toggleFilter(color, selectedColors, setSelectedColors)}
                  className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                />
                <Label htmlFor={`${idPrefix}-color-${color}`} className="text-sm font-light cursor-pointer leading-none">
                  {color}
                </Label>
              </div>
            ))}
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="material" className="border-border">
        <AccordionTrigger className="font-serif text-lg hover:no-underline">Материал</AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3 mt-2">
            {allMaterials.map(material => (
              <div key={material} className="flex items-center space-x-3">
                <Checkbox
                  id={`${idPrefix}-material-${material}`}
                  checked={selectedMaterials.includes(material)}
                  onCheckedChange={() => toggleFilter(material, selectedMaterials, setSelectedMaterials)}
                  className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                />
                <Label htmlFor={`${idPrefix}-material-${material}`} className="text-sm font-light cursor-pointer leading-none">
                  {material}
                </Label>
              </div>
            ))}
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="coating" className="border-border">
        <AccordionTrigger className="font-serif text-lg hover:no-underline">Покрытие</AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3 mt-2">
            {allCoatings.map(coating => (
              <div key={coating} className="flex items-center space-x-3">
                <Checkbox
                  id={`${idPrefix}-coating-${coating}`}
                  checked={selectedCoatings.includes(coating)}
                  onCheckedChange={() => toggleFilter(coating, selectedCoatings, setSelectedCoatings)}
                  className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                />
                <Label htmlFor={`${idPrefix}-coating-${coating}`} className="text-sm font-light cursor-pointer leading-none">
                  {coating}
                </Label>
              </div>
            ))}
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="country" className="border-border">
        <AccordionTrigger className="font-serif text-lg hover:no-underline">Страна</AccordionTrigger>
        <AccordionContent>
          <div className="space-y-3 mt-2">
            {allCountries.map(country => (
              <div key={country} className="flex items-center space-x-3">
                <Checkbox
                  id={`${idPrefix}-country-${country}`}
                  checked={selectedCountries.includes(country)}
                  onCheckedChange={() => toggleFilter(country, selectedCountries, setSelectedCountries)}
                  className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                />
                <Label htmlFor={`${idPrefix}-country-${country}`} className="text-sm font-light cursor-pointer leading-none">
                  {country}
                </Label>
              </div>
            ))}
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="price" className="border-border">
        <AccordionTrigger className="font-serif text-lg hover:no-underline">Цена</AccordionTrigger>
        <AccordionContent>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-min-price`} className="text-xs font-light text-muted-foreground">От, ₽</Label>
              <Input
                id={`${idPrefix}-min-price`}
                type="number"
                min="0"
                inputMode="numeric"
                value={minPrice}
                onChange={event => setMinPrice(event.target.value)}
                className="h-10 rounded-xl border-border bg-transparent"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-max-price`} className="text-xs font-light text-muted-foreground">До, ₽</Label>
              <Input
                id={`${idPrefix}-max-price`}
                type="number"
                min="0"
                inputMode="numeric"
                value={maxPrice}
                onChange={event => setMaxPrice(event.target.value)}
                className="h-10 rounded-xl border-border bg-transparent"
              />
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );

  return (
    <Layout>
      <div
        className="catalog-surface flex-1 bg-background"
      >
        <div className="container mx-auto px-4 py-5 md:py-12">

          {/* Header */}
          <div className="catalog-page-header grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 mb-[18px] md:flex md:justify-between md:items-end md:mb-12 md:gap-6 md:pb-6 md:border-b md:border-border">
            <div className="col-span-2 row-start-1 flex min-w-0 items-center gap-3 md:col-span-1 md:block">
              <h1 className="min-w-0 font-serif text-[clamp(1.75rem,9vw,2.25rem)] md:text-5xl">
                {catalogTitle}
              </h1>
              <div className="ml-auto shrink-0 md:hidden">
                {renderCatalogViewToggle(true)}
              </div>
            </div>

            <div className="col-span-2 row-start-2 w-full md:hidden">
              <nav className="grid grid-cols-4 items-center border-b-[0.5px] border-foreground/20" aria-label="Быстрая навигация по каталогу">
                {([
                  ['all', 'Все'],
                  ['dishes', 'Посуда'],
                  ['decor', 'Декор'],
                  ['rarities', 'Раритеты'],
                ] as const).map(([category, label]) => (
                  <button
                    key={category}
                    type="button"
                    aria-current={activeQuickCategory === category ? 'page' : undefined}
                    onClick={() => chooseQuickCategory(category)}
                    className={`relative flex h-11 items-center justify-center text-[13px] font-light transition-colors after:absolute after:inset-x-1/4 after:bottom-0 after:h-px after:bg-foreground after:transition-transform ${
                      activeQuickCategory === category
                        ? 'text-foreground after:scale-x-100'
                        : 'text-foreground/75 after:scale-x-0'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </nav>

              <div className="flex h-12 items-center gap-2 border-b-[0.5px] border-foreground/20">
                <Sheet open={isFiltersOpen} onOpenChange={setIsFiltersOpen}>
                  <SheetTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex h-10 shrink-0 items-center gap-1 text-[12px] font-light text-foreground/80"
                    >
                      {selectedFilterCount > 0 ? `Фильтры (${selectedFilterCount})` : 'Фильтры'}
                      {selectedFilterCount === 0 && <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    </button>
                  </SheetTrigger>
                  <SheetContent
                    side="bottom"
                    className="flex h-[85dvh] max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border-border bg-background p-0"
                    closeButtonAriaLabel="Закрыть фильтры"
                    closeButtonClassName="right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-none border-0 bg-transparent p-0 text-foreground shadow-none focus:ring-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background hover:bg-transparent data-[state=open]:bg-transparent"
                    closeIconClassName="h-[21px] w-[21px]"
                    closeIconStrokeWidth={1.5}
                  >
                    <div className="flex h-16 shrink-0 items-center px-5 pr-16">
                      <SheetTitle className="font-serif text-2xl font-normal text-foreground">
                        Фильтры
                      </SheetTitle>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
                      {renderFilterControls('mobile')}
                    </div>
                    <div
                      className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-t border-foreground/10 bg-background px-4 pt-3 sm:px-5"
                      style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
                    >
                      <button
                        type="button"
                        data-testid="button-reset-mobile-filters"
                        onClick={resetFilters}
                        disabled={selectedFilterCount === 0}
                        className="inline-flex h-12 min-w-[88px] items-center justify-center px-1 text-xs font-light text-foreground underline decoration-foreground/35 underline-offset-4 transition-opacity disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        Сбросить всё
                      </button>
                      <button
                        type="button"
                        data-testid="button-show-filtered-products"
                        onClick={() => setIsFiltersOpen(false)}
                        className="h-12 w-full min-w-0 bg-primary px-2 text-[13px] font-light text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:px-4 sm:text-sm"
                        aria-label={`Показать товары: ${formatProductCount(filteredProducts.length)}`}
                      >
                        Показать товары · {filteredProducts.length}
                      </button>
                    </div>
                  </SheetContent>
                </Sheet>

                <div className="flex min-w-0 flex-1 justify-center">
                  {renderSortSelect('h-10 w-auto min-w-0 max-w-full border-0 bg-transparent px-1 text-center text-[10px] uppercase tracking-[0.08em] text-foreground/75 focus:outline-none focus:ring-0')}
                </div>

                <button
                  type="button"
                  aria-label={isSearchOpen ? 'Закрыть поиск' : 'Открыть поиск'}
                  aria-expanded={isSearchOpen}
                  onClick={() => {
                    if (isSearchOpen) setSearch('');
                    setIsSearchOpen(open => !open);
                  }}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center text-foreground/65 transition-colors hover:text-foreground/80"
                >
                  {isSearchOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>

              {isSearchOpen && (
                <Input
                  autoFocus
                  placeholder="Поиск…"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Escape') {
                      setSearch('');
                      setIsSearchOpen(false);
                    }
                  }}
                  className="mt-2 h-10 w-full rounded-xl border-border bg-transparent"
                />
              )}

              {hasMobileAppliedFilters && selectedCollections.length !== 1 && (
                <p className="mt-2 text-xs uppercase tracking-widest text-muted-foreground">
                  {formatProductCount(filteredProducts.length)}
                </p>
              )}
            </div>

            <div className="catalog-desktop-toolbar hidden md:flex flex-col sm:flex-row gap-4 w-full md:w-auto items-stretch sm:items-end">
              <div className="flex items-center justify-between sm:justify-start gap-4">
                {hasActiveFilters && (
                  <p className="text-xs uppercase tracking-widest text-muted-foreground md:mr-2">
                    {formatProductCount(filteredProducts.length)}
                  </p>
                )}
                {renderCatalogViewToggle()}
              </div>
              <Sheet open={isTabletFiltersOpen} onOpenChange={setIsTabletFiltersOpen}>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    data-testid="button-open-tablet-filters"
                    className="catalog-tablet-filter hidden h-10 shrink-0 items-center gap-1 text-sm font-light text-foreground/80"
                  >
                    {selectedFilterCount > 0 ? `Фильтры (${selectedFilterCount})` : 'Фильтры'}
                    {selectedFilterCount === 0 && <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  </button>
                </SheetTrigger>
                <SheetContent
                  side="right"
                  className="flex h-[100dvh] max-h-[100dvh] w-[min(88vw,420px)] max-w-[420px] flex-col overflow-hidden rounded-l-2xl border-border bg-background p-0"
                  closeButtonAriaLabel="Закрыть фильтры"
                  closeButtonClassName="right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-none border-0 bg-transparent p-0 text-foreground shadow-none focus:ring-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background hover:bg-transparent data-[state=open]:bg-transparent"
                  closeIconClassName="h-[21px] w-[21px]"
                  closeIconStrokeWidth={1.5}
                >
                  <div className="flex h-16 shrink-0 items-center px-5 pr-16 pt-[env(safe-area-inset-top)]">
                    <SheetTitle className="font-serif text-2xl font-normal text-foreground">
                      Фильтры
                    </SheetTitle>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
                    {renderFilterControls('tablet')}
                  </div>
                  <div
                    className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-t border-foreground/10 bg-background px-4 pt-3 sm:px-5"
                    style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
                  >
                    <button
                      type="button"
                      data-testid="button-reset-tablet-filters"
                      onClick={resetFilters}
                      disabled={selectedFilterCount === 0}
                      className="inline-flex h-12 min-w-[88px] items-center justify-center px-1 text-xs font-light text-foreground underline decoration-foreground/35 underline-offset-4 transition-opacity disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      Сбросить всё
                    </button>
                    <button
                      type="button"
                      data-testid="button-show-tablet-filtered-products"
                      onClick={() => setIsTabletFiltersOpen(false)}
                      className="h-12 w-full min-w-0 bg-primary px-2 text-[13px] font-light text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:px-4 sm:text-sm"
                      aria-label={`Показать товары: ${formatProductCount(filteredProducts.length)}`}
                    >
                      Показать товары · {filteredProducts.length}
                    </button>
                  </div>
                </SheetContent>
              </Sheet>
              <Input
                placeholder="Поиск…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="hidden md:block rounded-xl border-border bg-transparent w-full sm:w-64 h-10"
              />
              {renderSortSelect('h-10 px-4 py-2 border border-border bg-transparent rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-primary uppercase tracking-widest text-xs min-w-[200px]')}
            </div>
          </div>

          {/* Sidebar + grid */}
          <div className="flex flex-col lg:flex-row gap-12">
            <aside className="catalog-desktop-sidebar hidden w-full shrink-0 md:block lg:w-64">
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-border pb-3">
                <h2 className="font-serif text-xl font-normal">
                  {selectedFilterCount > 0 ? `Фильтры (${selectedFilterCount})` : 'Фильтры'}
                </h2>
                {selectedFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="shrink-0 text-sm font-light text-muted-foreground underline-offset-4 hover:underline"
                  >
                    Сбросить
                  </button>
                )}
              </div>
              {renderFilterControls('desktop')}
            </aside>

            <div className="flex-1">
              {selectedCollectionDescription && (
                <section className="mb-7 max-w-3xl" aria-labelledby="collection-description-title">
                  <h2 id="collection-description-title" className="hidden font-serif text-3xl mb-3 md:block">
                    {selectedCollectionName}
                  </h2>
                  <div
                    id="collection-description-copy"
                    className="space-y-2 text-sm font-serif italic font-light leading-[1.55] text-foreground"
                  >
                    {selectedCollectionDescriptionParagraphs.map((paragraph, index) => (
                      <CollectionDescriptionParagraph
                        key={index}
                        text={paragraph}
                        className="whitespace-pre-line"
                      />
                    ))}
                  </div>
                </section>
              )}
              {filteredProducts.length > 0 ? (
                <div className={catalogView === 'large'
                  ? 'grid grid-cols-1 gap-y-14'
                  : 'catalog-results-grid grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-4'}
                >
                  {filteredProducts.map((product, index) => {
                    const highCount = catalogView === 'large' ? 2 : 4;
                    const eagerCount = catalogView === 'large' ? 4 : 12;
                    const imagePriority = index < highCount ? 'high' : index < eagerCount ? 'eager' : 'auto';
                    return (
                      <ProductCard
                        key={product.id}
                        product={product}
                        mobileCatalog
                        showCountryWhenBrandMissing
                        imagePriority={imagePriority}
                        featured={
                          activeQuickCategory === 'rarities'
                          && catalogView === 'compact'
                          && (index + 1) % 5 === 0
                        }
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="py-24 text-center bg-secondary/50 border border-border rounded-2xl">
                  <p className="text-muted-foreground mb-6 font-light">По вашему запросу ничего не найдено.</p>
                  <Button variant="outline" className="rounded-xl uppercase tracking-widest text-xs h-12 px-8 bg-transparent"
                    onClick={() => {
                      setSearch('');
                      resetFilters();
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
