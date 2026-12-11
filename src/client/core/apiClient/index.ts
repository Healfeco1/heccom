const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
const DEV_TENANT_KEY = 'heccom.devTenant';
const CART_SESSION_PREFIX = 'heccom_cart_session_';
const CUSTOMER_TOKEN_PREFIX = 'heccom_customer_token_';
const DEFAULT_LOCAL_TENANT = 'probiosaludable';

function isLocalHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost');
}

/**
 * En desarrollo (localhost) el tenant se toma de `*.localhost` o de `?tenant=` y se recuerda
 * en sessionStorage para que persista al navegar o recargar (F5) en cualquier ruta.
 */
export function resolveDevTenantSlug(): string | null {
  if (typeof window === 'undefined') return null;

  const { hostname, search } = window.location;
  if (!isLocalHostname(hostname)) return null;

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

export function getCustomerAuthToken(explicitTenantSlug?: string): string | null {
  if (typeof window === 'undefined') return null;
  const tenantScope =
    explicitTenantSlug?.trim().toLowerCase() ||
    resolveDevTenantSlug() ||
    window.location.hostname.toLowerCase() ||
    'default';
  return window.localStorage.getItem(`${CUSTOMER_TOKEN_PREFIX}${tenantScope}`);
}

export function setCustomerAuthToken(token: string | null, explicitTenantSlug?: string): void {
  if (typeof window === 'undefined') return;
  const tenantScope =
    explicitTenantSlug?.trim().toLowerCase() ||
    resolveDevTenantSlug() ||
    window.location.hostname.toLowerCase() ||
    'default';
  const key = `${CUSTOMER_TOKEN_PREFIX}${tenantScope}`;
  if (token) window.localStorage.setItem(key, token);
  else window.localStorage.removeItem(key);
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

  const customerToken = getCustomerAuthToken(devTenant ?? undefined);
  if (customerToken && !headers.has('x-customer-token')) {
    headers.set('x-customer-token', customerToken);
  }

  const response = await fetch(url, { ...fetchInit, headers });

  if (!response.ok) {
    const errorPayload = await response.json().catch(() => null);
    const message = errorPayload?.error?.message || `Error HTTP ${response.status}`;
    const error = new Error(message) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }

  return (await response.json()) as T;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}
