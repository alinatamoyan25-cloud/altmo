import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiUrl } from "@/lib/api-url";

type InventoryStatus = {
  soldOutIds: string[];
  singleCopyIds: string[];
};

type InventoryContextValue = InventoryStatus & {
  ready: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  checkQuantity: (productId: string, quantity: number) => Promise<boolean>;
};

const InventoryContext = createContext<InventoryContextValue | undefined>(undefined);

function dismissInitialLoader() {
  document.getElementById("altamo-initial-loader")?.classList.add("is-dismissed");
}

function revealInitialLoader() {
  document.getElementById("altamo-initial-loader")?.classList.remove("is-dismissed");
}

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof body.error === "string" ? body.error : "Не удалось проверить наличие товаров");
  }
  return body as T;
}

export function InventoryProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<InventoryStatus>({ soldOutIds: [], singleCopyIds: [] });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch(apiUrl("/api/inventory/status"), { cache: "no-store" });
      const data = await readJson<InventoryStatus>(response);
      setStatus(data);
      setReady(true);
    } catch {
      setError("Не удалось проверить наличие товаров. Обновите страницу или попробуйте ещё раз.");
    }
  }, []);

  const checkQuantity = useCallback(async (productId: string, quantity: number) => {
    const response = await fetch(apiUrl("/api/inventory/check"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId, quantity }),
    });
    const data = await readJson<{ allowed: boolean }>(response);
    return data.allowed;
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (ready || error) {
      dismissInitialLoader();
    }
  }, [ready, error]);

  if (error && !ready) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#F3EEE5] px-6 text-center">
        <div className="max-w-md">
          <p className="font-serif text-2xl mb-4">Проверка наличия временно недоступна</p>
          <p className="text-sm text-muted-foreground mb-6">{error}</p>
          <button
            className="underline underline-offset-4"
            onClick={() => {
              revealInitialLoader();
              void refresh();
            }}
          >
            Повторить
          </button>
        </div>
      </main>
    );
  }

  if (!ready) {
    return null;
  }

  return (
    <InventoryContext.Provider value={{ ...status, ready, error, refresh, checkQuantity }}>
      {children}
    </InventoryContext.Provider>
  );
}

export function useInventory() {
  const context = useContext(InventoryContext);
  if (!context) throw new Error("useInventory must be used within InventoryProvider");
  return context;
}
