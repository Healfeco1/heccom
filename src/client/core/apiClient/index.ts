const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

function getLocalDevTenantSlug(): string | null {
  if (typeof window === 'undefined') return null;

  const { hostname, search } = window.location;
  const isLocal =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.localhost');

  if (!isLocal) return null;

  const params = new URLSearchParams(search);
  return params.get('tenant') || 'demo';
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE}${normalizedPath}`;
  const headers = new Headers(init.headers);

  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const devTenant = getLocalDevTenantSlug();
  if (devTenant && !headers.has('x-tenant-slug')) {
    headers.set('x-tenant-slug', devTenant);
  }

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (!response.ok) {
    const errorPayload = await response.json().catch(() => null);
    const message =
      errorPayload?.error?.message || `Error HTTP ${response.status}`;
    throw new Error(message);
  }

  return (await response.json()) as T;
}
