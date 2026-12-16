export type ProductType = 'standard' | 'master' | 'variation';

export type ProductMediaType = 'image' | 'video';

export interface ProductMedia {
  id: string;
  type: ProductMediaType;
  path: string;
  url: string;
  alt: string;
  swatchValue?: string | null;
  /** Filtro por atributos de variación (ej. {"color":"negro"}). Vacío = aplica a todas las variantes. */
  variationFilter: Record<string, string>;
  sortOrder: number;
}

export interface ProductPrice {
  currency: string;
  listPriceCents: number | null;
  salePriceCents: number | null;
  effectivePriceCents: number;
  formattedListPrice: string | null;
  formattedEffectivePrice: string;
  onSale: boolean;
}

export interface ProductInventory {
  ats: number;
  perpetual: boolean;
  inStock: boolean;
}

export interface ProductSwatch {
  attributeName: string;
  value: string;
  label: string;
  selectable: boolean;
  selected: boolean;
  swatchHex?: string | null;
  swatchImagePath?: string | null;
  swatchImageUrl?: string | null;
  variationId?: string;
}

export interface ProductAttributeValue {
  value: string;
  label: string;
  swatchHex: string | null;
  selected: boolean;
  /** Existe una variante con este valor combinado con el resto de la selección actual. */
  selectable: boolean;
  /** La variante resultante tiene existencias (ATS > 0 o perpetual). */
  inStock: boolean;
}

export interface ProductAttributeGroup {
  id: string;
  label: string;
  displayType: 'swatch' | 'button';
  values: ProductAttributeValue[];
}

export interface ProductCategoryRef {
  slug: string;
  name: string;
}

export interface ProductCategoryRank {
  position: number;
  categorySlug: string;
  categoryName: string;
}

export interface ProductTile {
  id: string;
  slug: string;
  sku: string;
  name: string;
  shortDescription: string | null;
  productType: ProductType;
  brand: string | null;
  /** Ruta cruda en Storage (el cliente la transforma con disImageHelper). */
  imagePath: string | null;
  imageUrl: string;
  secondaryImagePath?: string | null;
  secondaryImageUrl?: string | null;
  imageAlt: string;
  categorySlugs: string[];
  price: ProductPrice;
  /** `true` cuando el precio mostrado es el mínimo de varias variantes ("desde"). */
  priceFrom: boolean;
  inventory: ProductInventory;
  swatches: ProductSwatch[];
  /** Unidades vendidas en pedidos pagados/completados (0 si no tiene ventas). */
  soldCount?: number;
  /** Posición en el ranking de su categoría (si tiene al menos 1 venta). */
  categoryRank?: ProductCategoryRank | null;
  /** `true` cuando está en el Top 3 de su categoría con al menos 1 venta. */
  isBestSeller?: boolean;
}

export interface ProductFull extends ProductTile {
  description: string | null;
  masterProductId: string | null;
  /** ID de la variante resuelta (o del producto standard). Usado por el carrito en Fase 3. */
  variantId: string;
  variationAttributes: Record<string, string>;
  selectedAttributes: Record<string, string>;
  attributes: ProductAttributeGroup[];
  categories: ProductCategoryRef[];
  gallery: ProductMedia[];
  videoUrl: string | null;
}
