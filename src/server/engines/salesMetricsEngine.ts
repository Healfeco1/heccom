import type { ProductCategoryRank } from '../../shared/types/index.js';
import type { CatalogIndex } from '../db/catalogIndex.js';
import { isMockDataMode } from '../db/runtimeMode.js';
import { getSupabaseAdminClient } from '../db/supabaseClient.js';

export interface ProductSalesMetric {
  productId: string;
  soldCount: number;
  revenueCents: number;
  globalRank: number | null;
  bestCategoryRank: ProductCategoryRank | null;
  /** Todas las posiciones por categoría (slug -> posición 1-based) */
  ranksByCategory: Record<string, number>;
  isBestSeller: boolean;
}

export interface TenantSalesSnapshot {
  tenantId: string;
  byProductId: Map<string, ProductSalesMetric>;
  rankedProducts: ProductSalesMetric[];
  computedAt: number;
}

const SALES_CACHE_TTL_MS = 60_000;
const salesCache = new Map<string, { data: TenantSalesSnapshot; expiresAt: number }>();
const inflightLoads = new Map<string, Promise<TenantSalesSnapshot>>();

export function invalidateSalesMetricsCache(tenantId: string | null | undefined): void {
  if (!tenantId) return;
  salesCache.delete(tenantId);
}

/**
 * Calcula y cachea las unidades vendidas, ingresos y ranking por categoría para un tenant.
 * Solo cuenta pedidos pagados (`payment_status = 'paid'`) o entregados (`status = 'delivered'`),
 * excluyendo siempre pedidos cancelados (`status = 'cancelled'`) o pendientes sin pago.
 */
export async function loadTenantSalesMetrics(
  tenantId: string,
  index: CatalogIndex,
  opts?: { forceRefresh?: boolean }
): Promise<TenantSalesSnapshot> {
  const now = Date.now();
  if (!opts?.forceRefresh) {
    const cached = salesCache.get(tenantId);
    if (cached && cached.expiresAt > now) {
      return cached.data;
    }
    const existingInflight = inflightLoads.get(tenantId);
    if (existingInflight) return existingInflight;
  }

  const loader = computeTenantSalesMetrics(tenantId, index)
    .then((snapshot) => {
      salesCache.set(tenantId, { data: snapshot, expiresAt: Date.now() + SALES_CACHE_TTL_MS });
      return snapshot;
    })
    .finally(() => {
      inflightLoads.delete(tenantId);
    });

  inflightLoads.set(tenantId, loader);
  return loader;
}

async function computeTenantSalesMetrics(
  tenantId: string,
  index: CatalogIndex
): Promise<TenantSalesSnapshot> {
  const byProductId = new Map<string, ProductSalesMetric>();

  // Acumuladores por producto raíz (master o standard)
  const unitsByRoot = new Map<string, number>();
  const revenueByRoot = new Map<string, number>();

  if (!isMockDataMode()) {
    const supabase = getSupabaseAdminClient();
    if (supabase) {
      // 1 sola consulta liviana con JOIN embebido: solo pedidos pagados o entregados y no cancelados
      const { data, error } = await supabase
        .from('orders')
        .select('id, status, payment_status, order_items(product_id, quantity, line_total_cents)')
        .eq('tenant_id', tenantId)
        .neq('status', 'cancelled')
        .or('payment_status.eq.paid,status.eq.delivered');

      if (!error && Array.isArray(data)) {
        for (const order of data as Array<{
          status?: string | null;
          payment_status?: string | null;
          order_items?: Array<{
            product_id?: string | null;
            quantity?: number | null;
            line_total_cents?: number | null;
          }> | null;
        }>) {
          // Doble resguardo: jamás contar cancelados ni reembolsados
          if (order.status === 'cancelled') continue;
          if (order.payment_status === 'cancelled' || order.payment_status === 'refunded') continue;
          if (order.payment_status !== 'paid' && order.status !== 'delivered') continue;

          const items = Array.isArray(order.order_items) ? order.order_items : [];
          for (const item of items) {
            if (!item.product_id) continue;
            const qty = Math.max(0, Number(item.quantity ?? 0));
            if (qty <= 0) continue;
            const lineCents = Math.max(0, Number(item.line_total_cents ?? 0));

            const product = index.byId.get(item.product_id);
            const rootId = product?.masterId ?? item.product_id;

            unitsByRoot.set(rootId, (unitsByRoot.get(rootId) ?? 0) + qty);
            revenueByRoot.set(rootId, (revenueByRoot.get(rootId) ?? 0) + lineCents);
          }
        }
      }
    }
  }

  // Ranking global entre productos raíz con >= 1 venta
  const soldRoots = Array.from(unitsByRoot.entries())
    .filter(([pid, qty]) => qty > 0 && index.byId.has(pid))
    .map(([productId, soldCount]) => ({
      productId,
      soldCount,
      revenueCents: revenueByRoot.get(productId) ?? 0,
    }))
    .sort((a, b) => b.soldCount - a.soldCount || b.revenueCents - a.revenueCents);

  const globalRankMap = new Map<string, number>();
  soldRoots.forEach((entry, idx) => {
    globalRankMap.set(entry.productId, idx + 1);
  });

  // Ranking por categoría (solo productos con >= 1 venta)
  const categoryLists = new Map<string, Array<{ productId: string; soldCount: number; revenueCents: number }>>();
  for (const entry of soldRoots) {
    const catIds = index.snapshot.productCategories[entry.productId] ?? [];
    for (const catId of catIds) {
      const list = categoryLists.get(catId) ?? [];
      list.push(entry);
      categoryLists.set(catId, list);
    }
  }

  // Mapear posiciones por producto y categoría
  const ranksByProduct = new Map<string, Record<string, number>>();
  const bestRankByProduct = new Map<string, ProductCategoryRank>();

  for (const [catId, list] of categoryLists.entries()) {
    const cat = index.categoriesById.get(catId);
    if (!cat) continue;
    list.sort((a, b) => b.soldCount - a.soldCount || b.revenueCents - a.revenueCents);
    list.forEach((entry, idx) => {
      const position = idx + 1;
      const existingMap = ranksByProduct.get(entry.productId) ?? {};
      existingMap[cat.slug] = position;
      ranksByProduct.set(entry.productId, existingMap);

      const currentBest = bestRankByProduct.get(entry.productId);
      const prod = index.byId.get(entry.productId);
      const isPrimary = prod?.primaryCategoryId === catId;
      if (
        !currentBest ||
        position < currentBest.position ||
        (position === currentBest.position && isPrimary)
      ) {
        bestRankByProduct.set(entry.productId, {
          position,
          categorySlug: cat.slug,
          categoryName: cat.name,
        });
      }
    });
  }

  const rankedProducts: ProductSalesMetric[] = soldRoots.map((entry) => {
    const bestCategoryRank = bestRankByProduct.get(entry.productId) ?? null;
    const isBestSeller =
      entry.soldCount >= 1 &&
      ((bestCategoryRank !== null && bestCategoryRank.position <= 3) ||
        (bestCategoryRank === null && (globalRankMap.get(entry.productId) ?? 999) <= 3));

    const metric: ProductSalesMetric = {
      productId: entry.productId,
      soldCount: entry.soldCount,
      revenueCents: entry.revenueCents,
      globalRank: globalRankMap.get(entry.productId) ?? null,
      bestCategoryRank,
      ranksByCategory: ranksByProduct.get(entry.productId) ?? {},
      isBestSeller,
    };
    byProductId.set(entry.productId, metric);
    return metric;
  });

  return {
    tenantId,
    byProductId,
    rankedProducts,
    computedAt: Date.now(),
  };
}
