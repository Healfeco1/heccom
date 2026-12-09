import { useEffect, useState } from 'react';
import type { ProductRecommendations as ProductRecommendationsData, ProductTile } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { ProductTileCard } from '../plp/ProductTileCard';
import { getRecentlyViewed } from './recentlyViewed';

interface ProductRecommendationsProps {
  tenantId: string;
  productId: string;
  slug: string;
}

function HorizontalCarousel({ title, items }: { title: string; items: ProductTile[] }) {
  if (items.length === 0) return null;

  return (
    <section className="space-y-4 border-t border-gray-200 pt-8" aria-label={title}>
      <h2 className="text-lg font-bold text-gray-900 sm:text-xl">{title}</h2>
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
 * Recomendaciones estilo Einstein cargadas bajo demanda al hacer scroll en el PDP:
 * 1. Te podría interesar
 * 2. Recientemente Vistos (100% localStorage por tenant_id)
 * 3. Comprados juntos / Combos
 */
export function ProductRecommendations({
  tenantId,
  productId,
  slug,
}: ProductRecommendationsProps) {
  const [recs, setRecs] = useState<ProductRecommendationsData | null>(null);
  const [recentlyViewed, setRecentlyViewed] = useState<ProductTile[]>([]);

  useEffect(() => {
    setRecentlyViewed(getRecentlyViewed(tenantId, productId));
  }, [tenantId, productId]);

  useEffect(() => {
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
  }, [slug]);

  return (
    <div className="space-y-8">
      {recs && (
        <HorizontalCarousel title="Te podría interesar" items={recs.youMayAlsoLike} />
      )}
      <HorizontalCarousel title="Recientemente vistos" items={recentlyViewed} />
      {recs && (
        <HorizontalCarousel title="Comprados juntos / Combos" items={recs.boughtTogether} />
      )}
    </div>
  );
}

export default ProductRecommendations;
