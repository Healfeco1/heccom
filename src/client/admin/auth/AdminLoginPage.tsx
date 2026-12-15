import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { AdminSessionUser } from '@shared/types/index';
import { apiFetch, getLastStorefrontEmail, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';
import { useAdminAuth } from './AdminAuthContext';

function formatTimeoutDuration(minutes: number): string {
  if (minutes >= 60 && minutes % 60 === 0) {
    const hrs = minutes / 60;
    return `${hrs} hora${hrs === 1 ? '' : 's'}`;
  }
  return `${minutes} minutos`;
}

function resolveSafeAdminTarget(candidate: string | null | undefined): string {
  if (!candidate) return '/admin';
  const trimmed = candidate.trim();
  if (
    trimmed.startsWith('/admin') &&
    !trimmed.startsWith('/admin/login') &&
    !trimmed.startsWith('//')
  ) {
    return trimmed;
  }
  return '/admin';
}

export function AdminLoginPage() {
  const { tenantSlug } = useAdminTenant();
  const { isAuthenticated, loading: authLoading, authNotice, clearAuthNotice, setAdminSession } =
    useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const fromState = (location.state as { from?: string } | null)?.from;
  const fromQuery = searchParams.get('redirect');
  const targetPath = resolveSafeAdminTarget(fromState || fromQuery);

  const sfEmail = getLastStorefrontEmail();
  const [email, setEmail] = useState(sfEmail || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState<number>(240);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<{ tenant?: { bmSessionTimeoutMinutes?: number } | null }>('/tenant', {
      headers: { 'x-tenant-slug': tenantSlug },
      signal: controller.signal,
    })
      .then((res) => {
        const mins = res.tenant?.bmSessionTimeoutMinutes;
        if (typeof mins === 'number' && Number.isFinite(mins) && mins >= 15) {
          setSessionTimeoutMinutes(mins);
        }
      })
      .catch((err) => {
        if (!isAbortError(err)) {
          // Mantener default 240 min
        }
      });
    return () => controller.abort();
  }, [tenantSlug]);

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      navigate(targetPath, { replace: true });
    }
  }, [authLoading, isAuthenticated, navigate, targetPath]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    clearAuthNotice();
    setSubmitting(true);

    try {
      const res = await apiFetch<{
        token: string;
        user: AdminSessionUser;
        domainLocked?: boolean;
        availableTenants?: Array<{ slug: string; label: string }>;
      }>('/admin/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-slug': tenantSlug,
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      setAdminSession(res.token, res.user, {
        domainLocked: res.domainLocked,
        availableTenants: res.availableTenants,
      });
      navigate(targetPath, { replace: true });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'No se pudo iniciar sesión en el Business Manager.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-8 text-sm text-neutral-500 dark:bg-neutral-950 dark:text-neutral-400">
        Verificando sesión de Business Manager...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-neutral-50 px-4 py-12 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-7 shadow-xl dark:border-white/10 dark:bg-neutral-900">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-base font-extrabold text-white">
            H
          </span>
          <div>
            <h1 className="text-lg font-bold leading-tight text-neutral-900 dark:text-neutral-100">
              Heccom Business Manager
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Tienda activa: <span className="font-mono font-semibold">{tenantSlug}</span>
            </p>
          </div>
        </div>

        <p className="mt-4 text-xs text-neutral-600 dark:text-neutral-400">
          Inicia sesión con tus mismas credenciales de tienda para abrir una sesión segura de
          Business Manager (expira tras {formatTimeoutDuration(sessionTimeoutMinutes)} de
          inactividad).
        </p>

        {authNotice && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
          >
            {authNotice}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="bm-email"
              className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
            >
              Correo electrónico
            </label>
            <input
              id="bm-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@tienda.mx"
              className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-sky-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
            />
          </div>

          <div>
            <label
              htmlFor="bm-password"
              className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
            >
              Contraseña
            </label>
            <div className="relative mt-1.5">
              <input
                id="bm-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-neutral-300 bg-white py-2 pr-16 pl-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-sky-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-xs font-medium text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
              >
                {showPassword ? 'Ocultar' : 'Ver'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Verificando acceso...' : 'Entrar al Business Manager'}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between border-t border-neutral-200 pt-4 text-xs text-neutral-500 dark:border-white/10 dark:text-neutral-400">
          <Link
            to={`/?tenant=${encodeURIComponent(tenantSlug)}`}
            className="font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            ← Volver a la tienda
          </Link>
          <span>Sesión BM independiente</span>
        </div>
      </div>
    </div>
  );
}

export default AdminLoginPage;
