import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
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
  const [stockChecks, setStockChecks] = useState<Record<string, { allowed: boolean; canIncrease: boolean }>>({});
  const [checkingIds, setCheckingIds] = useState<string[]>([]);
  const pendingIds = useRef(new Set<string>());

  useEffect(() => {
    let cancelled = false;
    if (cart.length === 0) {
      setStockChecks({});
      return;
    }
    void Promise.all(cart.map(async item => {
      try {
        const [allowed, canIncrease] = await Promise.all([
          checkQuantity(item.id, item.quantity),
          checkQuantity(item.id, item.quantity + 1),
        ]);
        return [item.id, { allowed, canIncrease }] as const;
      } catch {
        return [item.id, { allowed: false, canIncrease: false }] as const;
      }
    })).then(results => {
      if (!cancelled) setStockChecks(Object.fromEntries(results));
    });
    return () => {
      cancelled = true;
    };
  }, [cart, checkQuantity]);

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
      if (!await checkQuantity(id, quantity)) return;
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
    const currentQuantity = cart.find(item => item.id === id)?.quantity ?? 0;
    if (quantity <= currentQuantity) {
      setCart(prev => prev.map(item => item.id === id ? { ...item, quantity } : item));
      return;
    }
    if (pendingIds.current.has(id)) return;
    pendingIds.current.add(id);
    setCheckingIds(prev => [...new Set([...prev, id])]);
    try {
      if (!await checkQuantity(id, quantity)) return;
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
