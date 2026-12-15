const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
const DEV_TENANT_KEY = 'heccom.devTenant';
const CART_SESSION_PREFIX = 'heccom_cart_session_';
const CUSTOMER_TOKEN_PREFIX = 'heccom_customer_token_';
const ADMIN_TOKEN_KEY = 'heccom_bm_auth_token';
const SF_LAST_EMAIL_KEY = 'heccom_sf_last_email';
const DEFAULT_LOCAL_TENANT =
  import.meta.env.VITE_DEFAULT_TENANT?.trim().toLowerCase() || 'probiosaludable';

// Deduplicación de GET públicos en vuelo + micro-caché de 15s (evita doble fetch en StrictMode y waterfalls)
const PUBLIC_GET_CACHE_TTL_MS = 15_000;
const publicGetCache = new Map<string, { data: unknown; expiresAt: number }>();
const inFlightPublicGets = new Map<string, Promise<unknown>>();

function isCacheablePublicPath(normalizedPath: string): boolean {
  return (
    normalizedPath === '/tenant' ||
    normalizedPath.startsWith('/search/') ||
    normalizedPath.startsWith('/product/') ||
    normalizedPath === '/reviews'
  );
}

export function invalidatePublicApiCache(): void {
  publicGetCache.clear();
}

export function prefetchPublicGet(path: string): void {
  if (typeof window === 'undefined') return;
  void apiFetch(path, { method: 'GET' }).catch(() => undefined);
}

function isLocalOrSharedHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.vercel.app')
  );
}

/**
 * En desarrollo (localhost) o despliegues compartidos (*.vercel.app), el tenant se toma
 * de `*.localhost` o de `?tenant=` y se recuerda en sessionStorage para que persista al
 * navegar o recargar (F5) en cualquier ruta.
 */
export function resolveDevTenantSlug(): string | null {
  if (typeof window === 'undefined') return null;

  const { hostname, search } = window.location;
  if (!isLocalOrSharedHostname(hostname)) return null;

  if (hostname.endsWith('.localhost')) {
    const slug = hostname.slice(0, -'.localhost'.length).toLowerCase();
    window.sessionStorage.setItem(DEV_TENANT_KEY, slug);
    return slug;
  }

  const fromUrl = new URLSearchParams(search).get('tenant')?.trim().toLowerCase();
  if (fromUrl) {
    window.sessionStorage.setItem(DEV_TENANT_KEY, fromUrl);
    return fromUrl;
  }

  const stored = window.sessionStorage.getItem(DEV_TENANT_KEY)?.trim().toLowerCase();
  return stored || DEFAULT_LOCAL_TENANT;
}

export function setDevTenantSlug(slug: string): void {
  if (typeof window === 'undefined') return;
  const clean = slug.trim().toLowerCase();
  if (!clean) return;
  window.sessionStorage.setItem(DEV_TENANT_KEY, clean);
}

/**
 * Reutiliza siempre el mismo `x-cart-session` por tenant (`heccom_cart_session_${tenantSlug}`).
 * Solo genera uno nuevo si no existe en localStorage.
 */
export function getCartSessionToken(explicitTenantSlug?: string): string | null {
  if (typeof window === 'undefined') return null;

  const tenantScope =
    explicitTenantSlug?.trim().toLowerCase() ||
    resolveDevTenantSlug() ||
    window.location.hostname.toLowerCase() ||
    'default';

  const key = `${CART_SESSION_PREFIX}${tenantScope}`;
  let token = window.localStorage.getItem(key);
  if (!token) {
    token =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `guest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, token);
  }
  return token;
}

export function resetCartSessionToken(explicitTenantSlug?: string): string | null {
  if (typeof window === 'undefined') return null;
  const tenantScope =
    explicitTenantSlug?.trim().toLowerCase() ||
    resolveDevTenantSlug() ||
    window.location.hostname.toLowerCase() ||
    'default';
  const key = `${CART_SESSION_PREFIX}${tenantScope}`;
  const nextToken =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `guest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(key, nextToken);
  return nextToken;
}

export function getCustomerAuthToken(explicitTenantSlug?: string): string | null {
  if (typeof window === 'undefined') return null;
  const tenantScope =
    explicitTenantSlug?.trim().toLowerCase() ||
    resolveDevTenantSlug() ||
    window.location.hostname.toLowerCase() ||
    'default';
  const direct = window.localStorage.getItem(`${CUSTOMER_TOKEN_PREFIX}${tenantScope}`);
  if (direct) return direct;
  const hostFallback = window.localStorage.getItem(
    `${CUSTOMER_TOKEN_PREFIX}${window.location.hostname.toLowerCase()}`
  );
  return hostFallback;
}

export function setCustomerAuthToken(token: string | null, explicitTenantSlug?: string): void {
  if (typeof window === 'undefined') return;
  const tenantScope =
    explicitTenantSlug?.trim().toLowerCase() ||
    resolveDevTenantSlug() ||
    window.location.hostname.toLowerCase() ||
    'default';
  const key = `${CUSTOMER_TOKEN_PREFIX}${tenantScope}`;
  const hostKey = `${CUSTOMER_TOKEN_PREFIX}${window.location.hostname.toLowerCase()}`;
  if (token) {
    window.localStorage.setItem(key, token);
    if (hostKey !== key && !isLocalOrSharedHostname(window.location.hostname)) {
      window.localStorage.setItem(hostKey, token);
    }
  } else {
    window.localStorage.removeItem(key);
    if (hostKey !== key && !isLocalOrSharedHostname(window.location.hostname)) {
      window.localStorage.removeItem(hostKey);
    }
  }
}

export function getAdminAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) window.sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
  else window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
}

export function getLastStorefrontEmail(): string | null {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem(SF_LAST_EMAIL_KEY);
}

export function setLastStorefrontEmail(email: string | null): void {
  if (typeof window === 'undefined') return;
  if (email) window.sessionStorage.setItem(SF_LAST_EMAIL_KEY, email.trim().toLowerCase());
  else window.sessionStorage.removeItem(SF_LAST_EMAIL_KEY);
}

export type QueryParams = URLSearchParams | Record<string, string | number | undefined | null>;

function toQueryString(params?: QueryParams): string {
  if (!params) return '';
  const search =
    params instanceof URLSearchParams
      ? params
      : new URLSearchParams(
          Object.entries(params)
            .filter(([, v]) => v !== undefined && v !== null && v !== '')
            .map(([k, v]) => [k, String(v)])
        );
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit & { params?: QueryParams } = {}
): Promise<T> {
  const { params, ...fetchInit } = init;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE}${normalizedPath}${toQueryString(params)}`;
  const headers = new Headers(fetchInit.headers);

  if (!headers.has('Content-Type') && fetchInit.body && !(fetchInit.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const devTenant = resolveDevTenantSlug();
  if (devTenant && !headers.has('x-tenant-slug')) {
    headers.set('x-tenant-slug', devTenant);
  }

  const cartSession = getCartSessionToken(devTenant ?? undefined);
  if (cartSession && !headers.has('x-cart-session')) {
    headers.set('x-cart-session', cartSession);
  }

  const isAdminPath = normalizedPath.startsWith('/admin');

  if (!isAdminPath) {
    const customerToken = getCustomerAuthToken(devTenant ?? undefined);
    if (customerToken) {
      if (!headers.has('x-customer-token')) {
        headers.set('x-customer-token', customerToken);
      }
      if (!headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${customerToken}`);
      }
    }
  } else {
    const adminToken = getAdminAuthToken();
    if (adminToken) {
      if (!headers.has('x-admin-token')) {
        headers.set('x-admin-token', adminToken);
      }
      if (!headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${adminToken}`);
      }
    }
  }

  const method = (fetchInit.method ?? 'GET').toUpperCase();
  const isCacheableGet = method === 'GET' && isCacheablePublicPath(normalizedPath);
  const publicCacheKey = isCacheableGet
    ? `${headers.get('x-tenant-slug') ?? ''}|${url}`
    : null;

  if (publicCacheKey) {
    const cached = publicGetCache.get(publicCacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    const inFlight = inFlightPublicGets.get(publicCacheKey);
    if (inFlight) {
      return (await inFlight) as T;
    }
  }

  const executeFetch = async (): Promise<T> => {
    const response = await fetch(url, {
      ...fetchInit,
      // No cancelar una petición deduplicada compartida por otro consumidor
      signal: publicCacheKey ? undefined : fetchInit.signal,
      credentials: 'include',
      headers,
    });

    if (!response.ok) {
      const errorPayload = await response.json().catch(() => null);
      const code: string | undefined = errorPayload?.error?.code;
      const message = errorPayload?.error?.message || `Error HTTP ${response.status}`;

      if (typeof window !== 'undefined') {
        if (response.status === 403 && code === 'ACCOUNT_DISABLED') {
          window.dispatchEvent(
            new CustomEvent('heccom:account-disabled', {
              detail: { scope: isAdminPath ? 'bm' : 'sf', message },
            })
          );
        } else if (
          isAdminPath &&
          response.status === 401 &&
          !normalizedPath.startsWith('/admin/auth/login') &&
          !normalizedPath.startsWith('/admin/login')
        ) {
          setAdminAuthToken(null);
          window.dispatchEvent(new CustomEvent('heccom:admin-unauthorized'));
        }
      }

      const error = new Error(message) as Error & { status?: number; code?: string };
      error.status = response.status;
      error.code = code;
      throw error;
    }

    const parsed = (await response.json()) as T;
    if (publicCacheKey) {
      publicGetCache.set(publicCacheKey, {
        data: parsed,
        expiresAt: Date.now() + PUBLIC_GET_CACHE_TTL_MS,
      });
    }
    return parsed;
  };

  if (publicCacheKey) {
    const promise = executeFetch().finally(() => {
      inFlightPublicGets.delete(publicCacheKey);
    });
    inFlightPublicGets.set(publicCacheKey, promise);
    return (await promise) as T;
  }

  return executeFetch();
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}
