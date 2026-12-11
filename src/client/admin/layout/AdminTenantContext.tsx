import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { resolveDevTenantSlug, setDevTenantSlug } from '../../core/apiClient';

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
}

const AdminTenantContext = createContext<AdminTenantContextValue | null>(null);

export function AdminTenantProvider({ children }: { children: ReactNode }) {
  const [tenantSlug, setTenantSlugState] = useState<string>(() => {
    const resolved = resolveDevTenantSlug();
    return resolved || 'fitnessqueenmx';
  });

  const setTenantSlug = useCallback((nextSlug: string) => {
    const clean = nextSlug.trim().toLowerCase();
    if (!clean) return;
    setDevTenantSlug(clean);
    setTenantSlugState(clean);
  }, []);

  return (
    <AdminTenantContext.Provider
      value={{
        tenantSlug,
        setTenantSlug,
        tenants: ADMIN_TENANT_OPTIONS,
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
