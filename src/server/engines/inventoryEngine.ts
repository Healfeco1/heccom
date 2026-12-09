import type { CatalogIndex } from '../db/catalogIndex.js';
import { getOnlineVariants } from '../db/catalogIndex.js';
import type { CatalogProduct } from '../db/catalogTypes.js';
import type { ProductInventory } from '../../shared/types/index.js';
import { buildProductInventory } from '../models/productTileModel.js';

/**
 * Engine de inventario (`ATS` y `perpetual`).
 * Para productos `master` agrega el stock de sus variantes en línea.
 */
export class InventoryEngine {
  public getVariantInventory(index: CatalogIndex, productId: string): ProductInventory {
    const record = index.snapshot.inventory[productId];
    return buildProductInventory(record?.atsQuantity ?? 0, record?.perpetual ?? false);
  }

  public getProductInventory(index: CatalogIndex, product: CatalogProduct): ProductInventory {
    if (product.type !== 'master') {
      return this.getVariantInventory(index, product.id);
    }

    let ats = 0;
    let perpetual = false;
    for (const variant of getOnlineVariants(index, product)) {
      const inv = this.getVariantInventory(index, variant.id);
      ats += inv.ats;
      perpetual = perpetual || inv.perpetual;
    }
    return buildProductInventory(ats, perpetual);
  }
}

export const inventoryEngine = new InventoryEngine();
