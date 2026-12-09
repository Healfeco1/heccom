export type ProductType = 'standard' | 'master' | 'variation';

export type ProductMediaType = 'image' | 'video';

export interface ProductMedia {
  id: string;
  type: ProductMediaType;
  path: string;
  url: string;
  alt: string;
  swatchValue?: string | null;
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
  swatchImageUrl?: string | null;
  variationId?: string;
}

export interface ProductTile {
  id: string;
  slug: string;
  sku: string;
  name: string;
  shortDescription: string | null;
  productType: ProductType;
  brand: string | null;
  imageUrl: string;
  imageAlt: string;
  price: ProductPrice;
  inventory: ProductInventory;
  swatches: ProductSwatch[];
}

export interface ProductFull extends ProductTile {
  description: string | null;
  masterProductId: string | null;
  variationAttributes: Record<string, string>;
  gallery: ProductMedia[];
  videoUrl: string | null;
  variations: ProductTile[];
}
