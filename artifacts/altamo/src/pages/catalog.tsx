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

export default function Catalog({ params }: { params?: { category?: string } }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [catalogView, setCatalogView] = useState<CatalogView>(getInitialCatalogView);
  
  const categoryFilter = params?.category ? decodeURIComponent(params.category) : null;
  
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>([]);

  // Get URL search params for brand (from brands page)
  useEffect(() => {
    const queryParams = new URLSearchParams(window.location.search);
    const brandParam = queryParams.get('brand');
    if (brandParam) {
      setSelectedBrands([brandParam]);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(catalogViewStorageKey, catalogView);
  }, [catalogView]);

  const allBrands = Array.from(new Set(products.map(p => p.brand))).sort();
  const allMaterials = Array.from(new Set(products.map(p => p.material.split(',')[0].trim()))).sort();

  const toggleFilter = (item: string, list: string[], setList: (l: string[]) => void) => {
    if (list.includes(item)) {
      setList(list.filter(i => i !== item));
    } else {
      setList([...list, item]);
    }
  };

  const filteredProducts = products.filter(p => {
    if (categoryFilter && p.category.toLowerCase() !== categoryFilter.toLowerCase() && p.subcategory.toLowerCase() !== categoryFilter.toLowerCase()) return false;
    if (search && !p.name.toLowerCase().includes(search.toLowerCase()) && !p.brand.toLowerCase().includes(search.toLowerCase())) return false;
    if (selectedBrands.length > 0 && !selectedBrands.includes(p.brand)) return false;
    if (selectedMaterials.length > 0 && !selectedMaterials.some(m => p.material.includes(m))) return false;
    return true;
  }).sort((a, b) => {
    if (sort === 'price-asc') return a.price - b.price;
    if (sort === 'price-desc') return b.price - a.price;
    return 0; // default newest (mocked)
  });

  const setView = (view: CatalogView) => {
    setCatalogView(view);
  };

  return (
    <Layout>
      <div
        className="catalog-surface flex-1 bg-background text-foreground"
        style={{
          '--background': '338 58% 26%',
          '--foreground': '38 37% 93%',
          '--border': '38 25% 68%',
          '--input': '38 25% 68%',
          '--ring': '38 37% 93%',
          '--card': '338 48% 23%',
          '--card-foreground': '38 37% 93%',
          '--card-border': '38 25% 68%',
          '--popover': '338 48% 23%',
          '--popover-foreground': '38 37% 93%',
          '--popover-border': '38 25% 68%',
          '--primary': '38 37% 93%',
          '--primary-foreground': '338 58% 26%',
          '--secondary': '338 48% 21%',
          '--secondary-foreground': '38 37% 93%',
          '--muted': '338 42% 30%',
          '--muted-foreground': '38 25% 78%',
          '--accent': '38 37% 93%',
          '--accent-foreground': '338 58% 26%',
        } as React.CSSProperties}
      >
        <div className="container mx-auto px-4 py-12">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-12 gap-6 pb-6 border-b border-border">
          <div>
            <span className="uppercase tracking-[0.2em] text-xs text-muted-foreground mb-2 block">Коллекция</span>
            <h1 className="font-serif text-5xl">{categoryFilter ? categoryFilter.charAt(0).toUpperCase() + categoryFilter.slice(1) : 'Все предметы'}</h1>
          </div>
          
          <div className="flex flex-col sm:flex-row gap-4 w-full md:w-auto items-stretch sm:items-end">
            <div className="flex items-center justify-between sm:justify-start gap-4">
              <p className="text-xs uppercase tracking-widest text-muted-foreground md:mr-2">{filteredProducts.length} предметов</p>
              <div className="flex items-center gap-2" role="group" aria-label="Вид каталога">
                <span className="text-[10px] uppercase tracking-widest text-muted-foreground hidden xl:inline">Вид</span>
                <button
                  type="button"
                  aria-label="Показывать крупные карточки"
                  aria-pressed={catalogView === 'large'}
                  title="Крупные карточки"
                  onClick={() => setView('large')}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                    catalogView === 'large'
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Rows3 className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Показывать компактную сетку"
                  aria-pressed={catalogView === 'compact'}
                  title="Компактная сетка"
                  onClick={() => setView('compact')}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                    catalogView === 'compact'
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Grid2X2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <Input 
              placeholder="Поиск..." 
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="rounded-xl border-border bg-transparent w-full sm:w-64 h-10"
            />
            <select 
              value={sort} 
              onChange={e => setSort(e.target.value)}
              className="h-10 px-4 py-2 border border-border bg-transparent rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-primary uppercase tracking-widest text-xs min-w-[200px]"
            >
              <option value="newest">Новые поступления</option>
              <option value="price-asc">Сначала дешевле</option>
              <option value="price-desc">Сначала дороже</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-12">
          {/* Sidebar Filters */}
          <aside className="w-full lg:w-64 shrink-0">
            <Accordion type="multiple" defaultValue={['category', 'brand', 'material']} className="w-full">
              <AccordionItem value="category" className="border-border">
                <AccordionTrigger className="font-serif text-lg hover:no-underline">Категории</AccordionTrigger>
                <AccordionContent>
                  <ul className="space-y-3 text-sm font-light mt-2">
                    <li><Link href="/catalog" className={`hover:text-muted-foreground transition-colors ${!categoryFilter ? 'font-medium' : 'text-muted-foreground'}`}>Все предметы</Link></li>
                    <li><Link href="/catalog/посуда" className={`hover:text-muted-foreground transition-colors ${categoryFilter === 'посуда' ? 'font-medium' : 'text-muted-foreground'}`}>Посуда</Link></li>
                    <li><Link href="/catalog/декор" className={`hover:text-muted-foreground transition-colors ${categoryFilter === 'декор' ? 'font-medium' : 'text-muted-foreground'}`}>Декор</Link></li>
                  </ul>
                </AccordionContent>
              </AccordionItem>
              
              <AccordionItem value="brand" className="border-border">
                <AccordionTrigger className="font-serif text-lg hover:no-underline">Мануфактуры</AccordionTrigger>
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
                        <Label htmlFor={`brand-${brand}`} className="text-sm font-light cursor-pointer leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                          {brand}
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
                    {allMaterials.map(mat => (
                      <div key={mat} className="flex items-center space-x-3">
                        <Checkbox 
                          id={`mat-${mat}`} 
                          checked={selectedMaterials.includes(mat)}
                          onCheckedChange={() => toggleFilter(mat, selectedMaterials, setSelectedMaterials)}
                          className="rounded-md border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                        />
                        <Label htmlFor={`mat-${mat}`} className="text-sm font-light cursor-pointer leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                          {mat}
                        </Label>
                      </div>
                    ))}
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </aside>

          {/* Grid */}
          <div className="flex-1">
            {filteredProducts.length > 0 ? (
              <div className={catalogView === 'large'
                ? 'grid grid-cols-1 gap-y-14'
                : 'grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-3'}
              >
                {filteredProducts.map(product => (
                  <ProductCard key={product.id} product={product} view={catalogView} />
                ))}
              </div>
            ) : (
              <div className="py-24 text-center bg-secondary/50 border border-border rounded-2xl">
                <p className="text-muted-foreground mb-6 font-light">По вашему запросу ничего не найдено.</p>
                <Button variant="outline" className="rounded-xl uppercase tracking-widest text-xs h-12 px-8 bg-transparent" onClick={() => {
                  setSearch(''); 
                  setSelectedBrands([]);
                  setSelectedMaterials([]);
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
