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
import { useAdminTenant, type AdminTenantOption } from '../layout/AdminTenantContext';

interface AdminAuthContextValue {
  adminUser: AdminSessionUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  authNotice: string | null;
  clearAuthNotice: () => void;
  setAdminSession: (
    token: string,
    user: AdminSessionUser,
    meta?: { domainLocked?: boolean; availableTenants?: AdminTenantOption[] }
  ) => void;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const { tenantSlug, setTenantSlug, tenantReady, applyDomainContext } = useAdminTenant();
  const [adminUser, setAdminUser] = useState<AdminSessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantReady) return;
    const controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const verifySession = (attempt = 0) => {
      if (cancelled) return;
      if (attempt === 0) {
        setLoading((prev) => prev || !adminUser);
      }

      apiFetch<{
        user: AdminSessionUser;
        domainLocked?: boolean;
        availableTenants?: AdminTenantOption[];
      }>('/admin/auth/me', {
        headers: { 'x-tenant-slug': tenantSlug },
        signal: controller.signal,
      })
        .then((res) => {
          if (cancelled) return;
          setAdminUser(res.user);
          applyDomainContext({
            domainLocked: res.domainLocked,
            tenantSlug: res.domainLocked ? res.user.tenantSlug : undefined,
            availableTenants: res.availableTenants,
          });
          if (
            !res.domainLocked &&
            res.user.role !== 'super_admin' &&
            res.user.tenantSlug !== tenantSlug
          ) {
            setDevTenantSlug(res.user.tenantSlug);
            setTenantSlug(res.user.tenantSlug);
          }
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled || isAbortError(err)) return;
          const status =
            err && typeof err === 'object' && 'status' in err
              ? Number((err as { status?: unknown }).status)
              : undefined;

          // Solo cerrar sesión ante 401 explícito (o 403 de cuenta sin permisos BM)
          if (status === 401 || status === 403) {
            setAdminAuthToken(null);
            setAdminUser(null);
            setLoading(false);
            return;
          }

          // Errores transitorios de red o reinicios del servidor dev (502/503/504):
          // NO limpiar token ni expulsar al login; reintentar suavemente
          const isTransient = !status || status === 502 || status === 503 || status === 504;
          if (isTransient && attempt < 3) {
            retryTimer = setTimeout(() => verifySession(attempt + 1), 1200);
            return;
          }

          // Si agotó reintentos sin 401, no destruir el token en localStorage
          setLoading(false);
        });
    };

    verifySession(0);

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, tenantReady, setTenantSlug, applyDomainContext]);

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
    (
      token: string,
      user: AdminSessionUser,
      meta?: { domainLocked?: boolean; availableTenants?: AdminTenantOption[] }
    ) => {
      setAdminAuthToken(token);
      setAdminUser(user);
      setAuthNotice(null);
      applyDomainContext({
        domainLocked: meta?.domainLocked,
        tenantSlug: meta?.domainLocked || user.role !== 'super_admin' ? user.tenantSlug : undefined,
        availableTenants: meta?.availableTenants,
      });
      setLoading(false);
    },
    [applyDomainContext]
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
