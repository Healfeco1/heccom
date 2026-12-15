import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_FOOTER_CONFIG,
  DEFAULT_STOREFRONT_FEATURES,
  type ResolvedTenantContext,
  type Tenant,
  type TenantSettings,
} from '../../shared/types/index.js';
import { isMockDataMode } from '../db/runtimeMode.js';
import { getSeedTenantBySlug } from '../db/seedData.js';
import { getSupabaseAdminClient } from '../db/supabaseClient.js';
import { AppError } from './errorHandler.js';

declare global {
  namespace Express {
    interface Request {
      tenant?: Tenant;
      tenantId?: string;
      tenantSettings?: TenantSettings;
      domainLocked?: boolean;
      domainLockedTenant?: Tenant;
      serverTimings?: Record<string, number>;
    }
  }
}

const RESERVED_SUBDOMAINS = new Set(['www', 'api', 'app', 'admin', 'assets', 'cdn']);
const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  value: ResolvedTenantContext;
  expiresAt: number;
}

const tenantCache = new Map<string, CacheEntry>();
const negativeDomainCache = new Map<string, number>();

function buildDefaultTenantSettings(tenantId: string): TenantSettings {
  const now = new Date().toISOString();
  return {
    id: `settings-${tenantId}`,
    tenant_id: tenantId,
    plp_page_size: 12,
    currency: 'MXN',
    locale: 'es-MX',
    branding: {
      primaryColor: '#111827',
      accentColor: '#2563eb',
      logoPath: null,
      faviconPath: null,
      tagline: null,
    },
    favicon_url: null,
    promo_banners: [],
    storefront_features: { ...DEFAULT_STOREFRONT_FEATURES },
    min_order_qty: 1,
    max_order_qty: 10,
    footer_config: { ...DEFAULT_FOOTER_CONFIG },
    whatsapp_phone: null,
    notification_email: null,
    bank_details: {},
    store_address: {},
    delivery_enabled: true,
    pickup_enabled: true,
    payment_methods: {
      bank_transfer: true,
      cash_on_delivery: true,
      pay_in_store: true,
      stripe: false,
      mercadopago: false,
    },
    created_at: now,
    updated_at: now,
  };
}

function stripPort(hostHeader: string): string {
  return hostHeader.split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
}

function isLocalHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.endsWith('.localhost')
  );
}

function isSharedDeployHost(hostname: string): boolean {
  return hostname.endsWith('.vercel.app');
}

function sanitizeSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (!normalized || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export interface TenantResolutionDescriptor {
  slug?: string;
  customDomain?: string;
}

/**
 * Extrae el identificador de tenant desde el subdominio productivo (`tienda.heccom.mx`)
 * o desde `x-tenant-slug` / `?tenant=` en desarrollo local.
 */
export function extractTenantDescriptor(req: Request): TenantResolutionDescriptor | null {
  const baseDomain = (process.env.BASE_DOMAIN || 'heccom.mx').toLowerCase();
  const rawHost = req.header('x-forwarded-host') || req.header('host') || '';
  const hostname = stripPort(rawHost);
  const isDevEnv = process.env.NODE_ENV !== 'production';

  // 1. Subdominio *.localhost en desarrollo (ej. mitienda.localhost:5173)
  if (hostname.endsWith('.localhost')) {
    const sub = hostname.slice(0, -'.localhost'.length);
    const slug = sanitizeSlug(sub);
    if (slug && !RESERVED_SUBDOMAINS.has(slug)) {
      return { slug };
    }
  }

  // 2. Fallback explícito para localhost, despliegues compartidos (*.vercel.app) o desarrollo
  if (isLocalHost(hostname) || isSharedDeployHost(hostname) || isDevEnv) {
    const headerSlug = sanitizeSlug(req.header('x-tenant-slug'));
    if (headerSlug && !RESERVED_SUBDOMAINS.has(headerSlug)) {
      return { slug: headerSlug };
    }

    const querySlug = sanitizeSlug(req.query.tenant);
    if (querySlug && !RESERVED_SUBDOMAINS.has(querySlug)) {
      return { slug: querySlug };
    }
  }

  // 3. Subdominio bajo BASE_DOMAIN (ej. tienda.heccom.mx)
  if (hostname.endsWith(`.${baseDomain}`)) {
    const sub = hostname.slice(0, -(baseDomain.length + 1));
    // Solo subdominio de primer nivel para evitar colisiones
    if (sub && !sub.includes('.')) {
      const slug = sanitizeSlug(sub);
      if (slug && !RESERVED_SUBDOMAINS.has(slug)) {
        return { slug };
      }
    }
  }

  // 4. Dominio personalizado (si no es localhost, ni *.vercel.app ni dominio base)
  if (
    hostname &&
    !isLocalHost(hostname) &&
    !isSharedDeployHost(hostname) &&
    hostname !== baseDomain &&
    hostname !== `www.${baseDomain}`
  ) {
    return { customDomain: hostname };
  }

  // 5. Sin pista de tenant en *.vercel.app (o en localhost/dev): usar DEFAULT_TENANT_SLUG o tienda por defecto
  if (isSharedDeployHost(hostname) || (isDevEnv && isLocalHost(hostname))) {
    const defaultSlug = sanitizeSlug(process.env.DEFAULT_TENANT_SLUG) || 'probiosaludable';
    return { slug: defaultSlug };
  }

  return null;
}

async function fetchTenantFromDatabase(
  descriptor: TenantResolutionDescriptor
): Promise<ResolvedTenantContext | null> {
  const cacheKey = descriptor.slug
    ? `slug:${descriptor.slug}`
    : `domain:${descriptor.customDomain}`;

  const cached = tenantCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  // Modo mock (seed en memoria): DEV_MOCK_TENANT=true o sin credenciales de Supabase (solo dev).
  if (isMockDataMode()) {
    const seed = descriptor.slug ? getSeedTenantBySlug(descriptor.slug) : undefined;
    if (!seed) return null;
    const mock: ResolvedTenantContext = { tenant: seed.tenant, settings: seed.settings };
    tenantCache.set(cacheKey, { value: mock, expiresAt: Date.now() + CACHE_TTL_MS });
    return mock;
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'Supabase no está configurado en el servidor para resolver el tenant'
    );
  }

  let tenantQuery = supabase
    .from('tenants')
    .select('id, slug, name, custom_domain, status, bm_session_timeout_minutes, created_at, updated_at')
    .limit(1);

  if (descriptor.slug) {
    tenantQuery = tenantQuery.eq('slug', descriptor.slug);
  } else if (descriptor.customDomain) {
    tenantQuery = tenantQuery.eq('custom_domain', descriptor.customDomain);
  }

  const { data: tenantRow, error: tenantError } = await tenantQuery.maybeSingle<Tenant>();
  if (tenantError) {
    throw new AppError(500, 'TENANT_LOOKUP_FAILED', 'Error al consultar el tenant', {
      message: tenantError.message,
    });
  }

  if (!tenantRow || tenantRow.status === 'suspended') {
    return null;
  }

  const { data: settingsRow, error: settingsError } = await supabase
    .from('tenant_settings')
    .select('*')
    .eq('tenant_id', tenantRow.id)
    .maybeSingle<TenantSettings>();

  if (settingsError) {
    throw new AppError(
      500,
      'TENANT_SETTINGS_LOOKUP_FAILED',
      'Error al consultar la configuración del tenant',
      { message: settingsError.message }
    );
  }

  const defaultSettings = buildDefaultTenantSettings(tenantRow.id);
  const resolved: ResolvedTenantContext = {
    tenant: tenantRow,
    settings: settingsRow
      ? {
          ...defaultSettings,
          ...settingsRow,
          plp_page_size:
            Number.isFinite(settingsRow.plp_page_size) && settingsRow.plp_page_size > 0
              ? settingsRow.plp_page_size
              : 12,
        }
      : defaultSettings,
  };

  tenantCache.set(cacheKey, {
    value: resolved,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return resolved;
}

export function clearTenantCache(slugOrDomain?: string): void {
  if (!slugOrDomain) {
    tenantCache.clear();
    negativeDomainCache.clear();
    return;
  }
  tenantCache.delete(`slug:${slugOrDomain}`);
  tenantCache.delete(`domain:${slugOrDomain}`);
  negativeDomainCache.delete(slugOrDomain.toLowerCase());
}

async function resolveTenantByCustomDomain(hostname: string): Promise<ResolvedTenantContext | null> {
  if (!hostname || isLocalHost(hostname)) return null;

  const negExp = negativeDomainCache.get(hostname);
  if (negExp && negExp > Date.now()) {
    return null;
  }

  const found = await fetchTenantFromDatabase({ customDomain: hostname });
  if (!found) {
    negativeDomainCache.set(hostname, Date.now() + CACHE_TTL_MS);
    return null;
  }
  return found;
}

function extractRequestedExplicitSlug(req: Request): string | null {
  const fromHeader = sanitizeSlug(req.header('x-tenant-slug'));
  if (fromHeader) return fromHeader;
  const fromQuery = sanitizeSlug(req.query.tenant);
  if (fromQuery) return fromQuery;
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
  if (body) {
    const fromBody = sanitizeSlug(body.tenantSlug ?? body.tenant_slug);
    if (fromBody) return fromBody;
  }
  return null;
}

/**
 * Middleware global multi-tenant (SFRA site context equivalent).
 * Resuelve `req.tenant`, `req.tenantId`, `req.tenantSettings` y `req.domainLocked` en cada petición.
 */
export async function tenantResolver(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawHost = req.header('x-forwarded-host') || req.header('host') || '';
    const hostname = stripPort(rawHost);

    // 1. Aislamiento estricto por dominio registrado en public.tenants.custom_domain
    const t0 = performance.now();
    const domainMatch = await resolveTenantByCustomDomain(hostname);
    if (domainMatch) {
      req.domainLocked = true;
      req.domainLockedTenant = domainMatch.tenant;

      const isAdminRoute = req.path === '/admin' || req.path.startsWith('/admin/');
      if (isAdminRoute) {
        const requestedSlug = extractRequestedExplicitSlug(req);
        if (requestedSlug && requestedSlug !== domainMatch.tenant.slug.toLowerCase()) {
          throw new AppError(
            403,
            'TENANT_DOMAIN_MISMATCH',
            `Este dominio (${hostname}) pertenece exclusivamente a la tienda "${domainMatch.tenant.name}". No puedes consultar ni administrar otra tienda desde aquí.`
          );
        }
      }

      req.tenant = domainMatch.tenant;
      req.tenantId = domainMatch.tenant.id;
      req.tenantSettings = domainMatch.settings;
      req.serverTimings = { ...(req.serverTimings ?? {}), tenant: performance.now() - t0 };
      next();
      return;
    }

    req.domainLocked = false;
    req.domainLockedTenant = undefined;

    const descriptor = extractTenantDescriptor(req);
    if (!descriptor) {
      throw new AppError(
        400,
        'TENANT_NOT_SPECIFIED',
        'No se pudo identificar la tienda desde el subdominio, header x-tenant-slug o query ?tenant='
      );
    }

    const resolved = await fetchTenantFromDatabase(descriptor);
    if (!resolved) {
      throw new AppError(
        404,
        'TENANT_NOT_FOUND',
        'La tienda solicitada no existe o no se encuentra activa'
      );
    }

    req.tenant = resolved.tenant;
    req.tenantId = resolved.tenant.id;
    req.tenantSettings = resolved.settings;
    req.serverTimings = { ...(req.serverTimings ?? {}), tenant: performance.now() - t0 };

    next();
  } catch (error) {
    next(error);
  }
}
