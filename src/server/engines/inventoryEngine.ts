import type { ProductInventory } from '../../shared/types/index.js';

/**
 * Engine skeleton para control de inventario (`ATS` y `perpetual`) por SKU y tenant.
 */
export class InventoryEngine {
  public async getInventory(
    _tenantId: string,
    _productId: string
  ): Promise<ProductInventory> {
    return {
      ats: 0,
      perpetual: false,
      inStock: false,
    };
  }
}

export const inventoryEngine = new InventoryEngine();
