import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_STOREFRONT_FEATURES,
  type StorefrontFeatures,
} from '../../../shared/types/index.js';
import { isMockDataMode } from '../../db/runtimeMode.js';
import { getSeedTenantById } from '../../db/seedData.js';
import { getSupabaseAdminClient } from '../../db/supabaseClient.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { clearTenantCache } from '../../middlewares/tenantResolver.js';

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
          min_order_qty: settings.min_order_qty ?? 1,
          max_order_qty: settings.max_order_qty ?? 10,
        }
      : null,
  });
}

/**
 * PATCH /api/admin/settings — Actualiza Site Preferences → Storefront (`storefront_features`,
 * `min_order_qty`, `max_order_qty`, `plp_page_size`) e invalida la caché del tenant en tiempo real.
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

    // Validar min_order_qty y max_order_qty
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

    // Mezclar storefront_features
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

    if (isMockDataMode()) {
      const seed = getSeedTenantById(req.tenantId);
      if (!seed) {
        throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant de prueba no encontrado');
      }
      seed.settings.storefront_features = nextFeatures;
      seed.settings.min_order_qty = nextMinQty;
      seed.settings.max_order_qty = nextMaxQty;
      seed.settings.plp_page_size = nextPlpPageSize;
      seed.settings.updated_at = new Date().toISOString();

      clearTenantCache(req.tenant.slug);
      res.json({ tenant: seed.tenant, settings: seed.settings });
      return;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
    }

    const { data, error } = await supabase
      .from('tenant_settings')
      .update({
        storefront_features: nextFeatures,
        min_order_qty: nextMinQty,
        max_order_qty: nextMaxQty,
        plp_page_size: nextPlpPageSize,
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
    res.json({ tenant: req.tenant, settings: data });
  } catch (error) {
    next(error);
  }
}
