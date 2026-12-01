import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Product } from "@/data/products";
import { Check, RotateCcw } from "lucide-react";

type OrderItem = {
  orderId: string;
  productId: string;
  quantity: number;
};

type InventoryOrder = {
  id: string;
  status: "reserved" | "completed" | "cancelled";
  additionalPhotosRequested: boolean;
  createdAt: string;
  items: OrderItem[];
};

type Props = {
  products: Product[];
  onInventoryChanged: () => Promise<void>;
};

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "Не удалось выполнить запрос");
  }
  return data as T;
}

export function InventoryOrdersManager({ products, onInventoryChanged }: Props) {
  const [orders, setOrders] = useState<InventoryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const loadOrders = useCallback(async () => {
    const data = await readResponse<{ orders: InventoryOrder[] }>(await fetch("/api/inventory/owner/orders", {
      credentials: "same-origin",
      cache: "no-store",
    }));
    setOrders(data.orders);
  }, []);

  useEffect(() => {
    void loadOrders()
      .catch((error) => setMessage(error instanceof Error ? error.message : "Не удалось загрузить заказы"))
      .finally(() => setLoading(false));
  }, [loadOrders]);

  const updateStatus = async (order: InventoryOrder, action: "cancel" | "complete") => {
    setBusyId(order.id);
    setMessage("");
    try {
      await readResponse<{ order: InventoryOrder }>(await fetch(
        `/api/inventory/owner/orders/${encodeURIComponent(order.id)}/${action}`,
        {
          method: "POST",
          credentials: "same-origin",
        },
      ));
      await Promise.all([loadOrders(), onInventoryChanged()]);
      setMessage(action === "cancel"
        ? "Заказ отменён, зарезервированные остатки восстановлены."
        : "Заказ отмечен завершённым.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось изменить статус заказа.");
    } finally {
      setBusyId(null);
    }
  };

  const productLabel = (productId: string) => {
    const product = products.find((item) => item.id === productId);
    if (!product) return `Товар ${productId}`;
    return `${product.article ? `${product.article} · ` : ""}${product.name}`;
  };

  if (loading) {
    return <p className="text-sm text-muted-foreground">Загружаем заказы…</p>;
  }

  return (
    <section className="space-y-5">
      <p className="text-sm text-muted-foreground">
        При оформлении заказа остатки сразу резервируются. Отмена возвращает зарезервированные составляющие;
        завершение оставляет списание.
      </p>

      {orders.length === 0 ? (
        <p className="border-y border-border py-8 text-sm text-muted-foreground">Заказов пока нет.</p>
      ) : (
        <div className="divide-y divide-border border-y border-border">
          {orders.map((order) => (
            <article key={order.id} data-testid={`card-inventory-order-${order.id}`} className="py-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-medium">Заказ {order.id.slice(0, 8).toUpperCase()}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(order.createdAt).toLocaleString("ru-RU")}
                  </p>
                </div>
                <span
                  data-testid={`status-inventory-order-${order.id}`}
                  className="text-xs uppercase tracking-widest text-muted-foreground"
                >
                  {order.status === "reserved"
                    ? "Зарезервирован"
                    : order.status === "completed"
                      ? "Завершён"
                      : "Отменён"}
                </span>
              </div>

              <ul className="mt-4 space-y-1 text-sm">
                {order.items.map((item) => (
                  <li key={item.productId} data-testid={`text-inventory-order-item-${order.id}-${item.productId}`}>
                    {productLabel(item.productId)} — {item.quantity} шт.
                  </li>
                ))}
              </ul>

              <div
                data-testid={`text-additional-photos-request-${order.id}`}
                className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border pt-3 text-sm"
              >
                <span className="text-muted-foreground">Дополнительные фотографии перед отправкой</span>
                <span className="font-medium">{order.additionalPhotosRequested ? "Да" : "Нет"}</span>
              </div>

              {order.status === "reserved" && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    data-testid={`button-cancel-inventory-order-${order.id}`}
                    type="button"
                    variant="outline"
                    disabled={busyId === order.id}
                    onClick={() => void updateStatus(order, "cancel")}
                    className="rounded-none"
                  >
                    <RotateCcw className="mr-2 h-4 w-4" />
                    {busyId === order.id ? "Обновляем…" : "Отменить и вернуть остатки"}
                  </Button>
                  <Button
                    data-testid={`button-complete-inventory-order-${order.id}`}
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() => void updateStatus(order, "complete")}
                    className="rounded-none"
                  >
                    <Check className="mr-2 h-4 w-4" />
                    Завершить
                  </Button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {message && <p role="status" data-testid="status-inventory-orders" className="text-sm text-muted-foreground">{message}</p>}
    </section>
  );
}
