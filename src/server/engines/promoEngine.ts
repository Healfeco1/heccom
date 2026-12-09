import type {
  AppliedDiscount,
  Campaign,
  CartItem,
  Coupon,
  Promotion,
} from '../../shared/types/index.js';
import { isMockDataMode } from '../db/runtimeMode.js';
import { getSeedTenantById } from '../db/seedData.js';
import { getSupabaseAdminClient } from '../db/supabaseClient.js';
import { AppError } from '../middlewares/errorHandler.js';
import { formatCurrency } from '../models/productTileModel.js';

export interface ValidatedCouponResult {
  coupon: Coupon;
  promotion: Promotion;
  campaign: Campaign | null;
}

export interface PromoEvaluationResult {
  appliedDiscounts: AppliedDiscount[];
  orderDiscountCents: number;
  shippingDiscountCents: number;
  totalDiscountCents: number;
}

function isWithinDateWindow(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  nowMs: number
): boolean {
  if (startsAt && Date.parse(startsAt) > nowMs) return false;
  if (endsAt && Date.parse(endsAt) < nowMs) return false;
  return true;
}

/**
 * Engine de Online Marketing: valida campañas vigentes, promociones (`product`/`order`/`shipping`)
 * y cupones por tenant.
 */
export class PromoEngine {
  private async loadMarketingData(tenantId: string): Promise<{
    campaigns: Campaign[];
    promotions: Promotion[];
    coupons: Coupon[];
  }> {
    if (isMockDataMode()) {
      const seed = getSeedTenantById(tenantId);
      if (!seed) {
        return { campaigns: [], promotions: [], coupons: [] };
      }
      return {
        campaigns: seed.campaigns,
        promotions: seed.promotions,
        coupons: seed.coupons,
      };
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
    }

    const [campaignsRes, promotionsRes, couponsRes] = await Promise.all([
      supabase.from('campaigns').select('*').eq('tenant_id', tenantId).eq('is_active', true),
      supabase.from('promotions').select('*').eq('tenant_id', tenantId).eq('is_active', true),
      supabase.from('coupons').select('*').eq('tenant_id', tenantId).eq('is_active', true),
    ]);

    if (campaignsRes.error || promotionsRes.error || couponsRes.error) {
      throw new AppError(500, 'PROMO_LOAD_FAILED', 'Error al cargar campañas y promociones');
    }

    return {
      campaigns: (campaignsRes.data ?? []) as Campaign[],
      promotions: (promotionsRes.data ?? []) as Promotion[],
      coupons: (couponsRes.data ?? []) as Coupon[],
    };
  }

  /**
   * Valida si un código de cupón existe, está activo, dentro de vigencia,
   * tiene redenciones disponibles y su campaña/promoción asociada está vigente.
   */
  public async validateCoupon(
    tenantId: string,
    rawCode: string,
    subtotalCents = 0
  ): Promise<ValidatedCouponResult> {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      throw new AppError(400, 'COUPON_REQUIRED', 'Ingresa un código de cupón');
    }

    const { campaigns, promotions, coupons } = await this.loadMarketingData(tenantId);
    const now = Date.now();

    const coupon = coupons.find((c) => c.code.toUpperCase() === code && c.is_active);
    if (!coupon) {
      throw new AppError(404, 'COUPON_INVALID', `El cupón "${code}" no es válido o no existe`);
    }

    if (!isWithinDateWindow(coupon.starts_at, coupon.ends_at, now)) {
      throw new AppError(400, 'COUPON_EXPIRED', `El cupón "${code}" no se encuentra vigente`);
    }

    if (
      coupon.max_redemptions !== null &&
      coupon.redemptions_count >= coupon.max_redemptions
    ) {
      throw new AppError(
        400,
        'COUPON_LIMIT_REACHED',
        `El cupón "${code}" alcanzó su límite de usos`
      );
    }

    const promotion = promotions.find((p) => p.id === coupon.promotion_id && p.is_active);
    if (!promotion) {
      throw new AppError(400, 'PROMOTION_INACTIVE', 'La promoción asociada al cupón no está activa');
    }

    let campaign: Campaign | null = null;
    if (promotion.campaign_id) {
      campaign = campaigns.find((c) => c.id === promotion.campaign_id && c.is_active) ?? null;
      if (!campaign || !isWithinDateWindow(campaign.starts_at, campaign.ends_at, now)) {
        throw new AppError(400, 'CAMPAIGN_INACTIVE', 'La campaña de este cupón ya no está vigente');
      }
    }

    if (
      promotion.min_order_cents !== null &&
      subtotalCents > 0 &&
      subtotalCents < promotion.min_order_cents
    ) {
      throw new AppError(
        400,
        'MIN_ORDER_NOT_MET',
        `El cupón "${code}" requiere un mínimo de compra de ${formatCurrency(promotion.min_order_cents)}`
      );
    }

    return { coupon, promotion, campaign };
  }

  /**
   * Evalúa los cupones aplicados al carrito y calcula descuentos de producto, orden y envío.
   */
  public async evaluateCartDiscounts(params: {
    tenantId: string;
    items: CartItem[];
    couponCodes: string[];
    shippingCents: number;
    currency?: string;
    locale?: string;
  }): Promise<PromoEvaluationResult> {
    const {
      tenantId,
      items,
      couponCodes,
      shippingCents,
      currency = 'MXN',
      locale = 'es-MX',
    } = params;

    const subtotalCents = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
    if (subtotalCents <= 0 || couponCodes.length === 0) {
      return {
        appliedDiscounts: [],
        orderDiscountCents: 0,
        shippingDiscountCents: 0,
        totalDiscountCents: 0,
      };
    }

    const appliedDiscounts: AppliedDiscount[] = [];
    let remainingSubtotal = subtotalCents;
    let shippingDiscountCents = 0;
    let orderDiscountCents = 0;

    for (const rawCode of couponCodes) {
      let validated: ValidatedCouponResult;
      try {
        validated = await this.validateCoupon(tenantId, rawCode, subtotalCents);
      } catch {
        // Si un cupón dejó de ser válido (p. ej. bajó el monto mínimo), se omite sin romper el carrito
        continue;
      }

      const { coupon, promotion } = validated;
      let discountCents = 0;

      if (promotion.scope === 'shipping' || promotion.discount_type === 'free_shipping') {
        discountCents = Math.max(0, shippingCents - shippingDiscountCents);
        shippingDiscountCents += discountCents;
      } else if (promotion.scope === 'product' || promotion.scope === 'order') {
        if (promotion.discount_type === 'percentage') {
          discountCents = Math.round((remainingSubtotal * promotion.discount_value) / 100);
        } else if (promotion.discount_type === 'fixed_amount') {
          discountCents = Math.min(remainingSubtotal, promotion.discount_value);
        }
        discountCents = Math.min(remainingSubtotal, Math.max(0, discountCents));
        remainingSubtotal -= discountCents;
        orderDiscountCents += discountCents;
      }

      if (discountCents > 0) {
        appliedDiscounts.push({
          promotionId: promotion.id,
          code: coupon.code,
          name: promotion.name,
          scope: promotion.scope,
          discountCents,
          formattedDiscount: formatCurrency(discountCents, currency, locale),
        });
      }

      if (promotion.exclusivity === 'global') {
        break;
      }
    }

    return {
      appliedDiscounts,
      orderDiscountCents,
      shippingDiscountCents,
      totalDiscountCents: orderDiscountCents + shippingDiscountCents,
    };
  }

  /**
   * Incrementa el contador de redenciones de los cupones usados en una orden confirmada.
   */
  public async recordCouponRedemptions(
    tenantId: string,
    couponCodes: string[]
  ): Promise<void> {
    if (couponCodes.length === 0) return;

    if (isMockDataMode()) {
      const seed = getSeedTenantById(tenantId);
      if (!seed) return;
      for (const rawCode of couponCodes) {
        const coupon = seed.coupons.find(
          (c) => c.code.toUpperCase() === rawCode.trim().toUpperCase()
        );
        if (coupon) {
          coupon.redemptions_count += 1;
        }
      }
      return;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) return;

    for (const rawCode of couponCodes) {
      const code = rawCode.trim().toUpperCase();
      const { data } = await supabase
        .from('coupons')
        .select('id, redemptions_count')
        .eq('tenant_id', tenantId)
        .eq('code', code)
        .maybeSingle();

      if (data) {
        await supabase
          .from('coupons')
          .update({ redemptions_count: Number(data.redemptions_count ?? 0) + 1 })
          .eq('tenant_id', tenantId)
          .eq('id', data.id);
      }
    }
  }
}

export const promoEngine = new PromoEngine();
