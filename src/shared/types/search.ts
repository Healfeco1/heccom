import type { ProductTile, ProductType } from './product.js';

export type SearchContext = 'plp' | 'suggestions' | 'admin';

export type SearchSortOption =
  | 'relevance'
  | 'best_sellers'
  | 'newest'
  | 'price_asc'
  | 'price_desc'
  | 'name_asc';

export interface SearchFilters {
  categorySlug?: string;
  brand?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  inStockOnly?: boolean;
  onSaleOnly?: boolean;
  productTypes?: ProductType[];
  attributes?: Record<string, string[]>;
}

export interface SearchPagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface SearchRefinementValue {
  value: string;
  label: string;
  count: number;
  selected: boolean;
  swatchHex?: string | null;
}

export interface SearchRefinement {
  id: string;
  type: 'category' | 'attribute' | 'brand';
  label: string;
  values: SearchRefinementValue[];
}

export interface SearchProductsParams {
  tenantId: string;
  context: SearchContext;
  plpPageSize: number;
  currency?: string;
  locale?: string;
  query?: string;
  page?: number;
  pageSize?: number;
  sort?: SearchSortOption;
  filters?: SearchFilters;
}

export interface SearchProductsResult {
  context: SearchContext;
  query: string;
  sort: SearchSortOption;
  items: ProductTile[];
  pagination: SearchPagination;
  appliedFilters: SearchFilters;
  availableRefinements: SearchRefinement[];
}

export interface SearchSuggestionItem {
  id: string;
  slug: string;
  sku: string;
  name: string;
  thumbUrl: string;
  formattedPrice: string;
}

export interface SearchSuggestionsResult {
  query: string;
  products: SearchSuggestionItem[];
  totalMatches: number;
}
