import { useEffect, useState, type ReactNode } from 'react';
import { apiFetch } from '../apiClient';
import { TenantContext, type PublicTenant, type TenantState } from './index';

export function TenantProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TenantState>({ status: 'loading', tenant: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<{ tenant: PublicTenant | null }>('/tenant', { signal: controller.signal })
      .then(({ tenant }) => {
        if (!tenant) throw new Error('Tienda no encontrada');
        document.title = tenant.name;
        setState({ status: 'ready', tenant, error: null });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setState({
          status: 'error',
          tenant: null,
          error: error instanceof Error ? error.message : 'No se pudo cargar la tienda',
        });
      });
    return () => controller.abort();
  }, []);

  return <TenantContext.Provider value={state}>{children}</TenantContext.Provider>;
}
