import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { apiFetch, isAbortError, resolveDevTenantSlug, setDevTenantSlug } from '../../core/apiClient';

export interface AdminTenantOption {
  slug: string;
  label: string;
}

export const ADMIN_TENANT_OPTIONS: AdminTenantOption[] = [
  { slug: 'fitnessqueenmx', label: 'Fitness Queen MX' },
  { slug: 'probiosaludable', label: 'ProBioSaludable' },
  { slug: 'partnerco', label: 'Partner.Co' },
  { slug: 'luna', label: 'Luna' },
];

interface AdminTenantContextValue {
  tenantSlug: string;
  setTenantSlug: (slug: string) => void;
  tenants: AdminTenantOption[];
  domainLocked: boolean;
  tenantReady: boolean;
  applyDomainContext: (ctx: {
    domainLocked?: boolean;
    tenantSlug?: string;
    availableTenants?: AdminTenantOption[];
  }) => void;
}

const AdminTenantContext = createContext<AdminTenantContextValue | null>(null);

export function AdminTenantProvider({ children }: { children: ReactNode }) {
  const [tenantSlug, setTenantSlugState] = useState<string>(() => {
    const resolved = resolveDevTenantSlug();
    return resolved || 'fitnessqueenmx';
  });
  const [tenants, setTenants] = useState<AdminTenantOption[]>(ADMIN_TENANT_OPTIONS);
  const [domainLocked, setDomainLocked] = useState(false);
  const [tenantReady, setTenantReady] = useState(false);

  // Sincronizar con el dominio real antes de lanzar peticiones /api/admin/*
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<{
      domainLocked?: boolean;
      tenant?: { slug: string; name: string } | null;
    }>('/tenant', { signal: controller.signal })
      .then((res) => {
        if (res.domainLocked && res.tenant?.slug) {
          const lockedSlug = res.tenant.slug.trim().toLowerCase();
          setDomainLocked(true);
          setDevTenantSlug(lockedSlug);
          setTenantSlugState(lockedSlug);
          setTenants([{ slug: lockedSlug, label: res.tenant.name || lockedSlug }]);
        } else if (res.tenant?.slug && !resolveDevTenantSlug()) {
          const slug = res.tenant.slug.trim().toLowerCase();
          setTenantSlugState(slug);
        }
        setTenantReady(true);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setTenantReady(true);
      });

    return () => controller.abort();
  }, []);

  const applyDomainContext = useCallback(
    (ctx: {
      domainLocked?: boolean;
      tenantSlug?: string;
      availableTenants?: AdminTenantOption[];
    }) => {
      if (ctx.domainLocked) {
        setDomainLocked(true);
      }
      if (ctx.tenantSlug) {
        const clean = ctx.tenantSlug.trim().toLowerCase();
        setDevTenantSlug(clean);
        setTenantSlugState(clean);
      }
      if (Array.isArray(ctx.availableTenants) && ctx.availableTenants.length > 0) {
        setTenants(ctx.availableTenants);
      }
    },
    []
  );

  const setTenantSlug = useCallback(
    (nextSlug: string) => {
      // Si el dominio está bloqueado a una tienda (custom_domain), ignorar cualquier cambio
      if (domainLocked) return;
      const clean = nextSlug.trim().toLowerCase();
      if (!clean) return;
      setDevTenantSlug(clean);
      setTenantSlugState(clean);
    },
    [domainLocked]
  );

  return (
    <AdminTenantContext.Provider
      value={{
        tenantSlug,
        setTenantSlug,
        tenants,
        domainLocked,
        tenantReady,
        applyDomainContext,
      }}
    >
      {children}
    </AdminTenantContext.Provider>
  );
}

export function useAdminTenant(): AdminTenantContextValue {
  const ctx = useContext(AdminTenantContext);
  if (!ctx) {
    throw new Error('useAdminTenant debe usarse dentro de AdminTenantProvider');
  }
  return ctx;
}
