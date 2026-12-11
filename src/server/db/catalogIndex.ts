import type { CatalogSnapshot } from './catalogTypes.js';
import type {
  CatalogCategory,
  CatalogMedia,
  CatalogProduct,
} from './catalogTypes.js';

export interface CatalogIndex {
  snapshot: CatalogSnapshot;
  byId: Map<string, CatalogProduct>;
  bySlug: Map<string, CatalogProduct>;
  /** masterId → variantes (cualquier estado; filtrar `isOnline` en storefront). */
  variationsByMaster: Map<string, CatalogProduct[]>;
  mediaByProduct: Map<string, CatalogMedia[]>;
  categoriesById: Map<string, CatalogCategory>;
  categoriesBySlug: Map<string, CatalogCategory>;
  /** slug de categoría → ids de la categoría y sus descendientes. */
  categoryScope: Map<string, Set<string>>;
}

const cache = new WeakMap<CatalogSnapshot, CatalogIndex>();

/** Evalúa si un producto está efectivamente online considerando `onlineFrom` y `onlineTo`. */
export function isProductEffectivelyOnline(
  product: Pick<CatalogProduct, 'isOnline' | 'onlineFrom' | 'onlineTo'>,
  nowMs: number = Date.now()
): boolean {
  if (!product.isOnline) return false;
  if (product.onlineFrom) {
    const fromMs = Date.parse(product.onlineFrom);
    if (Number.isFinite(fromMs) && nowMs < fromMs) return false;
  }
  if (product.onlineTo) {
    const toMs = Date.parse(product.onlineTo);
    if (Number.isFinite(toMs) && nowMs > toMs) return false;
  }
  return true;
}

/** Variantes en línea de un producto master (orden de creación). */
export function getOnlineVariants(index: CatalogIndex, master: CatalogProduct): CatalogProduct[] {
  const now = Date.now();
  return (index.variationsByMaster.get(master.id) ?? []).filter((v) =>
    isProductEffectivelyOnline(v, now)
  );
}

export function getCatalogIndex(snapshot: CatalogSnapshot): CatalogIndex {
  const existing = cache.get(snapshot);
  if (existing) return existing;

  const byId = new Map<string, CatalogProduct>();
  const bySlug = new Map<string, CatalogProduct>();
  const variationsByMaster = new Map<string, CatalogProduct[]>();

  for (const product of snapshot.products) {
    byId.set(product.id, product);
    bySlug.set(product.slug, product);
    if (product.type === 'variation' && product.masterId) {
      const list = variationsByMaster.get(product.masterId) ?? [];
      list.push(product);
      variationsByMaster.set(product.masterId, list);
    }
  }

  const mediaByProduct = new Map<string, CatalogMedia[]>();
  for (const item of snapshot.media) {
    const list = mediaByProduct.get(item.productId) ?? [];
    list.push(item);
    mediaByProduct.set(item.productId, list);
  }
  for (const list of mediaByProduct.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder);
  }

  const categoriesById = new Map(snapshot.categories.map((c) => [c.id, c]));
  const categoriesBySlug = new Map(snapshot.categories.map((c) => [c.slug, c]));

  const categoryScope = new Map<string, Set<string>>();
  for (const category of snapshot.categories) {
    const scope = new Set<string>([category.id]);
    let added = true;
    while (added) {
      added = false;
      for (const candidate of snapshot.categories) {
        if (candidate.parentId && scope.has(candidate.parentId) && !scope.has(candidate.id)) {
          scope.add(candidate.id);
          added = true;
        }
      }
    }
    categoryScope.set(category.slug, scope);
  }

  const index: CatalogIndex = {
    snapshot,
    byId,
    bySlug,
    variationsByMaster,
    mediaByProduct,
    categoriesById,
    categoriesBySlug,
    categoryScope,
  };
  cache.set(snapshot, index);
  return index;
}
