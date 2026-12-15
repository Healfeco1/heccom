import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_FOOTER_CONFIG,
  DEFAULT_STOREFRONT_FEATURES,
  type PromoBanner,
  type StorefrontFeatures,
  type TenantBankDetails,
  type TenantBranding,
  type TenantFooterConfig,
  type TenantPaymentMethodsConfig,
} from '../../../shared/types/index.js';
import { isMockDataMode } from '../../db/runtimeMode.js';
import { getSeedTenantById } from '../../db/seedData.js';
import { getSupabaseAdminClient } from '../../db/supabaseClient.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { clearTenantCache } from '../../middlewares/tenantResolver.js';
import {
  clampBmSessionTimeoutMinutes,
  DEFAULT_BM_SESSION_TIMEOUT_MINUTES,
  MAX_BM_SESSION_TIMEOUT_MINUTES,
  MIN_BM_SESSION_TIMEOUT_MINUTES,
  recordSecurityAudit,
} from '../../security/authSecurity.js';

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const META_PIXEL_ID_RE = /^\d{5,20}$/;
const GA4_MEASUREMENT_ID_RE = /^G-[A-Z0-9]{6,15}$/i;

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function getSettings(req: Request, res: Response): void {
  const settings = req.tenantSettings;
  res.json({
    tenant: req.tenant ?? null,
    settings: settings
      ? {
          ...settings,
          storefront_features: {
            ...DEFAULT_STOREFRONT_FEATURES,
            ...(settings.storefront_features ?? {}),
          },
          footer_config: {
            ...DEFAULT_FOOTER_CONFIG,
            ...(settings.footer_config ?? {}),
            social_links: {
              ...(settings.footer_config?.social_links ?? {}),
            },
            business_hours: settings.footer_config?.business_hours ?? [],
          },
          min_order_qty: settings.min_order_qty ?? 1,
          max_order_qty: settings.max_order_qty ?? 10,
          free_shipping_min_cents: settings.free_shipping_min_cents ?? null,
        }
      : null,
  });
}

/**
 * PUT /api/admin/tenant/settings y PATCH /api/admin/settings
 * Actualiza Identidad/Branding, Footer/Contacto, Reglas de Compra/Checkout y Storefront Features,
 * invalidando la caché del tenant para reflejar los cambios de inmediato en el Storefront.
 */
export async function updateSettings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenant || !req.tenantId || !req.tenantSettings) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const current = req.tenantSettings;

    // 1. Nombre de la tienda
    const nextTenantName =
      body.tenant_name !== undefined
        ? cleanString(body.tenant_name) || req.tenant.name
        : req.tenant.name;

    // 2. Branding & Favicon
    const rawBranding = (body.branding ?? {}) as Partial<TenantBranding>;
    const currentBranding = current.branding ?? {};

    const nextPrimaryColor =
      rawBranding.primaryColor !== undefined
        ? String(rawBranding.primaryColor).trim()
        : currentBranding.primaryColor;
    if (nextPrimaryColor && !HEX_COLOR_RE.test(nextPrimaryColor)) {
      throw new AppError(
        400,
        'INVALID_PRIMARY_COLOR',
        'El color primario debe tener formato hexadecimal válido (ej. #EC4899)'
      );
    }

    const nextLogoPath =
      rawBranding.logoPath !== undefined ? cleanString(rawBranding.logoPath) : currentBranding.logoPath ?? null;
    const nextFaviconUrl =
      body.favicon_url !== undefined
        ? cleanString(body.favicon_url)
        : rawBranding.faviconPath !== undefined
          ? cleanString(rawBranding.faviconPath)
          : current.favicon_url;

    const nextBrandMode =
      rawBranding.brandMode === 'personal' || rawBranding.brandMode === 'logo'
        ? rawBranding.brandMode
        : currentBranding.brandMode ?? 'logo';

    const nextBranding: TenantBranding = {
      ...currentBranding,
      brandMode: nextBrandMode,
      logoPath: nextLogoPath,
      faviconPath: nextFaviconUrl,
      avatarUrl:
        rawBranding.avatarUrl !== undefined
          ? cleanString(rawBranding.avatarUrl)
          : currentBranding.avatarUrl ?? null,
      displayName:
        rawBranding.displayName !== undefined
          ? cleanString(rawBranding.displayName)
          : currentBranding.displayName ?? null,
      primaryColor: nextPrimaryColor || currentBranding.primaryColor || '#111827',
      accentColor:
        rawBranding.accentColor !== undefined
          ? cleanString(rawBranding.accentColor) ?? currentBranding.accentColor
          : currentBranding.accentColor,
      tagline:
        rawBranding.tagline !== undefined
          ? cleanString(rawBranding.tagline)
          : currentBranding.tagline ?? null,
      advisorBio:
        rawBranding.advisorBio !== undefined
          ? cleanString(rawBranding.advisorBio)
          : currentBranding.advisorBio ?? null,
      distributorDisclaimer:
        rawBranding.distributorDisclaimer !== undefined
          ? cleanString(rawBranding.distributorDisclaimer)
          : currentBranding.distributorDisclaimer ?? null,
    };

    // 3. Promo Banners (soporta { id, text, url, link, active } retrocompatible)
    let nextPromoBanners: PromoBanner[] = current.promo_banners ?? [];
    if (Array.isArray(body.promo_banners)) {
      nextPromoBanners = body.promo_banners
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const id =
            typeof item.id === 'string' && item.id.trim()
              ? item.id.trim()
              : `banner-${idx + 1}`;
          const text = typeof item.text === 'string' ? item.text.trim() : '';
          const rawUrl =
            typeof item.url === 'string'
              ? item.url.trim()
              : typeof item.link === 'string'
                ? item.link.trim()
                : '';
          const active = typeof item.active === 'boolean' ? item.active : true;
          return rawUrl
            ? { id, text, url: rawUrl, link: rawUrl, active }
            : { id, text, active };
        })
        .filter((item) => item.text.length > 0);
    }

    // Custom attributes de SitePreferences (preservando `analytics` si no se envía explícitamente)
    const currentCustomAttrs = (current.custom_attributes ?? {}) as Record<string, unknown>;
    const nextCustomAttributes: Record<string, unknown> =
      body.custom_attributes && typeof body.custom_attributes === 'object'
        ? {
            ...currentCustomAttrs,
            ...(body.custom_attributes as Record<string, unknown>),
          }
        : { ...currentCustomAttrs };

    // Analítica opt-in (Meta Pixel / GA4): solo super_admin o store_admin
    if (body.analytics !== undefined) {
      const role = req.adminUser?.role;
      if (role !== 'super_admin' && role !== 'store_admin') {
        throw new AppError(
          403,
          'ADMIN_FORBIDDEN',
          'Solo super_admin o store_admin pueden modificar la configuración de analítica y píxeles.'
        );
      }
      const rawAnalytics = (body.analytics ?? {}) as Record<string, unknown>;
      const rawPixel = cleanString(rawAnalytics.meta_pixel_id ?? rawAnalytics.metaPixelId);
      const rawGa4 = cleanString(rawAnalytics.ga4_measurement_id ?? rawAnalytics.ga4MeasurementId);

      if (rawPixel && !META_PIXEL_ID_RE.test(rawPixel)) {
        throw new AppError(
          400,
          'INVALID_META_PIXEL_ID',
          'El ID de Meta Pixel debe ser numérico (entre 5 y 20 dígitos).'
        );
      }
      if (rawGa4 && !GA4_MEASUREMENT_ID_RE.test(rawGa4)) {
        throw new AppError(
          400,
          'INVALID_GA4_MEASUREMENT_ID',
          'El ID de Google Analytics 4 debe tener formato G-XXXXXXXXXX.'
        );
      }

      nextCustomAttributes.analytics = {
        meta_pixel_id: rawPixel ?? null,
        ga4_measurement_id: rawGa4 ? rawGa4.toUpperCase() : null,
      };
    }

    // 4. Footer y Contacto
    const rawFooter = (body.footer_config ?? {}) as Partial<TenantFooterConfig>;
    const currentFooter: TenantFooterConfig = {
      ...DEFAULT_FOOTER_CONFIG,
      ...(current.footer_config ?? {}),
      social_links: { ...(current.footer_config?.social_links ?? {}) },
      business_hours: current.footer_config?.business_hours ?? [],
    };
    const rawSocial = (rawFooter.social_links ?? {}) as Record<string, unknown>;
    const nextFooterConfig: TenantFooterConfig = {
      contact_email:
        rawFooter.contact_email !== undefined
          ? cleanString(rawFooter.contact_email)
          : currentFooter.contact_email ?? null,
      business_hours: Array.isArray(rawFooter.business_hours)
        ? rawFooter.business_hours
            .map((line) => (typeof line === 'string' ? line.trim() : ''))
            .filter(Boolean)
        : currentFooter.business_hours,
      social_links: {
        facebook:
          rawSocial.facebook !== undefined
            ? cleanString(rawSocial.facebook) ?? undefined
            : currentFooter.social_links.facebook,
        instagram:
          rawSocial.instagram !== undefined
            ? cleanString(rawSocial.instagram) ?? undefined
            : currentFooter.social_links.instagram,
        tiktok:
          rawSocial.tiktok !== undefined
            ? cleanString(rawSocial.tiktok) ?? undefined
            : currentFooter.social_links.tiktok,
      },
    };

    const nextWhatsappPhone =
      body.whatsapp_phone !== undefined
        ? cleanString(body.whatsapp_phone)?.replace(/\s+/g, '') ?? null
        : current.whatsapp_phone;

    // 5. Reglas de Compra y Checkout
    const nextMinQty =
      body.min_order_qty !== undefined
        ? Number.parseInt(String(body.min_order_qty), 10)
        : current.min_order_qty ?? 1;
    const nextMaxQty =
      body.max_order_qty !== undefined
        ? Number.parseInt(String(body.max_order_qty), 10)
        : current.max_order_qty ?? 10;

    if (!Number.isInteger(nextMinQty) || nextMinQty < 1 || nextMinQty > 99) {
      throw new AppError(
        400,
        'INVALID_MIN_ORDER_QTY',
        'min_order_qty debe ser un entero entre 1 y 99'
      );
    }
    if (!Number.isInteger(nextMaxQty) || nextMaxQty < nextMinQty || nextMaxQty > 999) {
      throw new AppError(
        400,
        'INVALID_MAX_ORDER_QTY',
        `max_order_qty debe ser un entero entre ${nextMinQty} y 999`
      );
    }

    let nextFreeShippingMinCents: number | null = current.free_shipping_min_cents ?? null;
    if (body.free_shipping_min_cents !== undefined) {
      if (body.free_shipping_min_cents === null || body.free_shipping_min_cents === '') {
        nextFreeShippingMinCents = null;
      } else {
        const parsed = Number.parseInt(String(body.free_shipping_min_cents), 10);
        if (!Number.isInteger(parsed) || parsed < 0) {
          throw new AppError(
            400,
            'INVALID_FREE_SHIPPING_MIN',
            'El monto mínimo de envío gratis debe ser un número mayor o igual a 0'
          );
        }
        nextFreeShippingMinCents = parsed;
      }
    }

    const nextDeliveryEnabled =
      typeof body.delivery_enabled === 'boolean' ? body.delivery_enabled : current.delivery_enabled;
    const nextPickupEnabled =
      typeof body.pickup_enabled === 'boolean' ? body.pickup_enabled : current.pickup_enabled;

    if (!nextDeliveryEnabled && !nextPickupEnabled) {
      throw new AppError(
        400,
        'DELIVERY_METHOD_REQUIRED',
        'Debes mantener activo al menos un método de entrega (Envío a domicilio o Recoger en tienda)'
      );
    }

    const rawPayment = (body.payment_methods ?? {}) as Partial<TenantPaymentMethodsConfig>;
    const currentPayment = current.payment_methods;
    const nextPaymentMethods: TenantPaymentMethodsConfig = {
      bank_transfer:
        typeof rawPayment.bank_transfer === 'boolean'
          ? rawPayment.bank_transfer
          : currentPayment.bank_transfer,
      cash_on_delivery:
        typeof rawPayment.cash_on_delivery === 'boolean'
          ? rawPayment.cash_on_delivery
          : currentPayment.cash_on_delivery,
      pay_in_store:
        typeof rawPayment.pay_in_store === 'boolean'
          ? rawPayment.pay_in_store
          : currentPayment.pay_in_store,
      stripe: typeof rawPayment.stripe === 'boolean' ? rawPayment.stripe : currentPayment.stripe,
      mercadopago:
        typeof rawPayment.mercadopago === 'boolean'
          ? rawPayment.mercadopago
          : currentPayment.mercadopago,
    };

    const rawBank = (body.bank_details ?? {}) as Partial<TenantBankDetails>;
    const currentBank = current.bank_details ?? {};
    const nextBankDetails: TenantBankDetails = {
      bankName:
        rawBank.bankName !== undefined ? cleanString(rawBank.bankName) ?? '' : currentBank.bankName,
      accountHolder:
        rawBank.accountHolder !== undefined
          ? cleanString(rawBank.accountHolder) ?? ''
          : currentBank.accountHolder,
      clabe: rawBank.clabe !== undefined ? cleanString(rawBank.clabe) ?? '' : currentBank.clabe,
      accountNumber:
        rawBank.accountNumber !== undefined
          ? cleanString(rawBank.accountNumber) ?? undefined
          : currentBank.accountNumber,
      instructions:
        rawBank.instructions !== undefined
          ? cleanString(rawBank.instructions) ?? undefined
          : currentBank.instructions,
    };

    // 6. Storefront features & PLP page size
    const rawFeatures = (body.storefront_features ?? {}) as Partial<StorefrontFeatures>;
    const currentFeatures: StorefrontFeatures = {
      ...DEFAULT_STOREFRONT_FEATURES,
      ...(current.storefront_features ?? {}),
    };
    const nextFeatures: StorefrontFeatures = {
      show_related_products:
        typeof rawFeatures.show_related_products === 'boolean'
          ? rawFeatures.show_related_products
          : currentFeatures.show_related_products,
      show_recently_viewed:
        typeof rawFeatures.show_recently_viewed === 'boolean'
          ? rawFeatures.show_recently_viewed
          : currentFeatures.show_recently_viewed,
      show_bought_together:
        typeof rawFeatures.show_bought_together === 'boolean'
          ? rawFeatures.show_bought_together
          : currentFeatures.show_bought_together,
      show_reviews:
        typeof rawFeatures.show_reviews === 'boolean'
          ? rawFeatures.show_reviews
          : currentFeatures.show_reviews,
      show_promo_banner:
        typeof rawFeatures.show_promo_banner === 'boolean'
          ? rawFeatures.show_promo_banner
          : currentFeatures.show_promo_banner,
    };

    const nextPlpPageSize =
      body.plp_page_size !== undefined
        ? Math.min(100, Math.max(1, Number.parseInt(String(body.plp_page_size), 10) || 12))
        : current.plp_page_size;

    // 7. Timeout de inactividad de sesión BM (solo super_admin y store_admin, 15..1440 min)
    const currentBmTimeout = clampBmSessionTimeoutMinutes(
      req.tenant.bm_session_timeout_minutes ?? DEFAULT_BM_SESSION_TIMEOUT_MINUTES
    );
    let nextBmTimeout = currentBmTimeout;
    if (body.bm_session_timeout_minutes !== undefined) {
      const role = req.adminUser?.role;
      if (role !== 'super_admin' && role !== 'store_admin') {
        throw new AppError(
          403,
          'SECURITY_SETTINGS_FORBIDDEN',
          'Solo super_admin o store_admin pueden modificar el tiempo de inactividad de sesión BM.'
        );
      }
      const parsed = Number.parseInt(String(body.bm_session_timeout_minutes), 10);
      if (
        !Number.isFinite(parsed) ||
        parsed < MIN_BM_SESSION_TIMEOUT_MINUTES ||
        parsed > MAX_BM_SESSION_TIMEOUT_MINUTES
      ) {
        throw new AppError(
          400,
          'INVALID_BM_SESSION_TIMEOUT',
          `El tiempo de inactividad debe estar entre ${MIN_BM_SESSION_TIMEOUT_MINUTES} y ${MAX_BM_SESSION_TIMEOUT_MINUTES} minutos.`
        );
      }
      nextBmTimeout = parsed;
    }

    const now = new Date().toISOString();

    if (isMockDataMode()) {
      const seed = getSeedTenantById(req.tenantId);
      if (!seed) {
        throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant de prueba no encontrado');
      }

      seed.tenant.name = nextTenantName;
      seed.tenant.bm_session_timeout_minutes = nextBmTimeout;
      seed.tenant.updated_at = now;

      seed.settings.branding = nextBranding;
      seed.settings.favicon_url = nextFaviconUrl;
      seed.settings.promo_banners = nextPromoBanners;
      seed.settings.footer_config = nextFooterConfig;
      seed.settings.whatsapp_phone = nextWhatsappPhone;
      seed.settings.storefront_features = nextFeatures;
      seed.settings.min_order_qty = nextMinQty;
      seed.settings.max_order_qty = nextMaxQty;
      seed.settings.free_shipping_min_cents = nextFreeShippingMinCents;
      seed.settings.plp_page_size = nextPlpPageSize;
      seed.settings.delivery_enabled = nextDeliveryEnabled;
      seed.settings.pickup_enabled = nextPickupEnabled;
      seed.settings.payment_methods = nextPaymentMethods;
      seed.settings.bank_details = nextBankDetails;
      seed.settings.custom_attributes = nextCustomAttributes;
      seed.settings.updated_at = now;

      clearTenantCache(req.tenant.slug);
      res.json({ tenant: seed.tenant, settings: seed.settings });
      return;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
    }

    let updatedTenant = req.tenant;
    const tenantPatch: Record<string, unknown> = {};
    if (nextTenantName !== req.tenant.name) {
      tenantPatch.name = nextTenantName;
    }
    if (nextBmTimeout !== currentBmTimeout) {
      tenantPatch.bm_session_timeout_minutes = nextBmTimeout;
    }
    if (Object.keys(tenantPatch).length > 0) {
      const { data: tenantData, error: tenantError } = await supabase
        .from('tenants')
        .update(tenantPatch)
        .eq('id', req.tenantId)
        .select('*')
        .single();
      if (tenantError || !tenantData) {
        throw new AppError(
          500,
          'TENANT_UPDATE_FAILED',
          'No se pudo actualizar la configuración de la tienda',
          tenantError?.message
        );
      }
      updatedTenant = tenantData;
    }

    const { data, error } = await supabase
      .from('tenant_settings')
      .update({
        branding: nextBranding,
        favicon_url: nextFaviconUrl,
        promo_banners: nextPromoBanners,
        footer_config: nextFooterConfig,
        whatsapp_phone: nextWhatsappPhone,
        storefront_features: nextFeatures,
        min_order_qty: nextMinQty,
        max_order_qty: nextMaxQty,
        free_shipping_min_cents: nextFreeShippingMinCents,
        plp_page_size: nextPlpPageSize,
        delivery_enabled: nextDeliveryEnabled,
        pickup_enabled: nextPickupEnabled,
        payment_methods: nextPaymentMethods,
        bank_details: nextBankDetails,
        custom_attributes: nextCustomAttributes,
      })
      .eq('tenant_id', req.tenantId)
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(
        500,
        'SETTINGS_UPDATE_FAILED',
        'No se pudieron guardar las preferencias del sitio',
        error?.message
      );
    }

    clearTenantCache(req.tenant.slug);
    await recordSecurityAudit({
      req,
      tenantId: req.tenantId,
      userId: req.adminUser?.userId,
      userEmail: req.adminUser?.email,
      userRole: req.adminUser?.role,
      scope: 'bm',
      action: 'bm.settings.updated',
      details: { tenantSlug: req.tenant.slug },
    });
    res.json({ tenant: updatedTenant, settings: data });
  } catch (error) {
    next(error);
  }
}
