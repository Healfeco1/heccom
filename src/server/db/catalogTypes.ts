import type {
  Campaign,
  Coupon,
  ProductType,
  Promotion,
  Review,
  Tenant,
  TenantSettings,
} from '../../shared/types/index.js';

export interface CatalogProduct {
  id: string;
  type: ProductType;
  masterId: string | null;
  sku: string;
  slug: string;
  name: string;
  shortDescription: string | null;
  description: string | null;
  brand: string | null;
  primaryImagePath: string | null;
  videoPath: string | null;
  variationAttributes: Record<string, string>;
  isOnline: boolean;
  onlineFrom?: string | null;
  onlineTo?: string | null;
  isSearchable: boolean;
  primaryCategoryId?: string | null;
  recommendedProductIds?: string[];
  customAttributes?: Record<string, unknown>;
  createdAt: string;
}

export interface CatalogCategory {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  description: string | null;
  imagePath: string | null;
  sortOrder: number;
}

export interface CatalogMedia {
  id: string;
  productId: string;
  type: 'image' | 'video';
  path: string;
  alt: string | null;
  title?: string | null;
  swatchValue: string | null;
  variationFilter: Record<string, string>;
  sortOrder: number;
}

export interface CatalogInventory {
  productId: string;
  /** Equivale a la columna generada `inventory_records.ats` (allocation - reserved). */
  atsQuantity: number;
  perpetual: boolean;
  lowStockThreshold?: number | null;
}

export interface CatalogPrice {
  productId: string;
  listCents: number | null;
  saleCents: number | null;
}

/** Fotografía completa del catálogo de un tenant (fuente única para los engines). */
export interface CatalogSnapshot {
  tenantId: string;
  categories: CatalogCategory[];
  products: CatalogProduct[];
  /** productId → categoryIds */
  productCategories: Record<string, string[]>;
  media: CatalogMedia[];
  /** productId → inventario */
  inventory: Record<string, CatalogInventory>;
  /** productId → precios resueltos desde pricebooks `list` / `sale` */
  prices: Record<string, CatalogPrice>;
}

export interface SeedTenantData {
  tenant: Tenant;
  settings: TenantSettings;
  catalog: CatalogSnapshot;
  campaigns: Campaign[];
  promotions: Promotion[];
  coupons: Coupon[];
  reviews: Review[];
}
