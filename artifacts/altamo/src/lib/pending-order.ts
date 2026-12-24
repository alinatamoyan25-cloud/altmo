const key = "altamo_pending_order";

export const orderNumberOf = (orderId: string) => orderId.slice(0, 8).toUpperCase();

export function confirmedOrderNumber(search: string): string | null {
  const value = new URLSearchParams(search).get("order");
  return value && /^[0-9A-F]{8}$/.test(value) ? value : null;
}

/** Remembered in this tab only, so the cart is cleared just for the order it created. */
export function rememberPendingOrder(orderId: string) {
  try {
    window.sessionStorage.setItem(key, orderNumberOf(orderId));
  } catch {
    // Storage may be unavailable; the cart then stays as it was.
  }
}

export function takePendingOrder(orderNumber: string): boolean {
  try {
    if (window.sessionStorage.getItem(key) !== orderNumber) return false;
    window.sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
