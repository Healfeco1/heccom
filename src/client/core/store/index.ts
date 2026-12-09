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
