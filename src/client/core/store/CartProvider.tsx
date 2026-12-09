import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { MiniCartViewModel } from '@shared/types/index';
import { apiFetch, isAbortError } from '../apiClient';
import { CartContext } from './index';

export function CartProvider({ children }: { children: ReactNode }) {
  const [itemCount, setItemCount] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const [miniCartOpen, setMiniCartOpen] = useState(false);
  const [miniCartMounted, setMiniCartMounted] = useState(false);

  const refreshCartCount = useCallback(async () => {
    try {
      const { miniCart } = await apiFetch<{ miniCart: MiniCartViewModel }>('/cart/minicart');
      setItemCount(miniCart.itemCount);
      setRefreshTick((t) => t + 1);
    } catch (error) {
      if (!isAbortError(error)) {
        // Silencioso en la carga inicial si el tenant aún no resuelve
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<{ miniCart: MiniCartViewModel }>('/cart/minicart', {
      signal: controller.signal,
    })
      .then(({ miniCart }) => {
        setItemCount(miniCart.itemCount);
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, []);

  const openMiniCart = useCallback(() => {
    setMiniCartMounted(true);
    setMiniCartOpen(true);
    setRefreshTick((t) => t + 1);
  }, []);

  const closeMiniCart = useCallback(() => {
    setMiniCartOpen(false);
  }, []);

  const syncCartCount = useCallback((count: number) => {
    setItemCount(Math.max(0, count));
    setRefreshTick((t) => t + 1);
  }, []);

  return (
    <CartContext.Provider
      value={{
        itemCount,
        refreshTick,
        miniCartOpen,
        miniCartMounted,
        openMiniCart,
        closeMiniCart,
        syncCartCount,
        refreshCartCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
