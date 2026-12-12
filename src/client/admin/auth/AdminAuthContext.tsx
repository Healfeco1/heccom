import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { AdminSessionUser } from '@shared/types/index';
import {
  apiFetch,
  isAbortError,
  setAdminAuthToken,
  setDevTenantSlug,
} from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface AdminAuthContextValue {
  adminUser: AdminSessionUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  authNotice: string | null;
  clearAuthNotice: () => void;
  setAdminSession: (token: string, user: AdminSessionUser) => void;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const { tenantSlug, setTenantSlug } = useAdminTenant();
  const [adminUser, setAdminUser] = useState<AdminSessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    apiFetch<{ user: AdminSessionUser }>('/admin/auth/me', {
      headers: { 'x-tenant-slug': tenantSlug },
      signal: controller.signal,
    })
      .then((res) => {
        setAdminUser(res.user);
        if (res.user.role === 'store_admin' && res.user.tenantSlug !== tenantSlug) {
          setDevTenantSlug(res.user.tenantSlug);
          setTenantSlug(res.user.tenantSlug);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setAdminAuthToken(null);
        setAdminUser(null);
        setLoading(false);
      });

    return () => controller.abort();
  }, [tenantSlug, setTenantSlug]);

  // Escuchar expulsión automática por cuenta deshabilitada o sesión expirada
  useEffect(() => {
    const handleDisabled = (evt: Event) => {
      const detail = (evt as CustomEvent<{ scope?: string; message?: string }>).detail;
      if (detail?.scope === 'bm') {
        setAdminAuthToken(null);
        setAdminUser(null);
        setAuthNotice(
          detail.message ||
            'Tu cuenta se encuentra deshabilitada. Por favor, ponte en contacto con el administrador de la página.'
        );
      }
    };

    const handleUnauthorized = () => {
      setAdminAuthToken(null);
      setAdminUser(null);
    };

    window.addEventListener('heccom:account-disabled', handleDisabled);
    window.addEventListener('heccom:admin-unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('heccom:account-disabled', handleDisabled);
      window.removeEventListener('heccom:admin-unauthorized', handleUnauthorized);
    };
  }, []);

  const setAdminSession = useCallback(
    (token: string, user: AdminSessionUser) => {
      setAdminAuthToken(token);
      setAdminUser(user);
      setAuthNotice(null);
      if (user.role === 'store_admin' && user.tenantSlug) {
        setDevTenantSlug(user.tenantSlug);
        setTenantSlug(user.tenantSlug);
      }
      setLoading(false);
    },
    [setTenantSlug]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/admin/auth/logout', {
        method: 'POST',
        headers: { 'x-tenant-slug': tenantSlug },
      });
    } catch {
      // Ignorar errores de red al cerrar sesión
    } finally {
      setAdminAuthToken(null);
      setAdminUser(null);
    }
  }, [tenantSlug]);

  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);

  return (
    <AdminAuthContext.Provider
      value={{
        adminUser,
        loading,
        isAuthenticated: Boolean(adminUser),
        authNotice,
        clearAuthNotice,
        setAdminSession,
        logout,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth debe usarse dentro de AdminAuthProvider');
  }
  return ctx;
}
