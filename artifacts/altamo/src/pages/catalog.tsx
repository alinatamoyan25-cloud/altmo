import React, { useEffect, useState } from 'react';
import { useLocation, Link } from 'wouter';
import { Layout } from '@/components/layout';
import { ProductCard } from '@/components/product-card';
import products from '@/data/products.json';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Grid2X2, Rows3 } from 'lucide-react';

type CatalogView = 'large' | 'compact';

const catalogViewStorageKey = 'altamo-catalog-view';

function getInitialCatalogView(): CatalogView {
  if (typeof window === 'undefined') return 'large';
  const savedView = window.localStorage.getItem(catalogViewStorageKey);
  if (savedView === 'large' || savedView === 'compact') return savedView;
  return window.matchMedia('(min-width: 768px)').matches ? 'compact' : 'large';
}

/* ─── Ornamental SVG divider ──────────────────────────────── */
function OrnamentRule({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div className="h-px bg-[#504532]/25 flex-1 max-w-24" />
      <svg width="28" height="10" viewBox="0 0 28 10" fill="none" aria-hidden="true">
        <circle cx="14" cy="5" r="2" fill="#6B1C39" fillOpacity="0.5" />
        <circle cx="3"  cy="5" r="1" fill="#6B1C39" fillOpacity="0.35" />
        <circle cx="25" cy="5" r="1" fill="#6B1C39" fillOpacity="0.35" />
        <line x1="5"  y1="5" x2="11" y2="5" stroke="#504532" strokeWidth="0.6" strokeOpacity="0.35" />
        <line x1="17" y1="5" x2="23" y2="5" stroke="#504532" strokeWidth="0.6" strokeOpacity="0.35" />
      </svg>
      <div className="h-px bg-[#504532]/25 flex-1 max-w-24" />
    </div>
  );
}

export default function Catalog({ params }: { params?: { category?: string } }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [catalogView, setCatalogView] = useState<CatalogView>(getInitialCatalogView);

  const categoryFilter = params?.category ? decodeURIComponent(params.category) : null;

  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>([]);

  useEffect(() => {
    const queryParams = new URLSearchParams(window.location.search);
    const brandParam = queryParams.get('brand');
    if (brandParam) {
      setSelectedBrands([decodeURIComponent(brandParam)]);
    }
  }, []);

  const allBrands = [...new Set(products.map(p => p.brand))];
  const allMaterials = [...new Set(products.flatMap(p => p.material))];

  function toggleFilter(val: string, state: string[], setState: (v: string[]) => void) {
    setState(state.includes(val) ? state.filter(v => v !== val) : [...state, val]);
  }

  const filteredProducts = products.filter(p => {
    if (categoryFilter && p.category.toLowerCase() !== categoryFilter.toLowerCase() && p.subcategory.toLowerCase() !== categoryFilter.toLowerCase()) return false;
    if (search && !p.name.toLowerCase().includes(search.toLowerCase()) && !p.brand.toLowerCase().includes(search.toLowerCase())) return false;
    if (selectedBrands.length > 0 && !selectedBrands.includes(p.brand)) return false;
    if (selectedMaterials.length > 0 && !selectedMaterials.some(m => p.material.includes(m))) return false;
    return true;
  }).sort((a, b) => {
    if (sort === 'price-asc') return a.price - b.price;
    if (sort === 'price-desc') return b.price - a.price;
    return 0;
  });

  const setView = (view: CatalogView) => setCatalogView(view);

  return (
    <Layout>
      {/* ── Background: fixed vintage photo + atmospheric layers ── */}
      <div
        className="catalog-surface flex-1 text-foreground relative"
        style={{
          backgroundColor: '#F3EEE5',
          // Subtle paper grain via SVG fractalNoise — monochrome, 3% opacity
          backgroundImage: [
            `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='320'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.78' numOctaves='4' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='320' height='320' filter='url(%23n)' opacity='0.032'/%3E%3C/svg%3E")`,
            // Very faint warm crosshatch for linen weave depth
            `repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(160,140,110,0.022) 3px, rgba(160,140,110,0.022) 4px)`,
            `repeating-linear-gradient(90deg, transparent, transparent 3px, rgba(160,140,110,0.015) 3px, rgba(160,140,110,0.015) 4px)`,
          ].join(', '),
          backgroundSize: '320px 320px, 4px 4px, 4px 4px',
        }}
      >

        {/* ── Content ─────────────────────────────────────────────── */}
        <div className="relative z-10 container mx-auto px-4 py-14">

          {/* Header row */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-14 gap-8 pb-8 border-b border-[#504532]/15">

            {/* Title block */}
            <div>
              <span className="uppercase tracking-[0.35em] text-[9px] text-[#6B1C39]/65 mb-3 block font-medium">
                Коллекция
              </span>
              <h1 className="font-serif text-6xl font-light leading-none tracking-wide">
                {categoryFilter
                  ? categoryFilter.charAt(0).toUpperCase() + categoryFilter.slice(1)
                  : 'Все предметы'}
              </h1>
              <OrnamentRule className="mt-5" />
            </div>

            {/* Controls */}
            <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto items-stretch sm:items-end">
              {/* Count + view toggles */}
              <div className="flex items-center justify-between sm:justify-start gap-4">
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#504532]/60">
                  {filteredProducts.length} предметов
                </p>
                <div className="flex items-center gap-1.5" role="group" aria-label="Вид каталога">
                  <button
                    type="button"
                    aria-label="Крупные карточки"
                    aria-pressed={catalogView === 'large'}
                    onClick={() => setView('large')}
                    className={`inline-flex h-9 w-9 items-center justify-center border transition-all duration-200 ${
                      catalogView === 'large'
                        ? 'border-[#6B1C39] bg-[#6B1C39] text-[#F3EEE5]'
                        : 'border-[#504532]/30 text-[#504532]/50 hover:border-[#504532]/60 hover:text-[#504532]'
                    }`}
                  >
                    <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Компактная сетка"
                    aria-pressed={catalogView === 'compact'}
                    onClick={() => setView('compact')}
                    className={`inline-flex h-9 w-9 items-center justify-center border transition-all duration-200 ${
                      catalogView === 'compact'
                        ? 'border-[#6B1C39] bg-[#6B1C39] text-[#F3EEE5]'
                        : 'border-[#504532]/30 text-[#504532]/50 hover:border-[#504532]/60 hover:text-[#504532]'
                    }`}
                  >
                    <Grid2X2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <Input
                placeholder="Поиск..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="border-[#504532]/25 bg-[#F3EEE5]/50 backdrop-blur-sm w-full sm:w-60 h-9 text-sm tracking-wide placeholder:text-[#504532]/40 rounded-none focus-visible:ring-[#6B1C39]/30"
              />

              <select
                value={sort}
                onChange={e => setSort(e.target.value)}
                className="h-9 px-4 border border-[#504532]/25 bg-[#F3EEE5]/50 backdrop-blur-sm text-[10px] uppercase tracking-[0.18em] focus:outline-none focus:border-[#6B1C39]/40 text-[#504532]/70 min-w-[200px] cursor-pointer"
              >
                <option value="newest">Новые поступления</option>
                <option value="price-asc">Сначала дешевле</option>
                <option value="price-desc">Сначала дороже</option>
              </select>
            </div>
          </div>

          {/* Main layout: sidebar + grid */}
          <div className="flex flex-col lg:flex-row gap-14">

            {/* ── Sidebar ─────────────────────────────────────────── */}
            <aside className="w-full lg:w-56 shrink-0">
              <Accordion type="multiple" defaultValue={['category', 'brand', 'material']} className="w-full">

                <AccordionItem value="category" className="border-[#504532]/15">
                  <AccordionTrigger className="font-serif text-xl font-light hover:no-underline tracking-wide text-[#0F0C0A] py-4">
                    Категории
                  </AccordionTrigger>
                  <AccordionContent>
                    <ul className="space-y-3.5 mt-1 pb-2">
                      {[
                        { href: '/catalog', label: 'Все предметы', active: !categoryFilter },
                        { href: '/catalog/посуда', label: 'Посуда', active: categoryFilter === 'посуда' },
                        { href: '/catalog/декор', label: 'Декор', active: categoryFilter === 'декор' },
                      ].map(({ href, label, active }) => (
                        <li key={href}>
                          <Link href={href}>
                            <span className={`text-xs uppercase tracking-[0.18em] transition-colors cursor-pointer flex items-center gap-2 ${
                              active
                                ? 'text-[#6B1C39] font-medium'
                                : 'text-[#504532]/60 hover:text-[#504532]'
                            }`}>
                              {active && <span className="inline-block w-1 h-1 bg-[#6B1C39] rounded-full" />}
                              {label}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="brand" className="border-[#504532]/15">
                  <AccordionTrigger className="font-serif text-xl font-light hover:no-underline tracking-wide text-[#0F0C0A] py-4">
                    Мануфактуры
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3.5 mt-1 pb-2">
                      {allBrands.map(brand => (
                        <div key={brand} className="flex items-center gap-3">
                          <Checkbox
                            id={`brand-${brand}`}
                            checked={selectedBrands.includes(brand)}
                            onCheckedChange={() => toggleFilter(brand, selectedBrands, setSelectedBrands)}
                            className="rounded-none border-[#504532]/35 data-[state=checked]:bg-[#6B1C39] data-[state=checked]:border-[#6B1C39]"
                          />
                          <Label htmlFor={`brand-${brand}`} className="text-xs uppercase tracking-[0.15em] text-[#504532]/65 cursor-pointer font-normal">
                            {brand}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="material" className="border-[#504532]/15">
                  <AccordionTrigger className="font-serif text-xl font-light hover:no-underline tracking-wide text-[#0F0C0A] py-4">
                    Материал
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-3.5 mt-1 pb-2">
                      {allMaterials.map(mat => (
                        <div key={mat} className="flex items-center gap-3">
                          <Checkbox
                            id={`mat-${mat}`}
                            checked={selectedMaterials.includes(mat)}
                            onCheckedChange={() => toggleFilter(mat, selectedMaterials, setSelectedMaterials)}
                            className="rounded-none border-[#504532]/35 data-[state=checked]:bg-[#6B1C39] data-[state=checked]:border-[#6B1C39]"
                          />
                          <Label htmlFor={`mat-${mat}`} className="text-xs uppercase tracking-[0.15em] text-[#504532]/65 cursor-pointer font-normal">
                            {mat}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>

              </Accordion>
            </aside>

            {/* ── Product grid ────────────────────────────────────── */}
            <div className="flex-1">
              {filteredProducts.length > 0 ? (
                <div
                  className={
                    catalogView === 'large'
                      ? 'grid grid-cols-1 gap-y-16'
                      : 'grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 sm:gap-y-12 lg:grid-cols-3'
                  }
                >
                  {filteredProducts.map(product => (
                    <ProductCard key={product.id} product={product} view={catalogView} />
                  ))}
                </div>
              ) : (
                <div className="py-24 text-center border border-[#504532]/15 bg-[#F3EEE5]/40 backdrop-blur-sm">
                  <OrnamentRule className="mb-8 justify-center" />
                  <p className="text-[#504532]/60 mb-8 font-light tracking-wide text-sm">
                    По вашему запросу ничего не найдено.
                  </p>
                  <Button
                    variant="outline"
                    className="rounded-none border-[#504532]/30 uppercase tracking-[0.18em] text-[10px] h-11 px-8 bg-transparent text-[#504532] hover:bg-[#6B1C39] hover:text-[#F3EEE5] hover:border-[#6B1C39] transition-all duration-300"
                    onClick={() => { setSearch(''); setSelectedBrands([]); setSelectedMaterials([]); }}
                  >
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
