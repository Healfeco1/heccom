import type { ProductRecommendations, ProductTile } from '../../shared/types/index.js';
import { getMockOrdersForTenant } from '../db/cartRepository.js';
import type { CatalogIndex } from '../db/catalogIndex.js';
import type { CatalogProduct } from '../db/catalogTypes.js';
import { isMockDataMode } from '../db/runtimeMode.js';
import { getSupabaseAdminClient } from '../db/supabaseClient.js';
import { pricingEngine } from './pricingEngine.js';
import { loadCatalogIndex, productEngine, type ProductContext } from './productEngine.js';

const MAX_ITEMS_PER_CAROUSEL = 6;

/**
 * Engine de recomendaciones estilo SFCC Einstein:
 * 1. `youMayAlsoLike`: misma categoría y rango de precio similar (excluyendo el actual).
 * 2. `boughtTogether`: co-ocurrencia en `order_items` (con fallback a productos complementarios).
 */
export class RecommendationEngine {
  public async getForProductSlug(
    tenantId: string,
    slug: string,
    ctx: ProductContext = {}
  ): Promise<ProductRecommendations | null> {
    const index = await loadCatalogIndex(tenantId);
    const raw = index.bySlug.get(slug);
    if (!raw) return null;

    const current = raw.type === 'variation' && raw.masterId
      ? index.byId.get(raw.masterId) ?? raw
      : raw;

    const listable = index.snapshot.products.filter(
      (p) => p.type !== 'variation' && p.isOnline && p.id !== current.id
    );

    const youMayAlsoLike = this.computeYouMayAlsoLike(index, current, listable, ctx);
    const boughtTogether = await this.computeBoughtTogether(
      tenantId,
      index,
      current,
      listable,
      youMayAlsoLike,
      ctx
    );

    return { youMayAlsoLike, boughtTogether };
  }

  private computeYouMayAlsoLike(
    index: CatalogIndex,
    current: CatalogProduct,
    candidates: CatalogProduct[],
    ctx: ProductContext
  ): ProductTile[] {
    const currentCats = new Set(index.snapshot.productCategories[current.id] ?? []);
    const currentPrice = pricingEngine.resolveProductPricing(index, current).effectiveCents;

    const scored = candidates.map((candidate) => {
      const candCats = index.snapshot.productCategories[candidate.id] ?? [];
      const sharesCategory = candCats.some((id) => currentCats.has(id));
      const candPrice = pricingEngine.resolveProductPricing(index, candidate).effectiveCents;
      const priceDiffRatio =
        currentPrice > 0 ? Math.abs(candPrice - currentPrice) / currentPrice : 1;

      const score = (sharesCategory ? 100 : 0) + Math.max(0, 50 - priceDiffRatio * 50);
      return { candidate, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored
      .slice(0, MAX_ITEMS_PER_CAROUSEL)
      .map(({ candidate }) => productEngine.buildTile(index, candidate, ctx));
  }

  private async computeBoughtTogether(
    tenantId: string,
    index: CatalogIndex,
    current: CatalogProduct,
    candidates: CatalogProduct[],
    alreadyRecommended: ProductTile[],
    ctx: ProductContext
  ): Promise<ProductTile[]> {
    const coCounts = await this.loadCoOccurrenceCounts(tenantId, index, current.id);
    const orderedIds = [...coCounts.entries()]
      .filter(([id]) => id !== current.id)
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);

    const picked: CatalogProduct[] = [];
    const seen = new Set<string>([current.id]);

    for (const id of orderedIds) {
      const prod = index.byId.get(id);
      if (prod && prod.type !== 'variation' && prod.isOnline && !seen.has(prod.id)) {
        picked.push(prod);
        seen.add(prod.id);
        if (picked.length >= MAX_ITEMS_PER_CAROUSEL) break;
      }
    }

    // Fallback: productos complementarios (priorizando otras categorías del mismo tenant)
    if (picked.length < MAX_ITEMS_PER_CAROUSEL) {
      const currentCats = new Set(index.snapshot.productCategories[current.id] ?? []);
      const excludeIds = new Set(alreadyRecommended.map((t) => t.id));

      const complementary = [
        ...candidates.filter((c) => {
          const cats = index.snapshot.productCategories[c.id] ?? [];
          return !cats.some((id) => currentCats.has(id));
        }),
        ...candidates.filter((c) => !excludeIds.has(c.id)),
        ...candidates,
      ];

      for (const candidate of complementary) {
        if (!seen.has(candidate.id)) {
          picked.push(candidate);
          seen.add(candidate.id);
          if (picked.length >= MAX_ITEMS_PER_CAROUSEL) break;
        }
      }
    }

    return picked
      .slice(0, MAX_ITEMS_PER_CAROUSEL)
      .map((prod) => productEngine.buildTile(index, prod, ctx));
  }

  private async loadCoOccurrenceCounts(
    tenantId: string,
    index: CatalogIndex,
    masterOrStandardId: string
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();

    const normalizeToListableId = (productId: string): string => {
      const p = index.byId.get(productId);
      return p?.masterId ?? productId;
    };

    if (isMockDataMode()) {
      const orders = getMockOrdersForTenant(tenantId);
      for (const order of orders) {
        const listableIds = Array.from(
          new Set((order.items ?? []).map((item) => normalizeToListableId(item.product_id)))
        );
        if (!listableIds.includes(masterOrStandardId)) continue;
        for (const otherId of listableIds) {
          if (otherId !== masterOrStandardId) {
            counts.set(otherId, (counts.get(otherId) ?? 0) + 1);
          }
        }
      }
      return counts;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) return counts;

    const { data, error } = await supabase
      .from('order_items')
      .select('order_id, product_id')
      .eq('tenant_id', tenantId)
      .limit(500);

    if (error || !data) return counts;

    const byOrder = new Map<string, Set<string>>();
    for (const row of data) {
      const set = byOrder.get(row.order_id) ?? new Set<string>();
      set.add(normalizeToListableId(row.product_id));
      byOrder.set(row.order_id, set);
    }

    for (const set of byOrder.values()) {
      if (!set.has(masterOrStandardId)) continue;
      for (const otherId of set) {
        if (otherId !== masterOrStandardId) {
          counts.set(otherId, (counts.get(otherId) ?? 0) + 1);
        }
      }
    }

    return counts;
  }
}

export const recommendationEngine = new RecommendationEngine();
