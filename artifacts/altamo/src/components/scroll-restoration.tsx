import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useSearch } from "wouter";

type SavedScrollPosition = {
  x: number;
  y: number;
  updatedAt: number;
};

type NavigationKind = "initial" | "push" | "replace" | "pop";

const STORAGE_KEY = "altamo-scroll-positions-v1";
const CATALOG_LAST_PRODUCT_KEY = "altamo-catalog-last-product-v1";
const HISTORY_STATE_KEY = "__altamoScrollKey";
const MAX_SAVED_ENTRIES = 120;

let historyPatched = false;
let lastNavigationKind: NavigationKind = "initial";
let activeScrollKey = "";
let isRestoringScroll = false;
const memoryPositions = new Map<string, SavedScrollPosition>();

function createScrollKey() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function getCurrentRouteKey() {
  return `${window.location.pathname}${window.location.search}`;
}

function readStoredPositions(): Record<string, SavedScrollPosition> {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, SavedScrollPosition>;
  } catch {
    return {};
  }
}

function writeStoredPositions(positions: Record<string, SavedScrollPosition>) {
  try {
    const entries = Object.entries(positions);
    if (entries.length > MAX_SAVED_ENTRIES) {
      entries.sort((a, b) => (b[1]?.updatedAt ?? 0) - (a[1]?.updatedAt ?? 0));
      const trimmed = Object.fromEntries(entries.slice(0, MAX_SAVED_ENTRIES));
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(positions));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

function saveScrollPosition(scrollKey: string, routeKey: string, x: number, y: number) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const entry: SavedScrollPosition = {
    x: Math.max(0, Math.round(x)),
    y: Math.max(0, Math.round(y)),
    updatedAt: Date.now(),
  };
  if (scrollKey) memoryPositions.set(scrollKey, entry);
  if (routeKey) memoryPositions.set(`route:${routeKey}`, entry);

  const stored = readStoredPositions();
  if (scrollKey) stored[scrollKey] = entry;
  if (routeKey) stored[`route:${routeKey}`] = entry;
  writeStoredPositions(stored);
}

function loadScrollPosition(scrollKey: string, routeKey: string): SavedScrollPosition | null {
  if (scrollKey && memoryPositions.has(scrollKey)) {
    return memoryPositions.get(scrollKey) ?? null;
  }
  const stored = readStoredPositions();
  if (scrollKey && stored[scrollKey]) {
    memoryPositions.set(scrollKey, stored[scrollKey]);
    return stored[scrollKey];
  }
  const routeLookupKey = `route:${routeKey}`;
  if (memoryPositions.has(routeLookupKey)) {
    return memoryPositions.get(routeLookupKey) ?? null;
  }
  if (stored[routeLookupKey]) {
    memoryPositions.set(routeLookupKey, stored[routeLookupKey]);
    return stored[routeLookupKey];
  }
  return null;
}

function getOrCreateHistoryScrollKey(state: unknown): { key: string; nextState: Record<string, unknown>; created: boolean } {
  const baseState = state && typeof state === "object" ? { ...(state as Record<string, unknown>) } : {};
  const existing = baseState[HISTORY_STATE_KEY];
  if (typeof existing === "string" && existing.length > 0) {
    return { key: existing, nextState: baseState, created: false };
  }
  const key = createScrollKey();
  baseState[HISTORY_STATE_KEY] = key;
  return { key, nextState: baseState, created: true };
}

export function rememberCatalogProductClick(productId: string) {
  try {
    window.sessionStorage.setItem(
      CATALOG_LAST_PRODUCT_KEY,
      JSON.stringify({
        productId,
        routeKey: getCurrentRouteKey(),
        scrollKey: activeScrollKey,
        updatedAt: Date.now(),
      }),
    );
  } catch {
    // Ignore storage errors.
  }
}

function readRememberedCatalogProduct(routeKey: string, scrollKey: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(CATALOG_LAST_PRODUCT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      productId?: string;
      routeKey?: string;
      scrollKey?: string;
      updatedAt?: number;
    };
    if (!parsed?.productId) return null;
    if (parsed.scrollKey && scrollKey && parsed.scrollKey === scrollKey) {
      return parsed.productId;
    }
    if (parsed.routeKey === routeKey) {
      return parsed.productId;
    }
    return null;
  } catch {
    return null;
  }
}

function patchHistoryOnce() {
  if (historyPatched || typeof window === "undefined") return;
  historyPatched = true;

  if ("scrollRestoration" in window.history) {
    window.history.scrollRestoration = "manual";
  }

  const initial = getOrCreateHistoryScrollKey(window.history.state);
  activeScrollKey = initial.key;
  if (initial.created) {
    window.history.replaceState(initial.nextState, "");
  }

  const originalPushState = window.history.pushState.bind(window.history);
  const originalReplaceState = window.history.replaceState.bind(window.history);

  window.history.pushState = function patchedPushState(
    data: unknown,
    unused: string,
    url?: string | URL | null,
  ) {
    // Persist the outgoing page's exact scroll before navigating forward.
    saveScrollPosition(activeScrollKey, getCurrentRouteKey(), window.scrollX, window.scrollY);

    const baseState = data && typeof data === "object" ? { ...(data as Record<string, unknown>) } : {};
    const nextKey = createScrollKey();
    baseState[HISTORY_STATE_KEY] = nextKey;
    activeScrollKey = nextKey;
    lastNavigationKind = "push";

    return originalPushState(baseState, unused, url);
  };

  window.history.replaceState = function patchedReplaceState(
    data: unknown,
    unused: string,
    url?: string | URL | null,
  ) {
    const baseState = data && typeof data === "object" ? { ...(data as Record<string, unknown>) } : {};
    const existingKey = typeof baseState[HISTORY_STATE_KEY] === "string" && baseState[HISTORY_STATE_KEY]
      ? (baseState[HISTORY_STATE_KEY] as string)
      : activeScrollKey || createScrollKey();
    baseState[HISTORY_STATE_KEY] = existingKey;
    activeScrollKey = existingKey;
    if (lastNavigationKind === "initial") {
      lastNavigationKind = "replace";
    }

    return originalReplaceState(baseState, unused, url);
  };

  window.addEventListener("popstate", () => {
    isRestoringScroll = true;
    const current = getOrCreateHistoryScrollKey(window.history.state);
    activeScrollKey = current.key;
    lastNavigationKind = "pop";
  });
}

// Install history hooks immediately on module evaluation so Wouter uses them from the start.
patchHistoryOnce();

function instantScrollTo(x: number, y: number) {
  window.scrollTo({ left: x, top: y, behavior: "instant" as ScrollBehavior });
}

export function ScrollRestoration() {
  const [location] = useLocation();
  const search = useSearch();
  const routeKey = `${location}${search ? `?${search}` : ""}`;
  const previousRouteKeyRef = useRef<string | null>(null);

  // Continuously save scroll position for the active history entry.
  useEffect(() => {
    let rafId = 0;

    const persistCurrentScroll = () => {
      rafId = 0;
      if (isRestoringScroll) return;
      saveScrollPosition(activeScrollKey, getCurrentRouteKey(), window.scrollX, window.scrollY);
    };

    const handleScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(persistCurrentScroll);
    };

    const handlePageHide = () => {
      saveScrollPosition(activeScrollKey, getCurrentRouteKey(), window.scrollX, window.scrollY);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
    };
  }, []);

  useLayoutEffect(() => {
    const isInitialMount = previousRouteKeyRef.current === null;
    previousRouteKeyRef.current = routeKey;

    const navigationKind = lastNavigationKind;
    lastNavigationKind = "replace";

    if (isInitialMount) {
      return;
    }

    if (navigationKind === "push") {
      isRestoringScroll = false;
      instantScrollTo(0, 0);
      // Guard against late browser scroll adjustments on mobile Safari right after pushState.
      const rafId = window.requestAnimationFrame(() => instantScrollTo(0, 0));
      return () => window.cancelAnimationFrame(rafId);
    }

    if (navigationKind !== "pop") {
      isRestoringScroll = false;
      return;
    }

    const scrollKey = activeScrollKey;
    const saved = loadScrollPosition(scrollKey, routeKey);
    const fallbackProductId = location.startsWith("/catalog")
      ? readRememberedCatalogProduct(routeKey, scrollKey)
      : null;

    if (!saved && !fallbackProductId) {
      isRestoringScroll = false;
      return;
    }

    isRestoringScroll = true;
    let cancelled = false;
    let rafId = 0;
    let settleTimer = 0;
    const startedAt = performance.now();
    const MAX_RESTORE_MS = 900;

    const cancelRestore = () => {
      cancelled = true;
      isRestoringScroll = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (settleTimer) window.clearTimeout(settleTimer);
      resizeObserver?.disconnect();
      window.removeEventListener("wheel", cancelRestore);
      window.removeEventListener("touchstart", cancelRestore);
      window.removeEventListener("pointerdown", cancelRestore);
      window.removeEventListener("keydown", cancelRestore);
    };

    const tryRestore = () => {
      if (cancelled) return;

      if (saved && (saved.y > 0 || !fallbackProductId)) {
        instantScrollTo(saved.x, saved.y);
        const maxScrollableY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const reachedTarget = Math.abs(window.scrollY - saved.y) <= 2 && maxScrollableY >= saved.y - 2;
        if (reachedTarget || performance.now() - startedAt > MAX_RESTORE_MS) {
          // One final check after layout settles, then release.
          if (performance.now() - startedAt > MAX_RESTORE_MS) {
            cancelRestore();
          }
          return;
        }
        rafId = window.requestAnimationFrame(tryRestore);
        return;
      }

      if (fallbackProductId) {
        const card = document.querySelector<HTMLElement>(
          `[data-catalog-product-id="${CSS.escape(fallbackProductId)}"]`,
        );
        if (card) {
          card.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
          cancelRestore();
          return;
        }
        if (performance.now() - startedAt <= MAX_RESTORE_MS) {
          rafId = window.requestAnimationFrame(tryRestore);
        } else {
          cancelRestore();
        }
      }
    };

    const resizeObserver = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => {
          if (!cancelled && saved) {
            instantScrollTo(saved.x, saved.y);
          }
        })
      : null;

    resizeObserver?.observe(document.documentElement);

    window.addEventListener("wheel", cancelRestore, { passive: true });
    window.addEventListener("touchstart", cancelRestore, { passive: true });
    window.addEventListener("pointerdown", cancelRestore, { passive: true });
    window.addEventListener("keydown", cancelRestore, { passive: true });

    tryRestore();
    settleTimer = window.setTimeout(cancelRestore, MAX_RESTORE_MS + 100);

    return cancelRestore;
  }, [location, routeKey]);

  return null;
}
