import type { ProductInventory } from '../../shared/types/index.js';
import type { CatalogIndex } from '../db/catalogIndex.js';
import { getOnlineVariants } from '../db/catalogIndex.js';
import { getCatalogRepository, invalidateCatalogCache } from '../db/catalogRepository.js';
import type { CatalogProduct } from '../db/catalogTypes.js';
import { isMockDataMode } from '../db/runtimeMode.js';
import { getSeedTenantById } from '../db/seedData.js';
import { getSupabaseAdminClient } from '../db/supabaseClient.js';
import { AppError } from '../middlewares/errorHandler.js';
import { buildProductInventory } from '../models/productTileModel.js';

export interface StockLineRequest {
  productId: string;
  sku?: string;
  name?: string;
  quantity: number;
}

export interface AvailabilityCheckResult {
  available: boolean;
  ats: number;
  perpetual: boolean;
  maxAllowed: number | null;
}

/**
 * Engine de inventario (`ATS` y `perpetual`).
 * - Valida disponibilidad antes de agregar al carrito o confirmar orden.
 * - Descuenta/reserva stock de forma atómica al confirmar una orden (con rollback en fallo).
 * - Libera stock si se cancela una orden.
 */
export class InventoryEngine {
  public getVariantInventory(index: CatalogIndex, productId: string): ProductInventory {
    const product = index.byId.get(productId);
    const record = index.snapshot.inventory[productId];
    const masterInv =
      product?.type === 'variation' && product.masterId
        ? index.snapshot.inventory[product.masterId]
        : undefined;
    const perpetual = Boolean(record?.perpetual || masterInv?.perpetual);
    return buildProductInventory(record?.atsQuantity ?? 0, perpetual);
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

  /**
   * Valida si existe stock suficiente (`perpetual: true` o `ats >= requestedQuantity`).
   */
  public async validateAvailability(
    tenantId: string,
    productId: string,
    requestedQuantity: number
  ): Promise<AvailabilityCheckResult> {
    if (!Number.isInteger(requestedQuantity) || requestedQuantity <= 0) {
      throw new AppError(400, 'INVALID_QUANTITY', 'La cantidad debe ser un entero positivo');
    }

    if (isMockDataMode()) {
      const catalog = await getCatalogRepository().getCatalog(tenantId);
      const record = catalog.inventory[productId];
      const product = catalog.products.find((p) => p.id === productId);
      const masterRecord =
        product?.type === 'variation' && product.masterId
          ? catalog.inventory[product.masterId]
          : undefined;
      const ats = Math.max(0, record?.atsQuantity ?? 0);
      const perpetual = Boolean(record?.perpetual || masterRecord?.perpetual);
      return {
        available: perpetual || ats >= requestedQuantity,
        ats,
        perpetual,
        maxAllowed: perpetual ? null : ats,
      };
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
    }

    const { data, error } = await supabase
      .from('inventory_records')
      .select('ats, perpetual')
      .eq('tenant_id', tenantId)
      .eq('product_id', productId)
      .maybeSingle();

    if (error) {
      throw new AppError(500, 'INVENTORY_CHECK_FAILED', 'Error al consultar el inventario', error.message);
    }

    const ats = Math.max(0, Number(data?.ats ?? 0));
    const perpetual = Boolean(data?.perpetual);
    return {
      available: perpetual || ats >= requestedQuantity,
      ats,
      perpetual,
      maxAllowed: perpetual ? null : ats,
    };
  }

  /**
   * Descuenta/reserva stock de forma atómica para todos los ítems de una orden.
   * Si cualquier SKU no tiene stock suficiente, revierte los descuentos previos y lanza 409.
   */
  public async reserveStockBatch(
    tenantId: string,
    lines: StockLineRequest[]
  ): Promise<void> {
    if (lines.length === 0) return;

    // Agrupar cantidades por productId por seguridad
    const grouped = new Map<string, StockLineRequest>();
    for (const line of lines) {
      const prev = grouped.get(line.productId);
      if (prev) {
        prev.quantity += line.quantity;
      } else {
        grouped.set(line.productId, { ...line });
      }
    }
    const batch = Array.from(grouped.values());

    if (isMockDataMode()) {
      const seed = getSeedTenantById(tenantId);
      if (!seed) {
        throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant de prueba no encontrado');
      }

      // Fase 1 (all-or-nothing): validar todos los ítems antes de mutar
      for (const line of batch) {
        const record = seed.catalog.inventory[line.productId];
        if (!record) {
          throw new AppError(
            409,
            'OUT_OF_STOCK',
            `Sin registro de inventario para ${line.name ?? line.sku ?? line.productId}`
          );
        }
        if (!record.perpetual && record.atsQuantity < line.quantity) {
          throw new AppError(
            409,
            'INSUFFICIENT_STOCK',
            `Stock insuficiente para "${line.name ?? line.sku ?? line.productId}" (disponible: ${record.atsQuantity})`
          );
        }
      }

      // Fase 2: descontar stock
      for (const line of batch) {
        const record = seed.catalog.inventory[line.productId];
        if (record && !record.perpetual) {
          record.atsQuantity = Math.max(0, record.atsQuantity - line.quantity);
        }
      }
      return;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
    }

    const reservedSoFar: StockLineRequest[] = [];
    try {
      for (const line of batch) {
        const { data, error } = await supabase.rpc('reserve_inventory_ats', {
          p_tenant_id: tenantId,
          p_product_id: line.productId,
          p_quantity: line.quantity,
        });

        if (error) {
          throw new AppError(
            500,
            'INVENTORY_RESERVE_FAILED',
            'Error al descontar inventario',
            error.message
          );
        }

        const row = Array.isArray(data) ? data[0] : data;
        if (!row?.ok) {
          const remaining = Number(row?.remaining_ats ?? 0);
          throw new AppError(
            409,
            'INSUFFICIENT_STOCK',
            `Stock insuficiente para "${line.name ?? line.sku ?? line.productId}" (disponible: ${remaining})`
          );
        }

        reservedSoFar.push(line);
      }
      invalidateCatalogCache(tenantId);
    } catch (error) {
      if (reservedSoFar.length > 0) {
        await this.releaseStockBatch(tenantId, reservedSoFar).catch(() => undefined);
      }
      throw error;
    }
  }

  /**
   * Libera stock previamente descontado (ej. al cancelar una orden o revertir un fallo).
   */
  public async releaseStockBatch(
    tenantId: string,
    lines: StockLineRequest[]
  ): Promise<void> {
    if (lines.length === 0) return;

    if (isMockDataMode()) {
      const seed = getSeedTenantById(tenantId);
      if (!seed) return;
      for (const line of lines) {
        const record = seed.catalog.inventory[line.productId];
        if (record && !record.perpetual) {
          record.atsQuantity += line.quantity;
        }
      }
      return;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) return;

    for (const line of lines) {
      await supabase.rpc('release_inventory_ats', {
        p_tenant_id: tenantId,
        p_product_id: line.productId,
        p_quantity: line.quantity,
      });
    }
    invalidateCatalogCache(tenantId);
  }
}

export const inventoryEngine = new InventoryEngine();
