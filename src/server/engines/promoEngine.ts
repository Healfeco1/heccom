export interface AppliedPromotionSummary {
  promotionId: string;
  name: string;
  discountCents: number;
}

/**
 * Engine skeleton para evaluación de campañas, promociones (`product`/`order`/`shipping`)
 * y cupones por tenant.
 */
export class PromoEngine {
  public async evaluateDiscounts(
    _tenantId: string,
    _couponCodes: string[]
  ): Promise<AppliedPromotionSummary[]> {
    return [];
  }
}

export const promoEngine = new PromoEngine();
