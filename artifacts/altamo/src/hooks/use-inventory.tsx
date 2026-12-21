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

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof body.error === "string" ? body.error : "Не удалось проверить наличие товаров");
  }
  return body as T;
}

let initialInventoryPromise: Promise<InventoryStatus> | null = null;

function fetchInventoryStatus(): Promise<InventoryStatus> {
  return fetch(apiUrl("/api/inventory/status"), { cache: "no-store" }).then((response) =>
    readJson<InventoryStatus>(response),
  );
}

if (typeof window !== "undefined") {
  initialInventoryPromise = fetchInventoryStatus();
  initialInventoryPromise.catch(() => undefined);
}

export function InventoryProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<InventoryStatus>({ soldOutIds: [], singleCopyIds: [] });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const pending = initialInventoryPromise ?? fetchInventoryStatus();
      initialInventoryPromise = null;
      const data = await pending;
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
    const frameId = window.requestAnimationFrame(() => {
      dismissInitialLoader();
    });
    void refresh();
    return () => window.cancelAnimationFrame(frameId);
  }, [refresh]);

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
