import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Product } from "@/data/products";
import { apiCredentials, apiUrl } from "@/lib/api-url";
import { Plus, Save, Trash2 } from "lucide-react";

export type BundleComponent = {
  componentProductId: string;
  quantityPerBundle: number;
};

export type BundleConfig = {
  bundleProductId: string;
  components: BundleComponent[];
  maxQuantity: number | null;
  availableQuantity: number | null;
};

type Props = {
  products: Product[];
  bundles: BundleConfig[];
  onSaved: () => Promise<void>;
};

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "Не удалось выполнить запрос");
  }
  return data as T;
}

export function InventoryBundleManager({ products, bundles, onSaved }: Props) {
  const [bundleProductId, setBundleProductId] = useState(products[0]?.id ?? "");
  const [components, setComponents] = useState<BundleComponent[]>([]);
  const [maxQuantity, setMaxQuantity] = useState("");
  const [newArticle, setNewArticle] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const selectedBundle = products.find((product) => product.id === bundleProductId);
  const currentBundle = bundles.find((bundle) => bundle.bundleProductId === bundleProductId);
  const availableProducts = useMemo(
    () => products.filter((product) => product.id !== bundleProductId),
    [products, bundleProductId],
  );

  useEffect(() => {
    setComponents(currentBundle?.components.map((component) => ({ ...component })) ?? []);
    setMaxQuantity(currentBundle?.maxQuantity == null ? "" : String(currentBundle.maxQuantity));
    setMessage("");
  }, [bundleProductId, currentBundle]);

  const addComponent = () => {
    const usedIds = new Set(components.map((component) => component.componentProductId));
    const nextProduct = availableProducts.find((product) => !usedIds.has(product.id));
    if (!nextProduct) return;
    setComponents((current) => [
      ...current,
      { componentProductId: nextProduct.id, quantityPerBundle: 1 },
    ]);
  };

  const addArticleComponent = () => {
    const article = newArticle.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(article)) {
      setMessage("Введите артикул: латинские буквы, цифры и дефис.");
      return;
    }

    const matchedProduct = products.find((product) => product.article?.toUpperCase() === article);
    const componentProductId = matchedProduct?.id ?? article;
    if (components.some((component) => component.componentProductId === componentProductId)) {
      setMessage("Этот артикул уже добавлен в состав.");
      return;
    }

    setComponents((current) => [...current, { componentProductId, quantityPerBundle: 1 }]);
    setNewArticle("");
    setMessage("");
  };

  const saveComposition = async () => {
    if (!bundleProductId) return;
    if (components.some((component) => !component.componentProductId || component.quantityPerBundle < 1)) {
      setMessage("Укажите составляющую и её количество для каждой строки.");
      return;
    }
    const maxQuantityValue = maxQuantity.trim() === "" ? null : Number(maxQuantity);
    if (
      maxQuantity.trim() !== ""
      && (!/^\d+$/.test(maxQuantity.trim()) || !Number.isSafeInteger(maxQuantityValue) || maxQuantityValue! > 10000)
    ) {
      setMessage("Укажите целый максимум от 0 до 10000 комплектов.");
      return;
    }
    if (components.length === 0 && maxQuantityValue !== null) {
      setMessage("Сначала добавьте состав комплекта, затем задайте его максимум.");
      return;
    }
    if (new Set(components.map((component) => component.componentProductId)).size !== components.length) {
      setMessage("Один артикул можно добавить в состав только один раз.");
      return;
    }

    setSaving(true);
    setMessage("");
    try {
      await readResponse<{ bundle: BundleConfig }>(await fetch(
        apiUrl(`/api/inventory/owner/${encodeURIComponent(bundleProductId)}/components`),
        {
          method: "PUT",
          credentials: apiCredentials(),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ components, maxQuantity: maxQuantityValue }),
        },
      ));
      await onSaved();
      setMessage(components.length ? "Состав комплекта сохранён." : "Связанный состав удалён.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось сохранить состав.");
    } finally {
      setSaving(false);
    }
  };

  const productLabel = (product: Product) =>
    `${product.article ? `Артикул ${product.article}` : `ID ${product.id}`} · ${product.name}`;
  const availableLabel = currentBundle?.availableQuantity === null || !currentBundle
    ? "остаток компонентов не задан"
    : `${currentBundle.availableQuantity} компл. доступно`;

  return (
    <section className="max-w-3xl space-y-7">
      <div>
        <p className="text-sm text-muted-foreground">
          Выберите товар с собственным артикулом и задайте, сколько единиц каждого артикула входит в комплект.
          Наличие рассчитывается по самому дефицитному компоненту.
        </p>
      </div>

      <div className="space-y-2">
        <label htmlFor="bundle-product" className="block text-xs uppercase tracking-widest text-muted-foreground">
          Артикул комплекта
        </label>
        <select
          id="bundle-product"
          data-testid="select-bundle-product"
          value={bundleProductId}
          onChange={(event) => setBundleProductId(event.target.value)}
          className="h-12 w-full border border-input bg-background px-3 text-sm"
        >
          {products.map((product) => (
            <option key={product.id} value={product.id}>{productLabel(product)}</option>
          ))}
        </select>
      {currentBundle && (
          <p data-testid="text-bundle-availability" className="text-xs text-muted-foreground">
            Расчётный остаток: {availableLabel}
          {currentBundle.maxQuantity !== null && ` · максимум ${currentBundle.maxQuantity} компл.`}
            {currentBundle.availableQuantity === 0 && " — проверьте остатки составляющих"}
          </p>
        )}
      </div>

      {selectedBundle && (
        <div className="border-t border-border pt-6">
          <div className="mb-5">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
              {selectedBundle.article ? `Артикул ${selectedBundle.article}` : `ID ${selectedBundle.id}`}
            </p>
            <h2 className="font-serif text-2xl">{selectedBundle.name}</h2>
          </div>

          {(components.length > 0 || currentBundle?.maxQuantity != null) && (
            <div className="mb-6 max-w-xs space-y-2">
              <label htmlFor="bundle-max-quantity" className="block text-xs text-muted-foreground">
                Максимум комплектов
              </label>
              <Input
                id="bundle-max-quantity"
                data-testid="input-bundle-max-quantity"
                type="number"
                min="0"
                max="10000"
                step="1"
                value={maxQuantity}
                onChange={(event) => setMaxQuantity(event.target.value)}
                placeholder="Без отдельного ограничения"
                className="rounded-none"
              />
              <p className="text-xs text-muted-foreground">
                Ограничивает доступность сверху, но не заменяет остатки составляющих.
              </p>
            </div>
          )}

          <div className="space-y-3">
            {components.map((component, index) => (
              <div key={`${bundleProductId}-${index}`} className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
                <div className="space-y-2">
                  <label htmlFor={`bundle-component-${index}`} className="block text-xs text-muted-foreground">
                    Составляющий артикул
                  </label>
                  <select
                    id={`bundle-component-${index}`}
                    data-testid={`select-bundle-component-${index}`}
                    value={component.componentProductId}
                    onChange={(event) => setComponents((current) => current.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, componentProductId: event.target.value } : item,
                    ))}
                    className="h-11 w-full border border-input bg-background px-3 text-sm"
                  >
                    {!availableProducts.some((product) => product.id === component.componentProductId) && (
                      <option value={component.componentProductId}>
                        Артикул {component.componentProductId} · без карточки товара
                      </option>
                    )}
                    {availableProducts.map((product) => (
                      <option key={product.id} value={product.id}>{productLabel(product)}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label htmlFor={`bundle-component-quantity-${index}`} className="block text-xs text-muted-foreground">
                    На 1 комплект
                  </label>
                  <Input
                    id={`bundle-component-quantity-${index}`}
                    data-testid={`input-bundle-component-quantity-${index}`}
                    type="number"
                    min="1"
                    max="10000"
                    step="1"
                    value={component.quantityPerBundle}
                    onChange={(event) => setComponents((current) => current.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, quantityPerBundle: Number(event.target.value) }
                        : item,
                    ))}
                    className="rounded-none"
                  />
                </div>
                <Button
                  data-testid={`button-remove-bundle-component-${index}`}
                  type="button"
                  variant="ghost"
                  aria-label="Удалить составляющую"
                  onClick={() => setComponents((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  className="rounded-none"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              data-testid="button-add-bundle-component"
              type="button"
              variant="outline"
              disabled={
                components.length >= 30
                || !availableProducts.some((product) =>
                  !components.some((component) => component.componentProductId === product.id),
                )
              }
              onClick={addComponent}
              className="rounded-none"
            >
              <Plus className="mr-2 h-4 w-4" />
              Добавить артикул
            </Button>
            <Button
              data-testid="button-save-bundle"
              type="button"
              disabled={saving}
              onClick={() => void saveComposition()}
              className="rounded-none"
            >
              <Save className="mr-2 h-4 w-4" />
              {saving ? "Сохраняем…" : "Сохранить состав"}
            </Button>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto]">
            <Input
              data-testid="input-unlisted-component-article"
              value={newArticle}
              onChange={(event) => setNewArticle(event.target.value)}
              placeholder="Артикул без карточки товара"
              maxLength={40}
              className="rounded-none"
            />
            <Button
              data-testid="button-add-unlisted-component"
              type="button"
              variant="outline"
              disabled={components.length >= 30 || !newArticle.trim()}
              onClick={addArticleComponent}
              className="rounded-none"
            >
              Добавить без карточки
            </Button>
          </div>
        </div>
      )}

      {message && <p role="status" data-testid="status-bundle-save" className="text-sm text-muted-foreground">{message}</p>}
    </section>
  );
}
