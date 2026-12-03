import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  getGetProductCopiesQueryKey,
  useGetProductCopies,
  useUpsertOwnerProductCopy,
  type ProductCopy,
} from "@workspace/api-client-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getProductDisplayName, getProductSeries, type Product } from "@/data/products";
import { resolveProductCopy, type ProductCopyFields } from "@/data/product-copy";
import { Save } from "lucide-react";

const productCopySchema = z.object({
  shortDescription: z.string().max(20000, "Максимум 20 000 символов."),
  itemDescription: z.string().max(20000, "Максимум 20 000 символов."),
  collectionDescription: z.string().max(20000, "Максимум 20 000 символов."),
});

type Props = {
  products: Product[];
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Не удалось сохранить тексты товара.";
}

export function OwnerProductCopyManager({ products }: Props) {
  const queryClient = useQueryClient();
  const copiesQuery = useGetProductCopies();
  const saveCopy = useUpsertOwnerProductCopy();
  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id ?? "");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const selectedProduct = products.find((product) => product.id === selectedProductId);
  const copiesByProductId = useMemo(
    () => new Map((copiesQuery.data?.items ?? []).map((copy) => [copy.productId, copy])),
    [copiesQuery.data],
  );
  const form = useForm<ProductCopyFields>({
    resolver: zodResolver(productCopySchema),
    defaultValues: selectedProduct ? resolveProductCopy(selectedProduct) : {
      shortDescription: "",
      itemDescription: "",
      collectionDescription: "",
    },
  });

  useEffect(() => {
    if (selectedProduct) {
      form.reset(resolveProductCopy(selectedProduct, copiesByProductId.get(selectedProduct.id)));
    }
  }, [selectedProduct, copiesByProductId, form]);

  const visibleProducts = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("ru");
    return products.filter((product) =>
      !term
      || product.name.toLocaleLowerCase("ru").includes(term)
      || product.brand.toLocaleLowerCase("ru").includes(term)
      || (product.article ?? "").toLocaleLowerCase("ru").includes(term),
    );
  }, [products, search]);

  const handleProductChange = (nextProductId: string) => {
    if (form.formState.isDirty && !window.confirm("Есть несохранённые изменения. Переключить товар без сохранения?")) {
      return;
    }
    const nextProduct = products.find((product) => product.id === nextProductId);
    setSelectedProductId(nextProductId);
    setMessage("");
    setError("");
    if (nextProduct) {
      form.reset(resolveProductCopy(nextProduct, copiesByProductId.get(nextProduct.id)));
    }
  };

  const save = async (fields: ProductCopyFields) => {
    if (!selectedProduct) return;
    setMessage("");
    setError("");
    try {
      const result = await saveCopy.mutateAsync({
        productId: selectedProduct.id,
        data: fields,
      });
      queryClient.setQueryData(
        getGetProductCopiesQueryKey(),
        (current: { items: ProductCopy[] } | undefined) => ({
          items: [
            ...(current?.items ?? []).filter((item) => item.productId !== result.item.productId),
            result.item,
          ],
        }),
      );
      await queryClient.invalidateQueries({ queryKey: getGetProductCopiesQueryKey() });
      form.reset(fields);
      setMessage("Описания сохранены.");
    } catch (saveError) {
      setError(errorMessage(saveError));
    }
  };

  if (products.length === 0) {
    return <p className="text-sm text-muted-foreground">В каталоге пока нет товаров.</p>;
  }

  return (
    <section className="max-w-4xl space-y-6" aria-labelledby="owner-product-copy-title">
      <div>
        <h2 id="owner-product-copy-title" className="mb-2 font-serif text-2xl">Описания товаров</h2>
        <p className="text-sm text-muted-foreground">
          Краткое описание показывается над покупкой, «О предмете» — после кнопки и запроса фото,
          «О коллекции» — отдельным блоком. Пустые поля скрывают соответствующие блоки.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="product-copy-search" className="mb-2 block text-sm">Найти товар</label>
          <Input
            id="product-copy-search"
            data-testid="input-product-copy-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Название, мануфактура или артикул"
            className="rounded-none"
          />
        </div>
        <div>
          <label htmlFor="product-copy-product" className="mb-2 block text-sm">Товар</label>
          <select
            id="product-copy-product"
            data-testid="select-product-copy-product"
            value={visibleProducts.some((product) => product.id === selectedProductId) ? selectedProductId : ""}
            onChange={(event) => handleProductChange(event.target.value)}
            className="h-10 w-full border border-input bg-background px-3 text-sm"
          >
            <option value="" disabled>Выберите товар</option>
            {visibleProducts.map((product) => {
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

      {copiesQuery.isLoading && <p role="status" className="text-sm text-muted-foreground">Загружаем сохранённые описания…</p>}
      {copiesQuery.isError && (
        <p role="alert" className="text-sm text-destructive">
          Не удалось загрузить сохранённые описания. Обновите страницу перед изменением текста.
        </p>
      )}

      {selectedProduct && (
        <Form {...form}>
          <form onSubmit={form.handleSubmit(save)} className="space-y-6">
            <FormField
              control={form.control}
              name="shortDescription"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Краткое описание</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      data-testid="textarea-product-copy-short"
                      rows={3}
                      maxLength={20000}
                      disabled={copiesQuery.isLoading || copiesQuery.isError || saveCopy.isPending}
                      className="rounded-none"
                    />
                  </FormControl>
                  <FormDescription>Показывается над кнопкой покупки. Оставьте пустым, чтобы скрыть.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="itemDescription"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>О предмете</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      data-testid="textarea-product-copy-item"
                      rows={7}
                      maxLength={20000}
                      disabled={copiesQuery.isLoading || copiesQuery.isError || saveCopy.isPending}
                      className="rounded-none"
                    />
                  </FormControl>
                  <FormDescription>Развёрнутый текст после кнопки и запроса дополнительных фото. Пустое поле скрывает блок.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="collectionDescription"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>О коллекции</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      data-testid="textarea-product-copy-collection"
                      rows={6}
                      maxLength={20000}
                      disabled={copiesQuery.isLoading || copiesQuery.isError || saveCopy.isPending}
                      className="rounded-none"
                    />
                  </FormControl>
                  <FormDescription>Историческая и культурная справка. Пустое поле скрывает блок.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex flex-wrap items-center gap-4">
              <Button
                data-testid="button-save-product-copy"
                type="submit"
                disabled={saveCopy.isPending || copiesQuery.isLoading || copiesQuery.isError || !form.formState.isDirty}
                className="rounded-none"
              >
                <Save className="mr-2 h-4 w-4" />
                {saveCopy.isPending ? "Сохраняем…" : "Сохранить описания"}
              </Button>
              {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            </div>
          </form>
        </Form>
      )}
    </section>
  );
}
