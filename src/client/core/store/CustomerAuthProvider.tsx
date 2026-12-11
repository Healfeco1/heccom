import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { PublicCustomer } from '@shared/types/index';
import {
  apiFetch,
  getCustomerAuthToken,
  isAbortError,
  setCustomerAuthToken,
} from '../apiClient';
import { useTenant } from './index';

interface CustomerAuthContextValue {
  customer: PublicCustomer | null;
  loading: boolean;
  isAuthenticated: boolean;
  setSession: (token: string, customer: PublicCustomer) => void;
  setCustomer: (customer: PublicCustomer | null) => void;
  refreshCustomer: () => Promise<void>;
  logout: () => void;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue>({
  customer: null,
  loading: false,
  isAuthenticated: false,
  setSession: () => undefined,
  setCustomer: () => undefined,
  refreshCustomer: async () => undefined,
  logout: () => undefined,
});

export function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const { tenant } = useTenant();
  const [customer, setCustomer] = useState<PublicCustomer | null>(null);
  const [loading, setLoading] = useState(true);

  const tenantSlug = tenant?.slug;

  const refreshCustomer = useCallback(async () => {
    if (!tenantSlug) return;
    const token = getCustomerAuthToken(tenantSlug);
    if (!token) {
      setCustomer(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch<{ customer: PublicCustomer }>('/storefront/account/me');
      setCustomer(res.customer);
    } catch {
      setCustomerAuthToken(null, tenantSlug);
      setCustomer(null);
    } finally {
      setLoading(false);
    }
  }, [tenantSlug]);

  useEffect(() => {
    if (!tenantSlug) return;
    const controller = new AbortController();
    const token = getCustomerAuthToken(tenantSlug);
    if (!token) {
      setCustomer(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    apiFetch<{ customer: PublicCustomer }>('/storefront/account/me', {
      signal: controller.signal,
    })
      .then((res) => {
        setCustomer(res.customer);
        setLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setCustomerAuthToken(null, tenantSlug);
        setCustomer(null);
        setLoading(false);
      });

    return () => controller.abort();
  }, [tenantSlug]);

  const setSession = useCallback(
    (token: string, nextCustomer: PublicCustomer) => {
      setCustomerAuthToken(token, tenantSlug);
      setCustomer(nextCustomer);
      setLoading(false);
    },
    [tenantSlug]
  );

  const logout = useCallback(() => {
    setCustomerAuthToken(null, tenantSlug);
    setCustomer(null);
  }, [tenantSlug]);

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        loading,
        isAuthenticated: Boolean(customer),
        setSession,
        setCustomer,
        refreshCustomer,
        logout,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth(): CustomerAuthContextValue {
  return useContext(CustomerAuthContext);
}
