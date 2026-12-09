import { getDisImageUrl } from '../../shared/helpers/disImageHelper.js';
import type { ProductFull, ProductMedia } from '../../shared/types/index.js';
import {
  buildProductTileModel,
  type ProductTileSourceRow,
} from './productTileModel.js';

export interface ProductFullSourceRow extends ProductTileSourceRow {
  description: string | null;
  master_product_id: string | null;
  variation_attributes: Record<string, string> | null;
  video_path?: string | null;
  media?: Array<{
    id: string;
    media_type: 'image' | 'video';
    storage_path: string;
    alt_text: string | null;
    swatch_value: string | null;
    sort_order: number;
  }>;
  variations?: ProductTileSourceRow[];
}

/**
 * ViewModel skeleton estilo SFRA ProductFullModel para el PDP.
 * Utiliza DIS con perfil `pdp` (1000px WebP) para la galería principal.
 */
export function buildProductFullModel(
  row: ProductFullSourceRow,
  options: { currency?: string; locale?: string } = {}
): ProductFull {
  const tile = buildProductTileModel(row, options);

  const gallery: ProductMedia[] = (row.media ?? []).map((item) => ({
    id: item.id,
    type: item.media_type,
    path: item.storage_path,
    url:
      item.media_type === 'image'
        ? getDisImageUrl(item.storage_path, 'pdp')
        : item.storage_path,
    alt: item.alt_text || row.name,
    swatchValue: item.swatch_value,
    sortOrder: item.sort_order,
  }));

  return {
    ...tile,
    imageUrl: getDisImageUrl(row.primary_image_path, 'pdp'),
    description: row.description,
    masterProductId: row.master_product_id,
    variationAttributes: row.variation_attributes ?? {},
    gallery,
    videoUrl: row.video_path ?? null,
    variations: (row.variations ?? []).map((v) => buildProductTileModel(v, options)),
  };
}
