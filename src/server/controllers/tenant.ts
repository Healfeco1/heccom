import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_FOOTER_CONFIG,
  DEFAULT_STOREFRONT_FEATURES,
} from '../../shared/types/index.js';
import { listPaymentMethods, listShippingMethods } from '../db/orderingConfigStore.js';
import { loadCatalogIndex } from '../engines/productEngine.js';

/**
 * GET /api/tenant — datos públicos de la tienda (branding, banners, categorías padre y ajustes).
 * Nunca expone datos bancarios ni credenciales.
 */
export async function getPublicTenant(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const tenant = req.tenant;
    const settings = req.tenantSettings;

    if (!tenant) {
      res.json({ tenant: null });
      return;
    }

    let categories: Array<{ id: string; slug: string; name: string }> = [];
    try {
      const index = await loadCatalogIndex(tenant.id);
      categories = [...index.snapshot.categories]
        .filter((c) => c.parentId === null)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((c) => ({ id: c.id, slug: c.slug, name: c.name }));
    } catch {
      categories = [];
    }

    const activeShippingMethods = listShippingMethods(tenant.id, settings).filter((m) => m.active);
    const activePaymentMethodItems = listPaymentMethods(tenant.id, settings).filter((m) => m.active);
    const rawAnalytics = (settings?.custom_attributes as Record<string, unknown> | undefined)
      ?.analytics as { meta_pixel_id?: unknown; ga4_measurement_id?: unknown } | undefined;
    const metaPixelId =
      typeof rawAnalytics?.meta_pixel_id === 'string' && rawAnalytics.meta_pixel_id.trim()
        ? rawAnalytics.meta_pixel_id.trim()
        : null;
    const ga4MeasurementId =
      typeof rawAnalytics?.ga4_measurement_id === 'string' && rawAnalytics.ga4_measurement_id.trim()
        ? rawAnalytics.ga4_measurement_id.trim().toUpperCase()
        : null;
    const analyticsPayload =
      metaPixelId || ga4MeasurementId
        ? {
            ...(metaPixelId ? { metaPixelId } : {}),
            ...(ga4MeasurementId ? { ga4MeasurementId } : {}),
          }
        : undefined;

    res.json({
      domainLocked: Boolean(req.domainLocked),
      tenant: {
        id: tenant.id,
        slug: tenant.slug,
        name: tenant.name,
        bmSessionTimeoutMinutes: tenant.bm_session_timeout_minutes ?? 240,
        branding: settings?.branding ?? {},
        logoUrl: settings?.branding?.logoPath ?? null,
        logoDarkUrl: settings?.branding?.logoDarkPath ?? null,
        faviconUrl: settings?.favicon_url ?? settings?.branding?.faviconPath ?? null,
        promoBanners: (settings?.promo_banners ?? [])
          .filter((b) => b.active !== false && Boolean(b.text?.trim()))
          .map((b, idx) => ({
            id: b.id ?? `banner-${idx + 1}`,
            text: b.text,
            url: b.url ?? b.link,
            link: b.url ?? b.link,
            active: true,
          })),
        storefrontFeatures: {
          ...DEFAULT_STOREFRONT_FEATURES,
          ...(settings?.storefront_features ?? {}),
        },
        minOrderQty: settings?.min_order_qty ?? 1,
        maxOrderQty: settings?.max_order_qty ?? 10,
        freeShippingMinCents: settings?.free_shipping_min_cents ?? null,
        ...(analyticsPayload ? { analytics: analyticsPayload } : {}),
        footerConfig: {
          ...DEFAULT_FOOTER_CONFIG,
          ...(settings?.footer_config ?? {}),
          social_links: {
            ...(settings?.footer_config?.social_links ?? {}),
          },
          business_hours: settings?.footer_config?.business_hours ?? [],
        },
        categories,
        currency: settings?.currency ?? 'MXN',
        locale: settings?.locale ?? 'es-MX',
        plpPageSize: settings?.plp_page_size ?? 12,
        whatsappPhone: settings?.whatsapp_phone ?? null,
        pickupEnabled:
          activeShippingMethods.some((m) => m.fulfillmentType === 'pickup') ||
          (activeShippingMethods.length === 0 && (settings?.pickup_enabled ?? true)),
        deliveryEnabled:
          activeShippingMethods.some((m) => m.fulfillmentType === 'delivery') ||
          (activeShippingMethods.length === 0 && (settings?.delivery_enabled ?? true)),
        shippingMethods: activeShippingMethods,
        paymentMethodItems: activePaymentMethodItems.map((m) => ({
          id: m.id,
          name: m.name,
          type: m.type,
          checkoutCode: m.checkoutCode,
          active: m.active,
          instructions: m.instructions,
        })),
        storeAddress: settings?.store_address ?? {},
        paymentMethods: settings?.payment_methods ?? {
          bank_transfer: true,
          cash_on_delivery: true,
          pay_in_store: true,
          stripe: false,
          mercadopago: false,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}
