import { getDisImageUrl } from '../../shared/helpers/disImageHelper.js';
import type {
  ProductType,
  SearchFilters,
  SearchProductsParams,
  SearchProductsResult,
  SearchSortOption,
  SearchSuggestionItem,
  SearchSuggestionsResult,
} from '../../shared/types/index.js';
import { getSupabaseAdminClient } from '../db/supabaseClient.js';
import { AppError } from '../middlewares/errorHandler.js';
import {
  buildProductTileModel,
  type ProductTileSourceRow,
} from '../models/productTileModel.js';

const DEFAULT_PLP_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 100;
const DEFAULT_SUGGESTIONS_LIMIT = 6;

interface ProductDbRow {
  id: string;
  slug: string;
  sku: string;
  name: string;
  short_description: string | null;
  product_type: ProductType;
  brand: string | null;
  primary_image_path: string | null;
}

/**
 * Resuelve el tamaño de página efectivo respetando `tenant_settings.plp_page_size`
 * (por defecto 12) y acotando entre 1 y 100.
 */
export function resolvePageSize(
  requestedPageSize: number | undefined,
  tenantPlpPageSize: number | undefined
): number {
  const tenantDefault =
    typeof tenantPlpPageSize === 'number' &&
    Number.isFinite(tenantPlpPageSize) &&
    tenantPlpPageSize > 0
      ? Math.floor(tenantPlpPageSize)
      : DEFAULT_PLP_PAGE_SIZE;

  const candidate =
    typeof requestedPageSize === 'number' &&
    Number.isFinite(requestedPageSize) &&
    requestedPageSize > 0
      ? Math.floor(requestedPageSize)
      : tenantDefault;

  return Math.min(Math.max(candidate, 1), MAX_PAGE_SIZE);
}

function normalizePage(page: number | undefined): number {
  if (typeof page !== 'number' || !Number.isFinite(page) || page < 1) {
    return 1;
  }
  return Math.floor(page);
}

function normalizeSort(sort: SearchSortOption | undefined): SearchSortOption {
  const allowed: SearchSortOption[] = [
    'relevance',
    'newest',
    'price_asc',
    'price_desc',
    'name_asc',
  ];
  return sort && allowed.includes(sort) ? sort : 'relevance';
}

function buildEmptySearchResult(
  params: SearchProductsParams,
  page: number,
  pageSize: number,
  sort: SearchSortOption,
  appliedFilters: SearchFilters
): SearchProductsResult {
  return {
    context: params.context,
    query: (params.query ?? '').trim(),
    sort,
    items: [],
    pagination: {
      page,
      pageSize,
      totalItems: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: page > 1,
    },
    appliedFilters,
    availableRefinements: [],
  };
}

/**
 * Engine central de búsqueda reutilizable por:
 * - PLP (`/api/search/show`, `/api/search/grid`)
 * - Sugerencias predictivas (`/api/search/suggestions`)
 * - Buscador interno del Business Manager Lite (`/api/admin/products`)
 */
export class SearchEngine {
  public async searchProducts(
    params: SearchProductsParams
  ): Promise<SearchProductsResult> {
    const page = normalizePage(params.page);
    const pageSize = resolvePageSize(params.pageSize, params.plpPageSize);
    const offset = (page - 1) * pageSize;
    const sort = normalizeSort(params.sort);
    const queryText = (params.query ?? '').trim();
    const appliedFilters: SearchFilters = params.filters ?? {};
    const currency = params.currency ?? 'MXN';
    const locale = params.locale ?? 'es-MX';

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return buildEmptySearchResult(params, page, pageSize, sort, appliedFilters);
    }

    let dbQuery = supabase
      .from('products')
      .select(
        'id, slug, sku, name, short_description, product_type, brand, primary_image_path',
        { count: 'exact' }
      )
      .eq('tenant_id', params.tenantId);

    // En Storefront (PLP y sugerencias) solo productos activos y buscables;
    // las variaciones individuales no se listan como tarjetas independientes por defecto.
    if (params.context !== 'admin') {
      dbQuery = dbQuery.eq('is_online', true).eq('is_searchable', true);
      if (!appliedFilters.productTypes?.length) {
        dbQuery = dbQuery.in('product_type', ['standard', 'master']);
      }
    }

    if (appliedFilters.productTypes?.length) {
      dbQuery = dbQuery.in('product_type', appliedFilters.productTypes);
    }

    if (appliedFilters.brand) {
      dbQuery = dbQuery.eq('brand', appliedFilters.brand);
    }

    if (queryText.length > 0) {
      const sanitizedPattern = queryText.replace(/[%_]/g, '\\$&');
      dbQuery = dbQuery.or(
        `name.ilike.%${sanitizedPattern}%,sku.ilike.%${sanitizedPattern}%`
      );
    }

    switch (sort) {
      case 'name_asc':
        dbQuery = dbQuery.order('name', { ascending: true });
        break;
      case 'newest':
        dbQuery = dbQuery.order('created_at', { ascending: false });
        break;
      case 'price_asc':
      case 'price_desc':
      case 'relevance':
      default:
        // TODO (Fase 2): Ordenamiento por precio efectivo desde pricebook_entries y ranking ts_rank
        dbQuery = dbQuery.order('created_at', { ascending: false });
        break;
    }

    const { data, count, error } = await dbQuery.range(
      offset,
      offset + pageSize - 1
    );

    if (error) {
      throw new AppError(
        500,
        'SEARCH_QUERY_FAILED',
        'No se pudo ejecutar la búsqueda de productos',
        { message: error.message }
      );
    }

    const rows = (data ?? []) as ProductDbRow[];
    const totalItems = count ?? rows.length;
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize);

    const items = rows.map((row) => {
      const sourceRow: ProductTileSourceRow = {
        ...row,
        list_price_cents: null,
        sale_price_cents: null,
        ats: 0,
        perpetual: false,
        swatches: [],
      };
      return buildProductTileModel(sourceRow, { currency, locale });
    });

    return {
      context: params.context,
      query: queryText,
      sort,
      items,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
      appliedFilters,
      availableRefinements: [],
    };
  }

  public async getSearchSuggestions(params: {
    tenantId: string;
    plpPageSize: number;
    query: string;
    limit?: number;
    currency?: string;
    locale?: string;
  }): Promise<SearchSuggestionsResult> {
    const trimmed = params.query.trim();
    if (!trimmed) {
      return { query: '', products: [], totalMatches: 0 };
    }

    const limit = Math.min(
      Math.max(params.limit ?? DEFAULT_SUGGESTIONS_LIMIT, 1),
      20
    );

    const result = await this.searchProducts({
      tenantId: params.tenantId,
      context: 'suggestions',
      plpPageSize: params.plpPageSize,
      currency: params.currency,
      locale: params.locale,
      query: trimmed,
      page: 1,
      pageSize: limit,
    });

    const products: SearchSuggestionItem[] = result.items.map((item) => ({
      id: item.id,
      slug: item.slug,
      sku: item.sku,
      name: item.name,
      thumbUrl: getDisImageUrl(item.imageUrl, 'thumb'),
      formattedPrice: item.price.formattedEffectivePrice,
    }));

    return {
      query: trimmed,
      products,
      totalMatches: result.pagination.totalItems,
    };
  }
}

export const searchEngine = new SearchEngine();
