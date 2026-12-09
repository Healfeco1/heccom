import { getDisImageUrl } from '../../shared/helpers/disImageHelper.js';
import type {
  ProductAttributeGroup,
  ProductCategoryRef,
  ProductFull,
  ProductMedia,
  ProductSwatch,
} from '../../shared/types/index.js';
import {
  buildProductTileModel,
  type ProductTileSourceRow,
} from './productTileModel.js';

export interface ProductFullSourceRow extends ProductTileSourceRow {
  description?: string | null;
  master_product_id?: string | null;
  variant_id: string;
  variation_attributes?: Record<string, string>;
  selected_attributes?: Record<string, string>;
  attributes?: ProductAttributeGroup[];
  categories?: ProductCategoryRef[];
  video_path?: string | null;
  gallery?: Array<{
    id: string;
    type: 'image' | 'video';
    path: string;
    alt?: string | null;
    swatch_value?: string | null;
    variation_filter?: Record<string, string>;
    sort_order?: number;
  }>;
}

/**
 * ViewModel de PDP (`standard`, `master` + variante seleccionada).
 * Galería con perfil DIS `pdp` (1000px WebP).
 */
export function createProductFullModel(
  row: ProductFullSourceRow,
  options: { currency?: string; locale?: string } = {}
): ProductFull {
  const tile = buildProductTileModel(row, options);
  const attributes = row.attributes ?? [];

  const gallery: ProductMedia[] = (row.gallery ?? [])
    .filter((media) => media.type === 'image')
    .map((media, index) => ({
      id: media.id,
      type: media.type,
      path: media.path,
      url: getDisImageUrl(media.path, 'pdp'),
      alt: media.alt ?? row.name,
      swatchValue: media.swatch_value ?? null,
      variationFilter: media.variation_filter ?? {},
      sortOrder: media.sort_order ?? index,
    }));

  const colorGroup = attributes.find((group) => group.displayType === 'swatch');
  const swatches: ProductSwatch[] = colorGroup
    ? colorGroup.values.map((value) => ({
        attributeName: colorGroup.id,
        value: value.value,
        label: value.label,
        selectable: value.selectable,
        selected: value.selected,
        swatchHex: value.swatchHex,
      }))
    : [];

  return {
    ...tile,
    imageUrl: getDisImageUrl(gallery[0]?.path ?? row.primary_image_path, 'pdp'),
    imagePath: gallery[0]?.path ?? row.primary_image_path ?? null,
    swatches,
    description: row.description ?? null,
    masterProductId: row.master_product_id ?? null,
    variantId: row.variant_id,
    variationAttributes: row.variation_attributes ?? {},
    selectedAttributes: row.selected_attributes ?? {},
    attributes,
    categories: row.categories ?? [],
    gallery,
    videoUrl: row.video_path ?? null,
  };
}
