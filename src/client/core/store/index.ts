import { createContext, useContext } from 'react';
import type {
  PromoBanner,
  TenantPaymentMethodsConfig,
  TenantStoreAddress,
} from '@shared/types/index';

export interface AppStoreState {
  miniCartCount: number;
  tenantName: string;
}

export const defaultAppStoreState: AppStoreState = {
  miniCartCount: 0,
  tenantName: 'Heccom Storefront',
};

export const AppStoreContext = createContext<AppStoreState>(defaultAppStoreState);

export function useAppStore(): AppStoreState {
  return useContext(AppStoreContext);
}

// ---------------------------------------------------------------------------
// Tenant público (branding y ajustes de entrega/pago) desde GET /api/tenant
// ---------------------------------------------------------------------------
export interface PublicTenant {
  id: string;
  slug: string;
  name: string;
  branding: {
    primaryColor?: string;
    accentColor?: string;
    tagline?: string | null;
    logoPath?: string | null;
  };
  faviconUrl: string | null;
  promoBanners: PromoBanner[];
  categories: Array<{ id: string; slug: string; name: string }>;
  currency: string;
  locale: string;
  plpPageSize: number;
  whatsappPhone: string | null;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  storeAddress: TenantStoreAddress;
  paymentMethods: TenantPaymentMethodsConfig;
}

export interface TenantState {
  status: 'loading' | 'ready' | 'error';
  tenant: PublicTenant | null;
  error: string | null;
}

export const TenantContext = createContext<TenantState>({
  status: 'loading',
  tenant: null,
  error: null,
});

export function useTenant(): TenantState {
  return useContext(TenantContext);
}

// ---------------------------------------------------------------------------
// Estado ligero del carrito (mantiene MiniCartDrawer aislado con React.lazy)
// ---------------------------------------------------------------------------
export interface CartContextValue {
  itemCount: number;
  refreshTick: number;
  miniCartOpen: boolean;
  miniCartMounted: boolean;
  openMiniCart: () => void;
  closeMiniCart: () => void;
  syncCartCount: (count: number) => void;
  refreshCartCount: () => Promise<void>;
}

export const CartContext = createContext<CartContextValue>({
  itemCount: 0,
  refreshTick: 0,
  miniCartOpen: false,
  miniCartMounted: false,
  openMiniCart: () => undefined,
  closeMiniCart: () => undefined,
  syncCartCount: () => undefined,
  refreshCartCount: async () => undefined,
});

export function useCart(): CartContextValue {
  return useContext(CartContext);
}
