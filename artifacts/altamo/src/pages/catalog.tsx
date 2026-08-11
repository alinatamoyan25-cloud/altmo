import React, { useEffect, useState } from 'react';
import { Link } from 'wouter';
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
  const saved = window.localStorage.getItem(catalogViewStorageKey);
  if (saved === 'large' || saved === 'compact') return saved;
  return window.matchMedia('(min-width: 768px)').matches ? 'compact' : 'large';
}

/* ─── Ornamental rule ─────────────────────────────────────── */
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

/* ─── SVG Lace overlay ────────────────────────────────────── */
function LaceOverlay() {
  // diagonal mesh path (two families of 45° lines, 25 px spacing)
  const d1 = [
    'M0,175 L25,200','M0,150 L50,200','M0,125 L75,200','M0,100 L100,200',
    'M0,75 L125,200','M0,50 L150,200','M0,25 L175,200','M0,0 L200,200',
    'M25,0 L200,175','M50,0 L200,150','M75,0 L200,125','M100,0 L200,100',
    'M125,0 L200,75','M150,0 L200,50','M175,0 L200,25',
  ].join(' ');
  const d2 = [
    'M0,25 L25,0','M0,50 L50,0','M0,75 L75,0','M0,100 L100,0',
    'M0,125 L125,0','M0,150 L150,0','M0,175 L175,0','M0,200 L200,0',
    'M25,200 L200,25','M50,200 L200,50','M75,200 L200,75','M100,200 L200,100',
    'M125,200 L200,125','M150,200 L200,150','M175,200 L200,175',
  ].join(' ');

  // flower helper (8-petal)
  const Flower = ({
    x, y, scale = 1, petR = 13, petW = 5.5, centR = 6.5, op = 0.82,
  }: { x:number; y:number; scale?:number; petR?:number; petW?:number; centR?:number; op?:number }) => (
    <g transform={`translate(${x},${y}) scale(${scale})`} fill="white" opacity={op}>
      {/* cardinal petals */}
      <ellipse cx="0" cy={-(petR+6)} rx={petW} ry={petR} />
      <ellipse cx="0" cy={ petR+6 } rx={petW} ry={petR} />
      <ellipse cx={-(petR+6)} cy="0" rx={petR} ry={petW} />
      <ellipse cx={ petR+6 } cy="0" rx={petR} ry={petW} />
      {/* diagonal petals */}
      <ellipse cx="-15" cy="-15" rx={petW-1} ry={petR-3} transform="rotate(-45,-15,-15)" />
      <ellipse cx=" 15" cy="-15" rx={petW-1} ry={petR-3} transform="rotate( 45, 15,-15)" />
      <ellipse cx="-15" cy=" 15" rx={petW-1} ry={petR-3} transform="rotate( 45,-15, 15)" />
      <ellipse cx=" 15" cy=" 15" rx={petW-1} ry={petR-3} transform="rotate(-45, 15, 15)" />
      {/* center */}
      <circle r={centR} />
      <circle r={centR-2} fill="none" stroke="white" strokeWidth="1.2" />
    </g>
  );

  // half-flower (half visible, half past tile edge — connects with neighbour)
  const HalfFlower = ({
    x, y, dir, op = 0.65,
  }: { x:number; y:number; dir:'top'|'bottom'|'left'|'right'; op?:number }) => {
    const petals: React.ReactElement[] = [];
    if (dir === 'top' || dir === 'bottom') {
      const sign = dir === 'top' ? 1 : -1;
      petals.push(
        <ellipse key="c" cx="0" cy={sign*19} rx="5.5" ry="13" />,
        <ellipse key="l" cx="-19" cy="0" rx="13" ry="5.5" />,
        <ellipse key="r" cx=" 19" cy="0" rx="13" ry="5.5" />,
        <ellipse key="dl" cx={-14} cy={sign*14} rx="4" ry="10" transform={`rotate(${sign*45},${-14},${sign*14})`} />,
        <ellipse key="dr" cx={ 14} cy={sign*14} rx="4" ry="10" transform={`rotate(${-sign*45},${14},${sign*14})`} />,
      );
    } else {
      const sign = dir === 'left' ? 1 : -1;
      petals.push(
        <ellipse key="c" cx={sign*19} cy="0" rx="13" ry="5.5" />,
        <ellipse key="t" cx="0" cy="-19" rx="5.5" ry="13" />,
        <ellipse key="b" cx="0" cy=" 19" rx="5.5" ry="13" />,
        <ellipse key="dt" cx={sign*14} cy={-14} rx="4" ry="10" transform={`rotate(${sign*45},${sign*14},${-14})`} />,
        <ellipse key="db" cx={sign*14} cy={ 14} rx="4" ry="10" transform={`rotate(${-sign*45},${sign*14},${14})`} />,
      );
    }
    return (
      <g transform={`translate(${x},${y})`} fill="white" opacity={op}>
        {petals}
        <circle r="5.5" />
      </g>
    );
  };

  // diamond medallion
  const Diamond = ({ x, y }: { x:number; y:number }) => (
    <g transform={`translate(${x},${y})`} fill="white" opacity="0.52">
      <path d="M0,-18 L18,0 L0,18 L-18,0 Z" fill="none" stroke="white" strokeWidth="0.9" />
      <path d="M0,-12 L12,0 L0,12 L-12,0 Z" fill="none" stroke="white" strokeWidth="0.5" strokeOpacity="0.6" />
      <circle r="3.5" />
      <ellipse cx="0" cy="-8" rx="2.5" ry="5" />
      <ellipse cx="0" cy=" 8" rx="2.5" ry="5" />
      <ellipse cx="-8" cy="0" rx="5" ry="2.5" />
      <ellipse cx=" 8" cy="0" rx="5" ry="2.5" />
    </g>
  );

  // corner quarter-flower
  const Corner = ({ x, y, dx, dy, op = 0.72 }: { x:number; y:number; dx:number; dy:number; op?:number }) => (
    <g transform={`translate(${x},${y})`} fill="white" opacity={op}>
      <ellipse cx="0" cy={dy*19} rx="5.5" ry="13" />
      <ellipse cx={dx*19} cy="0" rx="13" ry="5.5" />
      <ellipse cx={dx*14} cy={dy*14} rx="4" ry="10" transform={`rotate(${-dx*dy*45},${dx*14},${dy*14})`} />
      <circle r="6.5" />
    </g>
  );

  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <pattern id="lace-p" x="0" y="0" width="200" height="200" patternUnits="userSpaceOnUse">
          {/* Diagonal mesh */}
          <path d={d1} stroke="white" strokeWidth="0.45" fill="none" opacity="0.3" />
          <path d={d2} stroke="white" strokeWidth="0.45" fill="none" opacity="0.3" />

          {/* Centre flower */}
          <Flower x={100} y={100} />

          {/* Corner flowers (quarter) */}
          <Corner x={0}   y={0}   dx={1}  dy={1}  />
          <Corner x={200} y={0}   dx={-1} dy={1}  />
          <Corner x={0}   y={200} dx={1}  dy={-1} />
          <Corner x={200} y={200} dx={-1} dy={-1} />

          {/* Edge half-flowers */}
          <HalfFlower x={100} y={0}   dir="top"    />
          <HalfFlower x={100} y={200} dir="bottom" />
          <HalfFlower x={0}   y={100} dir="left"   />
          <HalfFlower x={200} y={100} dir="right"  />

          {/* Diamond medallions at quarter-points */}
          <Diamond x={50}  y={50}  />
          <Diamond x={150} y={50}  />
          <Diamond x={50}  y={150} />
          <Diamond x={150} y={150} />

          {/* Soft halo rings around centre */}
          <circle cx="100" cy="100" r="30" fill="none" stroke="white" strokeWidth="0.6" opacity="0.18" />
          <circle cx="100" cy="100" r="38" fill="none" stroke="white" strokeWidth="0.4" strokeDasharray="4 6" opacity="0.14" />

          {/* Pin dots at secondary intersections */}
          {([25,75,125,175] as const).map(cx =>
            ([25,75,125,175] as const).map(cy => (
              <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.4" fill="white" opacity="0.22" />
            ))
          )}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#lace-p)" />
    </svg>
  );
}

/* ─── Main component ──────────────────────────────────────── */
export default function Catalog({ params }: { params?: { category?: string } }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [catalogView, setCatalogView] = useState<CatalogView>(getInitialCatalogView);

  const categoryFilter = params?.category ? decodeURIComponent(params.category) : null;
  const [selectedBrands, setSelectedBrands]       = useState<string[]>([]);
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>([]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const b = q.get('brand');
    if (b) setSelectedBrands([decodeURIComponent(b)]);
  }, []);

  const allBrands    = [...new Set(products.map(p => p.brand))];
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

  return (
    <Layout>
      {/* ── Background stack ────────────────────────────────── */}
      <div
        className="catalog-surface flex-1 text-foreground relative overflow-hidden"
        style={{
          backgroundImage: "url('/images/catalog-bg.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center top',
          backgroundAttachment: 'fixed',
        }}
      >
        {/* Warm cream glaze — makes photo subtle, text readable */}
        <div className="absolute inset-0 bg-[#F3EEE5]/72 pointer-events-none" />

        {/* Lace SVG overlay at ~20 % opacity */}
        <div className="absolute inset-0 pointer-events-none" style={{ opacity: 0.32 }}>
          <LaceOverlay />
        </div>

        {/* ── Page content ──────────────────────────────────── */}
        <div className="relative z-10 container mx-auto px-4 py-14">

          {/* Header row */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-14 gap-8 pb-8 border-b border-[#504532]/15">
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
              <div className="flex items-center justify-between sm:justify-start gap-4">
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#504532]/60">
                  {filteredProducts.length} предметов
                </p>
                <div className="flex items-center gap-1.5" role="group" aria-label="Вид каталога">
                  {(['large','compact'] as const).map(v => (
                    <button
                      key={v}
                      type="button"
                      aria-label={v === 'large' ? 'Крупные карточки' : 'Компактная сетка'}
                      aria-pressed={catalogView === v}
                      onClick={() => setCatalogView(v)}
                      className={`inline-flex h-9 w-9 items-center justify-center border transition-all duration-200 ${
                        catalogView === v
                          ? 'border-[#6B1C39] bg-[#6B1C39] text-[#F3EEE5]'
                          : 'border-[#504532]/30 text-[#504532]/50 hover:border-[#504532]/60 hover:text-[#504532]'
                      }`}
                    >
                      {v === 'large' ? <Rows3 className="h-3.5 w-3.5" /> : <Grid2X2 className="h-3.5 w-3.5" />}
                    </button>
                  ))}
                </div>
              </div>

              <Input
                placeholder="Поиск..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="border-[#504532]/25 bg-[#F3EEE5]/55 backdrop-blur-sm w-full sm:w-60 h-9 rounded-none text-sm tracking-wide placeholder:text-[#504532]/40 focus-visible:ring-[#6B1C39]/30"
              />
              <select
                value={sort}
                onChange={e => setSort(e.target.value)}
                className="h-9 px-4 border border-[#504532]/25 bg-[#F3EEE5]/55 backdrop-blur-sm text-[10px] uppercase tracking-[0.18em] focus:outline-none focus:border-[#6B1C39]/40 text-[#504532]/70 min-w-[200px] cursor-pointer"
              >
                <option value="newest">Новые поступления</option>
                <option value="price-asc">Сначала дешевле</option>
                <option value="price-desc">Сначала дороже</option>
              </select>
            </div>
          </div>

          {/* Sidebar + grid */}
          <div className="flex flex-col lg:flex-row gap-14">
            <aside className="w-full lg:w-56 shrink-0">
              <Accordion type="multiple" defaultValue={['category','brand','material']} className="w-full">

                <AccordionItem value="category" className="border-[#504532]/15">
                  <AccordionTrigger className="font-serif text-xl font-light hover:no-underline tracking-wide text-[#0F0C0A] py-4">
                    Категории
                  </AccordionTrigger>
                  <AccordionContent>
                    <ul className="space-y-3.5 mt-1 pb-2">
                      {[
                        { href:'/catalog',        label:'Все предметы', active:!categoryFilter },
                        { href:'/catalog/посуда',  label:'Посуда',      active:categoryFilter==='посуда' },
                        { href:'/catalog/декор',   label:'Декор',       active:categoryFilter==='декор'  },
                      ].map(({ href, label, active }) => (
                        <li key={href}>
                          <Link href={href}>
                            <span className={`text-xs uppercase tracking-[0.18em] transition-colors cursor-pointer flex items-center gap-2 ${
                              active ? 'text-[#6B1C39] font-medium' : 'text-[#504532]/60 hover:text-[#504532]'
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
                      {allBrands.map(b => (
                        <div key={b} className="flex items-center gap-3">
                          <Checkbox id={`brand-${b}`} checked={selectedBrands.includes(b)}
                            onCheckedChange={() => toggleFilter(b, selectedBrands, setSelectedBrands)}
                            className="rounded-none border-[#504532]/35 data-[state=checked]:bg-[#6B1C39] data-[state=checked]:border-[#6B1C39]" />
                          <Label htmlFor={`brand-${b}`} className="text-xs uppercase tracking-[0.15em] text-[#504532]/65 cursor-pointer font-normal">{b}</Label>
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
                      {allMaterials.map(m => (
                        <div key={m} className="flex items-center gap-3">
                          <Checkbox id={`mat-${m}`} checked={selectedMaterials.includes(m)}
                            onCheckedChange={() => toggleFilter(m, selectedMaterials, setSelectedMaterials)}
                            className="rounded-none border-[#504532]/35 data-[state=checked]:bg-[#6B1C39] data-[state=checked]:border-[#6B1C39]" />
                          <Label htmlFor={`mat-${m}`} className="text-xs uppercase tracking-[0.15em] text-[#504532]/65 cursor-pointer font-normal">{m}</Label>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>

              </Accordion>
            </aside>

            <div className="flex-1">
              {filteredProducts.length > 0 ? (
                <div className={
                  catalogView === 'large'
                    ? 'grid grid-cols-1 gap-y-16'
                    : 'grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 sm:gap-y-12 lg:grid-cols-3'
                }>
                  {filteredProducts.map(p => <ProductCard key={p.id} product={p} view={catalogView} />)}
                </div>
              ) : (
                <div className="py-24 text-center border border-[#504532]/15 bg-[#F3EEE5]/50 backdrop-blur-sm">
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
