import React, { createContext, useCallback, useContext, useState, useEffect, useRef } from 'react';
import { useInventory } from '@/hooks/use-inventory';

type CartItem = {
  id: string;
  quantity: number;
};

type ShopContextType = {
  cart: CartItem[];
  wishlist: string[];
  addToCart: (id: string) => void;
  removeFromCart: (id: string) => void;
  updateQuantity: (id: string, quantity: number) => void;
  canIncreaseQuantity: (id: string) => boolean;
  quantityIsAllowed: (id: string) => boolean;
  isCheckingQuantity: (id: string) => boolean;
  /** The cart already holds everything available for this product. */
  isAtLimit: (id: string) => boolean;
  isUnavailable: (id: string) => boolean;
  /** Lines reduced because stock changed since they were added. */
  reducedItems: { id: string; quantity: number }[];
  /** Re-checks the whole cart; false means it was changed or cannot be ordered. */
  revalidateCart: () => Promise<boolean>;
  toggleWishlist: (id: string) => void;
  clearCart: () => void;
};

const ShopContext = createContext<ShopContextType | undefined>(undefined);

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const { checkQuantity } = useInventory();
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('altamo_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('altamo_wishlist');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [stockChecks, setStockChecks] = useState<Record<string, { allowed: boolean; canIncrease: boolean; known: boolean }>>({});
  const [reducedItems, setReducedItems] = useState<{ id: string; quantity: number }[]>([]);
  const [checkingIds, setCheckingIds] = useState<string[]>([]);
  const pendingIds = useRef(new Set<string>());
  const cartRef = useRef(cart);
  cartRef.current = cart;
  const checkRun = useRef(0);

  const otherLines = (lines: CartItem[], id: string) =>
    lines.filter(item => item.id !== id).map(item => ({ productId: item.id, quantity: item.quantity }));

  const revalidateCart = useCallback(async function check(): Promise<boolean> {
    const run = ++checkRun.current;
    const snapshot = cartRef.current;
    const accepted: CartItem[] = [];
    const reduced: { id: string; quantity: number }[] = [];
    const checks: Record<string, { allowed: boolean; canIncrease: boolean; known: boolean }> = {};
    // Line by line, so kits and single pieces cannot claim the same unit twice.
    for (const item of snapshot) {
      try {
        const others = accepted.map(line => ({ productId: line.id, quantity: line.quantity }));
        const result = await checkQuantity(item.id, item.quantity, others);
        const max = result.allowed ? item.quantity : Math.max(0, result.maxQuantity ?? 0);
        const quantity = max > 0 ? Math.min(item.quantity, max) : item.quantity;
        if (quantity < item.quantity) reduced.push({ id: item.id, quantity });
        checks[item.id] = { allowed: max > 0, canIncrease: false, known: true };
        if (max > 0) accepted.push({ id: item.id, quantity });
      } catch {
        checks[item.id] = { allowed: false, canIncrease: false, known: false };
      }
    }
    await Promise.all(accepted.map(async item => {
      try {
        checks[item.id].canIncrease =
          (await checkQuantity(item.id, item.quantity + 1, otherLines(accepted, item.id))).allowed;
      } catch {
        checks[item.id].known = false;
      }
    }));
    // A newer check or a cart edit supersedes this one.
    if (cartRef.current !== snapshot) return false;
    if (run !== checkRun.current) return check();
    setStockChecks(checks);
    if (reduced.length > 0) {
      setReducedItems(reduced);
      setCart(snapshot.map(item => reduced.find(line => line.id === item.id) ?? item));
    }
    return reduced.length === 0 && snapshot.every(item => checks[item.id]?.allowed);
  }, [checkQuantity]);

  useEffect(() => {
    void revalidateCart();
  }, [cart, revalidateCart]);

  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState === 'visible') void revalidateCart();
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [revalidateCart]);

  useEffect(() => {
    localStorage.setItem('altamo_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('altamo_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  const addToCart = async (id: string) => {
    if (pendingIds.current.has(id)) return;
    pendingIds.current.add(id);
    setCheckingIds(prev => [...new Set([...prev, id])]);
    try {
      const quantity = (cart.find(item => item.id === id)?.quantity ?? 0) + 1;
      if (!(await checkQuantity(id, quantity, otherLines(cartRef.current, id))).allowed) {
        void revalidateCart();
        return;
      }
      setCart(prev => {
        const existing = prev.find(item => item.id === id);
        if (existing) {
          return prev.map(item => item.id === id ? { ...item, quantity: item.quantity + 1 } : item);
        }
        return [...prev, { id, quantity: 1 }];
      });
    } catch {
      return;
    } finally {
      pendingIds.current.delete(id);
      setCheckingIds(prev => prev.filter(itemId => itemId !== id));
    }
  };

  const removeFromCart = (id: string) => {
    setCart(prev => prev.filter(item => item.id !== id));
  };

  const updateQuantity = async (id: string, quantity: number) => {
    if (quantity < 1) return;
    setReducedItems([]);
    const currentQuantity = cart.find(item => item.id === id)?.quantity ?? 0;
    if (quantity <= currentQuantity) {
      setCart(prev => prev.map(item => item.id === id ? { ...item, quantity } : item));
      return;
    }
    if (pendingIds.current.has(id)) return;
    pendingIds.current.add(id);
    setCheckingIds(prev => [...new Set([...prev, id])]);
    try {
      if (!(await checkQuantity(id, quantity, otherLines(cartRef.current, id))).allowed) {
        void revalidateCart();
        return;
      }
      setCart(prev => prev.map(item => item.id === id ? { ...item, quantity } : item));
    } catch {
      return;
    } finally {
      pendingIds.current.delete(id);
      setCheckingIds(prev => prev.filter(itemId => itemId !== id));
    }
  };

  const toggleWishlist = (id: string) => {
    setWishlist(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const clearCart = () => {
    setCart([]);
  };

  return (
    <ShopContext.Provider value={{
      cart,
      wishlist,
      addToCart,
      removeFromCart,
      updateQuantity,
      canIncreaseQuantity: id => stockChecks[id]?.canIncrease === true,
      quantityIsAllowed: id => stockChecks[id]?.allowed === true,
      isCheckingQuantity: id => checkingIds.includes(id),
      isAtLimit: id => cart.some(item => item.id === id)
        && stockChecks[id]?.known === true && !stockChecks[id].canIncrease,
      isUnavailable: id => stockChecks[id]?.known === true && !stockChecks[id].allowed,
      reducedItems,
      revalidateCart,
      toggleWishlist,
      clearCart,
    }}>
      {children}
    </ShopContext.Provider>
  );
}

export function useShop() {
  const context = useContext(ShopContext);
  if (context === undefined) {
    throw new Error('useShop must be used within a ShopProvider');
  }
  return context;
}
