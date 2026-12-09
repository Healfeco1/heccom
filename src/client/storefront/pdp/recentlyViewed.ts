import type { ProductFull, ProductTile } from '@shared/types/index';

const STORAGE_PREFIX = 'heccom.recentlyViewed.';
const MAX_RECENT_ITEMS = 8;

function storageKey(tenantId: string): string {
  return `${STORAGE_PREFIX}${tenantId}`;
}

export function getRecentlyViewed(tenantId: string, excludeProductId?: string): ProductTile[] {
  if (typeof window === 'undefined' || !tenantId) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(tenantId));
    if (!raw) return [];
    const list = JSON.parse(raw) as ProductTile[];
    if (!Array.isArray(list)) return [];
    return excludeProductId ? list.filter((item) => item.id !== excludeProductId) : list;
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(tenantId: string, product: ProductFull): void {
  if (typeof window === 'undefined' || !tenantId) return;

  const tile: ProductTile = {
    id: product.id,
    slug: product.slug,
    sku: product.sku,
    name: product.name,
    shortDescription: product.shortDescription,
    productType: product.productType,
    brand: product.brand,
    imagePath: product.imagePath,
    imageUrl: product.imageUrl,
    secondaryImagePath: product.secondaryImagePath ?? null,
    secondaryImageUrl: product.secondaryImageUrl ?? null,
    imageAlt: product.imageAlt,
    categorySlugs: product.categorySlugs,
    price: product.price,
    priceFrom: product.priceFrom,
    inventory: product.inventory,
    swatches: product.swatches,
  };

  try {
    const existing = getRecentlyViewed(tenantId).filter((item) => item.id !== tile.id);
    const next = [tile, ...existing].slice(0, MAX_RECENT_ITEMS);
    window.localStorage.setItem(storageKey(tenantId), JSON.stringify(next));
  } catch {
    // Ignorar si localStorage no está disponible
  }
}
