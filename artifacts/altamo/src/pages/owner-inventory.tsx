import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import products from "@/data/products";
import { getCatalogImageSources } from "@/lib/catalog-image";
import { useInventory } from "@/hooks/use-inventory";
import { apiCredentials, apiUrl } from "@/lib/api-url";
import { LogOut, Save } from "lucide-react";
import { InventoryBundleManager, type BundleConfig } from "./inventory-bundle-manager";
import { InventoryOrdersManager } from "./inventory-orders-manager";
import { OrderEmailPreview } from "@/components/order-email-preview";
import { OwnerProductCopyManager } from "./owner-product-copy-manager";
import { OwnerProductFilterColorsManager } from "./owner-product-filter-colors-manager";

type InventoryRow = {
  productId: string;
  quantity: number;
};

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Не удалось выполнить запрос");
  return data as T;
}

export default function OwnerInventory() {
  const { refresh: refreshPublicStatus } = useInventory();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [bundles, setBundles] = useState<BundleConfig[]>([]);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const loadInventory = useCallback(async () => {
    const response = await fetch(apiUrl("/api/inventory/owner"), {
      credentials: apiCredentials(),
      cache: "no-store",
    });
    if (response.status === 401) {
      setAuthenticated(false);
      return;
    }
    const data = await readResponse<{ items: InventoryRow[]; bundles: BundleConfig[] }>(response);
    setQuantities(Object.fromEntries(data.items.map(item => [item.productId, String(item.quantity)])));
    setBundles(data.bundles ?? []);
    setAuthenticated(true);
  }, []);

  useEffect(() => {
    void loadInventory().catch(() => {
      setMessage("Не удалось подключиться к учёту остатков. Попробуйте обновить страницу.");
      setAuthenticated(false);
    });
  }, [loadInventory]);

  const visibleProducts = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("ru");
    return products.filter(product =>
      !term
      || product.name.toLocaleLowerCase("ru").includes(term)
      || product.brand.toLocaleLowerCase("ru").includes(term)
      || (product.article ?? "").toLocaleLowerCase("ru").includes(term),
    );
  }, [search]);

  const unlistedComponentIds = useMemo(
    () => [...new Set(bundles.flatMap(bundle => bundle.components.map(component => component.componentProductId)))]
      .filter(productId => !products.some(product => product.id === productId)),
    [bundles],
  );

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoggingIn(true);
    setMessage("");
    try {
      const response = await fetch(apiUrl("/api/inventory/owner/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: apiCredentials(),
        body: JSON.stringify({ password }),
      });
      await readResponse<{ authenticated: boolean }>(response);
      setPassword("");
      await loadInventory();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось войти");
    } finally {
      setLoggingIn(false);
    }
  };

  const saveQuantity = async (productId: string) => {
    if (bundles.some(bundle => bundle.bundleProductId === productId)) {
      setMessage("Остаток комплекта рассчитывается по составу.");
      return;
    }
    const raw = quantities[productId] ?? "";
    const quantity = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(quantity) || quantity > 10000) {
      setMessage("Введите целое количество от 0 до 10000.");
      return;
    }

    setBusyId(productId);
    setMessage("");
    try {
      const response = await fetch(apiUrl(`/api/inventory/owner/${encodeURIComponent(productId)}`), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: apiCredentials(),
        body: JSON.stringify({ quantity }),
      });
      const data = await readResponse<{ item: InventoryRow }>(response);
      setQuantities(prev => ({ ...prev, [productId]: String(data.item.quantity) }));
      await refreshPublicStatus();
      setMessage("Остаток сохранён.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось сохранить остаток");
    } finally {
      setBusyId(null);
    }
  };

  const handleLogout = async () => {
    await fetch(apiUrl("/api/inventory/owner/logout"), {
      method: "POST",
      credentials: apiCredentials(),
    }).catch(() => undefined);
    setAuthenticated(false);
    setQuantities({});
    setBundles([]);
    setMessage("");
  };

  const refreshInventoryData = useCallback(async () => {
    await loadInventory();
    await refreshPublicStatus();
  }, [loadInventory, refreshPublicStatus]);

  return (
    <Layout>
      <main className="container mx-auto max-w-5xl px-4 py-12">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-10">
          <div>
            <p className="text-xs uppercase tracking-widest text-muted-foreground mb-2">Закрытый раздел</p>
            <h1 className="font-serif text-4xl">Остатки товаров</h1>
          </div>
          {authenticated && (
            <Button variant="outline" className="rounded-none" onClick={() => void handleLogout()}>
              <LogOut className="mr-2 h-4 w-4" />
              Выйти
            </Button>
          )}
        </div>

        {authenticated !== true ? (
          <form onSubmit={handleLogin} className="max-w-md space-y-5 border-t border-border pt-8">
            <p className="text-sm text-muted-foreground">Введите пароль владельца, чтобы увидеть и менять точное количество товаров.</p>
            <Input
              autoComplete="current-password"
              type="password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              placeholder="Пароль владельца"
              required
              className="rounded-none h-12"
            />
            <Button disabled={loggingIn} type="submit" className="rounded-none">
              {loggingIn ? "Входим…" : "Войти"}
            </Button>
          </form>
        ) : (
          <Tabs defaultValue="stock" className="space-y-8">
            <TabsList className="h-auto flex-wrap justify-start rounded-none bg-transparent p-0 gap-2">
              <TabsTrigger data-testid="tab-inventory-stock" value="stock" className="rounded-none border border-border data-[state=active]:bg-secondary">
                Остатки
              </TabsTrigger>
              <TabsTrigger data-testid="tab-inventory-bundles" value="bundles" className="rounded-none border border-border data-[state=active]:bg-secondary">
                Состав комплектов
              </TabsTrigger>
              <TabsTrigger data-testid="tab-inventory-orders" value="orders" className="rounded-none border border-border data-[state=active]:bg-secondary">
                Заказы
              </TabsTrigger>
              <TabsTrigger data-testid="tab-inventory-email-templates" value="email-templates" className="rounded-none border border-border data-[state=active]:bg-secondary">
                Письма
              </TabsTrigger>
              <TabsTrigger data-testid="tab-inventory-product-copy" value="product-copy" className="rounded-none border border-border data-[state=active]:bg-secondary">
                Описания товаров
              </TabsTrigger>
              <TabsTrigger data-testid="tab-inventory-product-filter-colors" value="product-filter-colors" className="rounded-none border border-border data-[state=active]:bg-secondary">
                Цвета фильтрации
              </TabsTrigger>
            </TabsList>

            <TabsContent value="stock">
              <p className="mb-6 max-w-3xl text-sm text-muted-foreground">
                Введённое количество — доступный для продажи остаток. Зарезервированные при оформлении заказа товары уже вычтены.
              </p>
              <div className="mb-6 max-w-md">
                <Input
                  data-testid="input-inventory-search"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Найти товар по названию, бренду или артикулу"
                  className="rounded-none"
                />
              </div>
              <div className="divide-y divide-border border-y border-border">
                {visibleProducts.map(product => {
                  const quantity = quantities[product.id];
                  const bundle = bundles.find(item => item.bundleProductId === product.id);
                  const status = bundle
                    ? bundle.availableQuantity === null
                      ? "Остаток компонентов не задан"
                      : bundle.availableQuantity === 0
                        ? "Нет в наличии"
                        : bundle.availableQuantity === 1
                          ? "1 комплект"
                          : `${bundle.availableQuantity} комплектов`
                    : quantity === undefined
                      ? "Количество не задано"
                      : quantity === "0"
                        ? "Нет в наличии"
                        : quantity === "1"
                          ? "1 шт."
                          : "В наличии";

                  return (
                    <div key={product.id} data-testid={`row-inventory-product-${product.id}`} className="grid gap-4 py-5 md:grid-cols-[1fr_11rem_9rem] md:items-center">
                      <div className="flex items-center gap-4 min-w-0">
                        {product.images[0] ? (
                          <img src={getCatalogImageSources(product.images[0]).src} alt="" loading="lazy" decoding="async" className="h-20 w-16 object-contain bg-muted shrink-0" />
                        ) : (
                          <span className="flex h-20 w-16 shrink-0 items-center justify-center bg-muted text-center text-[10px] text-muted-foreground">Нет фото</span>
                        )}
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{product.brand}</p>
                          <p className="font-serif text-lg">{product.name}</p>
                          {product.article && <p className="text-xs text-muted-foreground">Артикул: {product.article}</p>}
                        </div>
                      </div>
                      <div>
                        {bundle ? (
                          <p data-testid={`text-derived-stock-${product.id}`} className="text-sm">
                            <span className="block text-[10px] uppercase tracking-widest text-muted-foreground mb-2">
                              Расчётный остаток · {status}
                            </span>
                            {bundle.availableQuantity === null ? "Не задан" : `${bundle.availableQuantity} комплектов`}
                          </p>
                        ) : (
                          <>
                            <label htmlFor={`stock-${product.id}`} className="block text-[10px] uppercase tracking-widest text-muted-foreground mb-2">
                              Остаток · {status}
                            </label>
                            <Input
                              id={`stock-${product.id}`}
                              data-testid={`input-stock-${product.id}`}
                              type="number"
                              min="0"
                              max="10000"
                              step="1"
                              value={quantity ?? ""}
                              placeholder="Не задан"
                              onChange={event => setQuantities(prev => ({ ...prev, [product.id]: event.target.value }))}
                              className="rounded-none"
                            />
                          </>
                        )}
                      </div>
                      {bundle ? (
                        <p className="text-xs text-muted-foreground">Задаётся во вкладке «Состав комплектов»</p>
                      ) : (
                        <Button
                          data-testid={`button-save-stock-${product.id}`}
                          variant="outline"
                          disabled={busyId === product.id || quantity === undefined}
                          onClick={() => void saveQuantity(product.id)}
                          className="rounded-none"
                        >
                          <Save className="mr-2 h-4 w-4" />
                          {busyId === product.id ? "Сохраняем…" : "Сохранить"}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
              {unlistedComponentIds.length > 0 && (
                <div className="mt-10">
                  <h2 className="mb-2 font-serif text-2xl">Складские артикулы без карточки</h2>
                  <p className="mb-4 text-sm text-muted-foreground">
                    Остатки таких артикулов участвуют в расчёте и списании комплектов, даже если товар ещё не добавлен в каталог.
                  </p>
                  <div className="divide-y divide-border border-y border-border">
                    {unlistedComponentIds.map(productId => {
                      const quantity = quantities[productId];
                      const status = quantity === undefined
                        ? "Количество не задано"
                        : quantity === "0"
                          ? "Нет в наличии"
                          : quantity === "1"
                            ? "1 шт."
                            : "В наличии";

                      return (
                        <div key={productId} data-testid={`row-inventory-unlisted-${productId}`} className="grid gap-4 py-5 sm:grid-cols-[1fr_11rem_9rem] sm:items-center">
                          <div>
                            <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Складской артикул</p>
                            <p className="font-serif text-lg">{productId}</p>
                          </div>
                          <div>
                            <label htmlFor={`stock-${productId}`} className="block text-[10px] uppercase tracking-widest text-muted-foreground mb-2">
                              Остаток · {status}
                            </label>
                            <Input
                              id={`stock-${productId}`}
                              data-testid={`input-stock-unlisted-${productId}`}
                              type="number"
                              min="0"
                              max="10000"
                              step="1"
                              value={quantity ?? ""}
                              placeholder="Не задан"
                              onChange={event => setQuantities(prev => ({ ...prev, [productId]: event.target.value }))}
                              className="rounded-none"
                            />
                          </div>
                          <Button
                            data-testid={`button-save-stock-unlisted-${productId}`}
                            variant="outline"
                            disabled={busyId === productId || quantity === undefined}
                            onClick={() => void saveQuantity(productId)}
                            className="rounded-none"
                          >
                            <Save className="mr-2 h-4 w-4" />
                            {busyId === productId ? "Сохраняем…" : "Сохранить"}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </TabsContent>

            <TabsContent value="bundles">
              <InventoryBundleManager products={products} bundles={bundles} onSaved={refreshInventoryData} />
            </TabsContent>

            <TabsContent value="orders">
              <InventoryOrdersManager products={products} onInventoryChanged={refreshInventoryData} />
            </TabsContent>

            <TabsContent value="email-templates">
              <OrderEmailPreview />
            </TabsContent>

            <TabsContent value="product-copy">
              <OwnerProductCopyManager products={products} />
            </TabsContent>

            <TabsContent value="product-filter-colors">
              <OwnerProductFilterColorsManager products={products} />
            </TabsContent>
          </Tabs>
        )}

        {message && <p role="status" className="mt-6 text-sm text-muted-foreground">{message}</p>}
      </main>
    </Layout>
  );
}
