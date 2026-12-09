import { useEffect, useState } from 'react';
import type {
  ProductRecommendations as ProductRecommendationsData,
  ProductTile,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { ProductTileCard } from '../plp/ProductTileCard';
import { getRecentlyViewed } from './recentlyViewed';

interface ProductRecommendationsProps {
  tenantId: string;
  productId: string;
  slug: string;
  showRelatedProducts?: boolean;
  showRecentlyViewed?: boolean;
  showBoughtTogether?: boolean;
}

function HorizontalCarousel({ title, items }: { title: string; items: ProductTile[] }) {
  if (items.length === 0) return null;

  return (
    <section
      className="space-y-4 border-t border-neutral-200 pt-8 dark:border-neutral-800"
      aria-label={title}
    >
      <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 sm:text-xl">
        {title}
      </h2>
      <div className="flex gap-4 overflow-x-auto pb-2 snap-x">
        {items.map((tile) => (
          <div key={tile.id} className="w-44 flex-none snap-start sm:w-52">
            <ProductTileCard tile={tile} />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Recomendaciones estilo Einstein cargadas bajo demanda al hacer scroll en el PDP,
 * respetando en tiempo real las banderas de `tenant_settings.storefront_features`.
 */
export function ProductRecommendations({
  tenantId,
  productId,
  slug,
  showRelatedProducts = true,
  showRecentlyViewed = true,
  showBoughtTogether = true,
}: ProductRecommendationsProps) {
  const [recs, setRecs] = useState<ProductRecommendationsData | null>(null);
  const [recentlyViewed, setRecentlyViewed] = useState<ProductTile[]>([]);

  const needsApi = showRelatedProducts || showBoughtTogether;

  useEffect(() => {
    if (!showRecentlyViewed) {
      setRecentlyViewed([]);
      return;
    }
    setRecentlyViewed(getRecentlyViewed(tenantId, productId));
  }, [tenantId, productId, showRecentlyViewed]);

  useEffect(() => {
    if (!needsApi) {
      setRecs(null);
      return;
    }
    const controller = new AbortController();
    apiFetch<ProductRecommendationsData>(
      `/product/${encodeURIComponent(slug)}/recommendations`,
      { signal: controller.signal }
    )
      .then((data) => setRecs(data))
      .catch((err) => {
        if (!isAbortError(err)) setRecs(null);
      });

    return () => controller.abort();
  }, [slug, needsApi]);

  return (
    <div className="space-y-8">
      {showRelatedProducts && recs && (
        <HorizontalCarousel title="Te podría interesar" items={recs.youMayAlsoLike} />
      )}
      {showRecentlyViewed && (
        <HorizontalCarousel title="Recientemente vistos" items={recentlyViewed} />
      )}
      {showBoughtTogether && recs && (
        <HorizontalCarousel title="Comprados juntos / Combos" items={recs.boughtTogether} />
      )}
    </div>
  );
}

export default ProductRecommendations;
