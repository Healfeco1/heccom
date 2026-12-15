import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { CartViewModel, MiniCartViewModel } from '@shared/types/index';
import { apiFetch, isAbortError, resetCartSessionToken } from '../apiClient';
import { CartContext, useTenant, type CartToast } from './index';

const TOAST_DURATION_MS = 3500;

export function CartProvider({ children }: { children: ReactNode }) {
  const { status: tenantStatus, tenant } = useTenant();
  const [itemCount, setItemCount] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const [miniCartOpen, setMiniCartOpen] = useState(false);
  const [miniCartMounted, setMiniCartMounted] = useState(false);
  const [toast, setToast] = useState<CartToast | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const dismissCartToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showCartToast = useCallback(
    (productName?: string, message = 'Producto agregado al carrito') => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({
        id: Date.now(),
        message,
        productName,
      });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, TOAST_DURATION_MS);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const refreshCartCount = useCallback(async () => {
    try {
      const { miniCart } = await apiFetch<{ miniCart: MiniCartViewModel }>('/cart/minicart');
      setItemCount(miniCart.itemCount);
      setRefreshTick((t) => t + 1);
    } catch (error) {
      if (!isAbortError(error)) {
        // Silencioso en caso de error transitorio
      }
    }
  }, []);

  // Hidrata el carrito en cuanto el tenant queda resuelto (y al cambiar de tenant)
  useEffect(() => {
    if (tenantStatus !== 'ready' || !tenant?.slug) return;
    const controller = new AbortController();

    apiFetch<{ miniCart: MiniCartViewModel }>('/cart/minicart', {
      signal: controller.signal,
    })
      .then(({ miniCart }) => {
        setItemCount(miniCart.itemCount);
        setRefreshTick((t) => t + 1);
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [tenantStatus, tenant?.slug]);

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

  const resetCartAfterOrder = useCallback(() => {
    resetCartSessionToken(tenant?.slug);
    setMiniCartOpen(false);
    setItemCount(0);
    setRefreshTick((t) => t + 1);
  }, [tenant?.slug]);

  const removeItem = useCallback(async (productId: string) => {
    const response = await apiFetch<{ cart: CartViewModel; miniCart: MiniCartViewModel }>(
      '/cart/update',
      {
        method: 'PATCH',
        body: JSON.stringify({ productId, quantity: 0 }),
      }
    );
    setItemCount(response.miniCart.itemCount);
    setRefreshTick((t) => t + 1);
    return response;
  }, []);

  return (
    <CartContext.Provider
      value={{
        itemCount,
        refreshTick,
        miniCartOpen,
        miniCartMounted,
        toast,
        openMiniCart,
        closeMiniCart,
        showCartToast,
        dismissCartToast,
        syncCartCount,
        resetCartAfterOrder,
        refreshCartCount,
        removeItem,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
