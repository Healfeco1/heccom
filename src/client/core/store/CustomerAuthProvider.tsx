import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { PublicCustomer } from '@shared/types/index';
import {
  apiFetch,
  getCustomerAuthToken,
  isAbortError,
  setCustomerAuthToken,
  setLastStorefrontEmail,
} from '../apiClient';
import { useTenant } from './index';

interface CustomerAuthContextValue {
  customer: PublicCustomer | null;
  loading: boolean;
  isAuthenticated: boolean;
  disabledNotice: string | null;
  clearDisabledNotice: () => void;
  setSession: (token: string, customer: PublicCustomer) => void;
  setCustomer: (customer: PublicCustomer | null) => void;
  refreshCustomer: () => Promise<void>;
  logout: () => void;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue>({
  customer: null,
  loading: false,
  isAuthenticated: false,
  disabledNotice: null,
  clearDisabledNotice: () => undefined,
  setSession: () => undefined,
  setCustomer: () => undefined,
  refreshCustomer: async () => undefined,
  logout: () => undefined,
});

export function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const { tenant } = useTenant();
  const [customer, setCustomer] = useState<PublicCustomer | null>(null);
  const [loading, setLoading] = useState(true);
  const [disabledNotice, setDisabledNotice] = useState<string | null>(null);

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
      setLastStorefrontEmail(res.customer.email);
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
        setLastStorefrontEmail(res.customer.email);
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

  // Cierre automático inmediato si un administrador deshabilita la cuenta mientras está logueado
  useEffect(() => {
    const handleDisabled = (evt: Event) => {
      const detail = (evt as CustomEvent<{ scope?: string; message?: string }>).detail;
      if (detail?.scope === 'sf') {
        setCustomerAuthToken(null, tenantSlug);
        setCustomer(null);
        setDisabledNotice(
          detail.message ||
            'Tu cuenta se encuentra deshabilitada. Por favor, ponte en contacto con el administrador de la página.'
        );
      }
    };
    window.addEventListener('heccom:account-disabled', handleDisabled);
    return () => window.removeEventListener('heccom:account-disabled', handleDisabled);
  }, [tenantSlug]);

  const setSession = useCallback(
    (token: string, nextCustomer: PublicCustomer) => {
      setCustomerAuthToken(token, tenantSlug);
      setLastStorefrontEmail(nextCustomer.email);
      setCustomer(nextCustomer);
      setDisabledNotice(null);
      setLoading(false);
    },
    [tenantSlug]
  );

  const logout = useCallback(() => {
    apiFetch('/storefront/auth/logout', { method: 'POST' }).catch(() => undefined);
    setCustomerAuthToken(null, tenantSlug);
    setCustomer(null);
  }, [tenantSlug]);

  const clearDisabledNotice = useCallback(() => setDisabledNotice(null), []);

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        loading,
        isAuthenticated: Boolean(customer),
        disabledNotice,
        clearDisabledNotice,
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
