import { createContext, useContext } from 'react';
import type {
  CartViewModel,
  MiniCartViewModel,
  PaymentMethodConfig,
  PromoBanner,
  ShippingMethodConfig,
  StorefrontFeatures,
  TenantBranding,
  TenantFooterConfig,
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
  branding: TenantBranding;
  logoUrl: string | null;
  logoDarkUrl?: string | null;
  faviconUrl: string | null;
  promoBanners: PromoBanner[];
  storefrontFeatures: StorefrontFeatures;
  minOrderQty: number;
  maxOrderQty: number;
  freeShippingMinCents?: number | null;
  analytics?: {
    metaPixelId?: string | null;
    ga4MeasurementId?: string | null;
  };
  footerConfig: TenantFooterConfig;
  categories: Array<{ id: string; slug: string; name: string }>;
  currency: string;
  locale: string;
  plpPageSize: number;
  whatsappPhone: string | null;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  shippingMethods?: ShippingMethodConfig[];
  paymentMethodItems?: PaymentMethodConfig[];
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
export interface CartToast {
  id: number;
  message: string;
  productName?: string;
}

export interface CartContextValue {
  itemCount: number;
  refreshTick: number;
  miniCartOpen: boolean;
  miniCartMounted: boolean;
  toast: CartToast | null;
  openMiniCart: () => void;
  closeMiniCart: () => void;
  showCartToast: (productName?: string, message?: string) => void;
  dismissCartToast: () => void;
  syncCartCount: (count: number) => void;
  resetCartAfterOrder: () => void;
  refreshCartCount: () => Promise<void>;
  removeItem: (
    productId: string
  ) => Promise<{ cart: CartViewModel; miniCart: MiniCartViewModel }>;
}

export const CartContext = createContext<CartContextValue>({
  itemCount: 0,
  refreshTick: 0,
  miniCartOpen: false,
  miniCartMounted: false,
  toast: null,
  openMiniCart: () => undefined,
  closeMiniCart: () => undefined,
  showCartToast: () => undefined,
  dismissCartToast: () => undefined,
  syncCartCount: () => undefined,
  resetCartAfterOrder: () => undefined,
  refreshCartCount: async () => undefined,
  removeItem: async () => {
    throw new Error('CartProvider no montado');
  },
});

export function useCart(): CartContextValue {
  return useContext(CartContext);
}
