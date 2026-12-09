import type { ProductFull } from '../../shared/types/index.js';

/**
 * Engine skeleton para resolución de productos (`standard`, `master`, `variation`)
 * y selección dinámica de variantes por atributos/swatches.
 */
export class ProductEngine {
  public async getProductBySlug(
    _tenantId: string,
    _slug: string
  ): Promise<ProductFull | null> {
    return null;
  }

  public async resolveVariation(
    _tenantId: string,
    _masterProductId: string,
    _selectedAttributes: Record<string, string>
  ): Promise<ProductFull | null> {
    return null;
  }
}

export const productEngine = new ProductEngine();
