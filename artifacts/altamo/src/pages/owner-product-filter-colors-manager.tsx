import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetProductFilterColorsQueryKey,
  useGetProductFilterColors,
  useResetOwnerProductFilterColors,
  useUpsertOwnerProductFilterColors,
  type ProductFilterColors,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getProductColors, getProductDisplayName, getProductFilterColors, getProductSeries, type Product } from "@/data/products";
import {
  PRODUCT_COLOR_FILTER_ORDER,
  sortProductFilterColors,
  type ProductFilterColor,
} from "@/lib/product-color";
import { Save } from "lucide-react";

type Props = {
  products: Product[];
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Не удалось сохранить цвета фильтрации.";
}

function areColorsEqual(first: string[], second: string[]) {
  return JSON.stringify(sortProductFilterColors(first)) === JSON.stringify(sortProductFilterColors(second));
}

export function OwnerProductFilterColorsManager({ products }: Props) {
  const queryClient = useQueryClient();
  const colorsQuery = useGetProductFilterColors();
  const saveColors = useUpsertOwnerProductFilterColors();
  const resetColors = useResetOwnerProductFilterColors();
  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id ?? "");
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const overridesByProductId = useMemo(
    () => new Map((colorsQuery.data?.items ?? []).map(item => [item.productId, item])),
    [colorsQuery.data],
  );
  const visibleProducts = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("ru");
    return products.filter(product =>
      !term
      || product.name.toLocaleLowerCase("ru").includes(term)
      || product.brand.toLocaleLowerCase("ru").includes(term)
      || (product.article ?? "").toLocaleLowerCase("ru").includes(term),
    );
  }, [products, search]);
  const selectedProduct = products.find(product => product.id === selectedProductId);
  const savedOverride = selectedProduct ? overridesByProductId.get(selectedProduct.id) : undefined;
  const automaticColors = selectedProduct ? getProductFilterColors(selectedProduct) : [];
  const selectedColors = selectedProduct
    ? drafts[selectedProduct.id] ?? savedOverride?.colors ?? automaticColors
    : [];
  const baselineColors = savedOverride?.colors ?? automaticColors;
  const hasUnsavedChanges = !areColorsEqual(selectedColors, baselineColors);
  const canEdit = Boolean(selectedProduct) && !colorsQuery.isLoading && !colorsQuery.isError;

  const toggleColor = (color: string) => {
    if (!selectedProduct) return;
    const nextColors = selectedColors.includes(color)
      ? selectedColors.filter(value => value !== color)
      : [...selectedColors, color];
    setDrafts(current => ({ ...current, [selectedProduct.id]: sortProductFilterColors(nextColors) }));
    setMessage("");
    setError("");
  };

  const updateCache = (item: ProductFilterColors) => {
    queryClient.setQueryData(
      getGetProductFilterColorsQueryKey(),
      (current: { items: ProductFilterColors[] } | undefined) => ({
        items: [
          ...(current?.items ?? []).filter(existing => existing.productId !== item.productId),
          item,
        ],
      }),
    );
  };

  const save = async () => {
    if (!selectedProduct || !hasUnsavedChanges) return;
    setMessage("");
    setError("");
    try {
      const result = await saveColors.mutateAsync({
        productId: selectedProduct.id,
        data: {
          colors: sortProductFilterColors(selectedColors).filter(
            (color): color is ProductFilterColor => PRODUCT_COLOR_FILTER_ORDER.includes(color as ProductFilterColor),
          ),
        },
      });
      updateCache(result.item);
      setDrafts(current => {
        const next = { ...current };
        delete next[selectedProduct.id];
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: getGetProductFilterColorsQueryKey() });
      setMessage("Цвета фильтрации сохранены.");
    } catch (saveError) {
      setError(errorMessage(saveError));
    }
  };

  const reset = async () => {
    if (!selectedProduct || !savedOverride) return;
    setMessage("");
    setError("");
    try {
      await resetColors.mutateAsync({ productId: selectedProduct.id });
      queryClient.setQueryData(
        getGetProductFilterColorsQueryKey(),
        (current: { items: ProductFilterColors[] } | undefined) => ({
          items: (current?.items ?? []).filter(item => item.productId !== selectedProduct.id),
        }),
      );
      setDrafts(current => {
        const next = { ...current };
        delete next[selectedProduct.id];
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: getGetProductFilterColorsQueryKey() });
      setMessage("Автоматический подбор цветов восстановлен.");
    } catch (resetError) {
      setError(errorMessage(resetError));
    }
  };

  if (products.length === 0) {
    return <p className="text-sm text-muted-foreground">В каталоге пока нет товаров.</p>;
  }

  return (
    <section className="max-w-4xl space-y-6" aria-labelledby="owner-product-filter-colors-title">
      <div>
        <h2 id="owner-product-filter-colors-title" className="mb-2 font-serif text-2xl">Цвета для фильтрации</h2>
        <p className="text-sm text-muted-foreground">
          Эти цвета влияют только на фильтры каталога. Характеристики, которые видит покупатель, не меняются.
          При ручном выборе сохранится отдельный список; его можно вернуть к автоматическому.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="product-filter-colors-search" className="mb-2 block text-sm">Найти товар</label>
          <Input
            id="product-filter-colors-search"
            data-testid="input-product-filter-colors-search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Название, мануфактура или артикул"
            className="rounded-none"
          />
        </div>
        <div>
          <label htmlFor="product-filter-colors-product" className="mb-2 block text-sm">Товар</label>
          <select
            id="product-filter-colors-product"
            data-testid="select-product-filter-colors-product"
            value={visibleProducts.some(product => product.id === selectedProductId) ? selectedProductId : ""}
            onChange={event => setSelectedProductId(event.target.value)}
            className="h-10 w-full border border-input bg-background px-3 text-sm"
          >
            <option value="" disabled>Выберите товар</option>
            {visibleProducts.map(product => {
              const series = getProductSeries(product);
              return (
                <option key={product.id} value={product.id}>
                  {[product.brand, getProductDisplayName(product), series, product.article].filter(Boolean).join(" · ")}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {colorsQuery.isLoading && <p role="status" className="text-sm text-muted-foreground">Загружаем цвета фильтрации…</p>}
      {colorsQuery.isError && (
        <p role="alert" className="text-sm text-destructive">
          Не удалось загрузить сохранённые цвета. Обновите страницу перед изменением.
        </p>
      )}

      {selectedProduct && (
        <>
          <div className="flex items-center gap-4 border-y border-border py-4">
            <img src={selectedProduct.images[0]} alt="" className="h-20 w-16 shrink-0 bg-muted object-contain" />
            <div>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{selectedProduct.brand}</p>
              <p className="font-serif text-lg">{getProductDisplayName(selectedProduct)}</p>
              <p className="text-xs text-muted-foreground">
                Отображаемые цвета: {getProductColors(selectedProduct).length
                  ? getProductColors(selectedProduct).join(", ")
                  : "не указаны"}
              </p>
            </div>
          </div>

          <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {PRODUCT_COLOR_FILTER_ORDER.map(color => (
              <div key={color} className="flex items-center gap-3">
                <Checkbox
                  id={`product-filter-color-${selectedProduct.id}-${color}`}
                  checked={selectedColors.includes(color)}
                  onCheckedChange={() => toggleColor(color)}
                  disabled={!canEdit || saveColors.isPending || resetColors.isPending}
                />
                <Label
                  htmlFor={`product-filter-color-${selectedProduct.id}-${color}`}
                  className="cursor-pointer text-sm font-light"
                >
                  {color}
                </Label>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              data-testid="button-save-product-filter-colors"
              onClick={() => void save()}
              disabled={!canEdit || !hasUnsavedChanges || saveColors.isPending || resetColors.isPending}
              className="rounded-none"
            >
              <Save className="mr-2 h-4 w-4" />
              {saveColors.isPending ? "Сохраняем…" : "Сохранить цвета"}
            </Button>
            {savedOverride && (
              <Button
                type="button"
                data-testid="button-reset-product-filter-colors"
                variant="outline"
                onClick={() => void reset()}
                disabled={!canEdit || saveColors.isPending || resetColors.isPending}
                className="rounded-none"
              >
                {resetColors.isPending ? "Возвращаем…" : "Вернуть автоматический подбор"}
              </Button>
            )}
            {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
        </>
      )}
    </section>
  );
}
