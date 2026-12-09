import type { ProductPrice } from '../../shared/types/index.js';
import { buildProductPrice } from '../models/productTileModel.js';

/**
 * Engine skeleton para resolución de Pricebooks (`list` y `sale`) por tenant.
 */
export class PricingEngine {
  public async getProductPrice(
    _tenantId: string,
    _productId: string,
    options: { currency?: string; locale?: string } = {}
  ): Promise<ProductPrice> {
    return buildProductPrice(null, null, options.currency, options.locale);
  }
}

export const pricingEngine = new PricingEngine();
