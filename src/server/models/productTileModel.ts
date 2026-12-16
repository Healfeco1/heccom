import { getDisImageUrl } from '../../shared/helpers/disImageHelper.js';
import type {
  ProductCategoryRank,
  ProductInventory,
  ProductPrice,
  ProductSwatch,
  ProductTile,
  ProductType,
} from '../../shared/types/index.js';

export interface ProductTileSourceRow {
  id: string;
  slug: string;
  sku: string;
  name: string;
  short_description: string | null;
  product_type: ProductType;
  brand: string | null;
  primary_image_path?: string | null;
  secondary_image_path?: string | null;
  category_slugs?: string[];
  price_from?: boolean;
  list_price_cents?: number | null;
  sale_price_cents?: number | null;
  ats?: number | null;
  perpetual?: boolean | null;
  swatches?: ProductSwatch[];
  sold_count?: number;
  category_rank?: ProductCategoryRank | null;
  is_best_seller?: boolean;
}

export function formatCurrency(
  amountCents: number,
  currency = 'MXN',
  locale = 'es-MX'
): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format(amountCents / 100);
}

export function buildProductPrice(
  listPriceCents: number | null | undefined,
  salePriceCents: number | null | undefined,
  currency = 'MXN',
  locale = 'es-MX'
): ProductPrice {
  const normalizedList = typeof listPriceCents === 'number' ? listPriceCents : null;
  const normalizedSale = typeof salePriceCents === 'number' ? salePriceCents : null;
  const onSale =
    normalizedSale !== null &&
    normalizedList !== null &&
    normalizedSale < normalizedList;

  const effectivePriceCents = onSale
    ? normalizedSale!
    : normalizedSale ?? normalizedList ?? 0;

  return {
    currency,
    listPriceCents: normalizedList,
    salePriceCents: normalizedSale,
    effectivePriceCents,
    formattedListPrice:
      normalizedList !== null ? formatCurrency(normalizedList, currency, locale) : null,
    formattedEffectivePrice: formatCurrency(effectivePriceCents, currency, locale),
    onSale,
  };
}

export function buildProductInventory(
  ats: number | null | undefined,
  perpetual: boolean | null | undefined
): ProductInventory {
  const isPerpetual = Boolean(perpetual);
  const available = typeof ats === 'number' ? ats : 0;

  return {
    ats: available,
    perpetual: isPerpetual,
    inStock: isPerpetual || available > 0,
  };
}

/**
 * ViewModel estilo SFRA ProductTileModel.
 * Transforma filas crudas de BD en tiles listos para PLP / recomendaciones usando DIS (`plp`: 450px WebP).
 */
export function buildProductTileModel(
  row: ProductTileSourceRow,
  options: { currency?: string; locale?: string } = {}
): ProductTile {
  const { currency = 'MXN', locale = 'es-MX' } = options;

  return {
    id: row.id,
    slug: row.slug,
    sku: row.sku,
    name: row.name,
    shortDescription: row.short_description,
    productType: row.product_type,
    brand: row.brand,
    imagePath: row.primary_image_path ?? null,
    imageUrl: getDisImageUrl(row.primary_image_path, 'plp'),
    secondaryImagePath: row.secondary_image_path ?? null,
    secondaryImageUrl: row.secondary_image_path
      ? getDisImageUrl(row.secondary_image_path, 'plp')
      : null,
    imageAlt: row.name,
    categorySlugs: row.category_slugs ?? [],
    priceFrom: row.price_from ?? false,
    price: buildProductPrice(row.list_price_cents, row.sale_price_cents, currency, locale),
    inventory: buildProductInventory(row.ats, row.perpetual),
    swatches: row.swatches ?? [],
    soldCount: row.sold_count ?? 0,
    categoryRank: row.category_rank ?? null,
    isBestSeller: Boolean(row.is_best_seller),
  };
}
