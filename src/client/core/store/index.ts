import { createContext, useContext } from 'react';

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
// Tenant público (branding) resuelto desde GET /api/tenant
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
  currency: string;
  locale: string;
  plpPageSize: number;
  whatsappPhone: string | null;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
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
