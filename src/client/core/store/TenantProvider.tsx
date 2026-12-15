import { useEffect, useState, type ReactNode } from 'react';
import { apiFetch } from '../apiClient';
import { initTenantAnalytics } from '../analytics';
import { TenantContext, type PublicTenant, type TenantState } from './index';

function applyDynamicFavicon(faviconUrl: string | null | undefined): void {
  if (typeof document === 'undefined' || !faviconUrl) return;
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = faviconUrl;
}

export function TenantProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TenantState>({
    status: 'loading',
    tenant: null,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<{ tenant: PublicTenant | null }>('/tenant', { signal: controller.signal })
      .then(({ tenant }) => {
        if (!tenant) throw new Error('Tienda no encontrada');
        const pageTitle =
          tenant.branding.brandMode === 'personal' && tenant.branding.displayName
            ? tenant.branding.displayName
            : tenant.name;
        document.title = pageTitle;
        applyDynamicFavicon(tenant.faviconUrl);
        initTenantAnalytics(tenant.analytics);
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
