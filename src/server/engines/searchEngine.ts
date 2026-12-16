import {
  formatAttributeValue,
  getAttributeDisplayType,
  getAttributeLabel,
  getColorHex,
  sortAttributeNames,
} from '../../shared/helpers/attributeDisplay.js';
import { getDisImageUrl } from '../../shared/helpers/disImageHelper.js';
import type {
  SearchFilters,
  SearchProductsParams,
  SearchProductsResult,
  SearchRefinement,
  SearchSortOption,
  SearchSuggestionItem,
  SearchSuggestionsResult,
} from '../../shared/types/index.js';
import { isProductEffectivelyOnline, type CatalogIndex } from '../db/catalogIndex.js';
import type { CatalogProduct } from '../db/catalogTypes.js';
import { inventoryEngine } from './inventoryEngine.js';
import { loadCatalogIndex, productEngine } from './productEngine.js';
import { pricingEngine } from './pricingEngine.js';
import { loadTenantSalesMetrics, type ProductSalesMetric } from './salesMetricsEngine.js';

const DEFAULT_PLP_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 100;
const DEFAULT_SUGGESTIONS_LIMIT = 6;
const SORT_OPTIONS: SearchSortOption[] = [
  'relevance',
  'best_sellers',
  'newest',
  'price_asc',
  'price_desc',
  'name_asc',
];

/**
 * Resuelve el tamaño de página efectivo respetando `tenant_settings.plp_page_size`
 * (por defecto 12) y acotando entre 1 y 100.
 */
export function resolvePageSize(
  requestedPageSize: number | undefined,
  tenantPlpPageSize: number | undefined
): number {
  const tenantDefault =
    typeof tenantPlpPageSize === 'number' && Number.isFinite(tenantPlpPageSize) && tenantPlpPageSize > 0
      ? Math.floor(tenantPlpPageSize)
      : DEFAULT_PLP_PAGE_SIZE;

  const candidate =
    typeof requestedPageSize === 'number' && Number.isFinite(requestedPageSize) && requestedPageSize > 0
      ? Math.floor(requestedPageSize)
      : tenantDefault;

  return Math.min(Math.max(candidate, 1), MAX_PAGE_SIZE);
}

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizePage(page: number | undefined): number {
  return typeof page === 'number' && Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
}

function normalizeSort(sort: SearchSortOption | undefined): SearchSortOption {
  return sort && SORT_OPTIONS.includes(sort) ? sort : 'relevance';
}

// ---------------------------------------------------------------------------
// Candidatos (productos listables) con datos derivados precalculados
// ---------------------------------------------------------------------------
interface Candidate {
  product: CatalogProduct;
  variants: CatalogProduct[];
  categoryIds: Set<string>;
  priceCents: number;
  onSale: boolean;
  inStock: boolean;
  nameNorm: string;
  skuNorm: string;
  searchText: string;
  order: number;
}

type Scope = 'storefront' | 'admin';
const candidateCache: Record<Scope, WeakMap<CatalogIndex, Candidate[]>> = {
  storefront: new WeakMap(),
  admin: new WeakMap(),
};

function getCandidates(index: CatalogIndex, scope: Scope): Candidate[] {
  const hasScheduledProducts = index.snapshot.products.some(
    (p) => Boolean(p.onlineFrom || p.onlineTo)
  );
  if (!hasScheduledProducts) {
    const cached = candidateCache[scope].get(index);
    if (cached) return cached;
  }

  const now = Date.now();
  const candidates: Candidate[] = [];
  index.snapshot.products.forEach((product, order) => {
    if (product.type === 'variation') return;
    if (
      scope === 'storefront' &&
      !(isProductEffectivelyOnline(product, now) && product.isSearchable)
    ) {
      return;
    }

    const allVariants = index.variationsByMaster.get(product.id) ?? [];
    const variants =
      scope === 'storefront'
        ? allVariants.filter((v) => isProductEffectivelyOnline(v, now))
        : allVariants;
    if (product.type === 'master' && variants.length === 0 && scope === 'storefront') return;

    const categoryIds = new Set(index.snapshot.productCategories[product.id] ?? []);
    const categoryNames = [...categoryIds].map((id) => index.categoriesById.get(id)?.name ?? '');
    const attributeValues = variants.flatMap((v) => Object.values(v.variationAttributes));

    const pricing = pricingEngine.resolveProductPricing(index, product);
    const onSale =
      pricing.saleCents !== null &&
      (pricing.listCents === null || pricing.saleCents < pricing.listCents);

    candidates.push({
      product,
      variants,
      categoryIds,
      priceCents: pricing.effectiveCents,
      onSale,
      inStock: inventoryEngine.getProductInventory(index, product).inStock,
      nameNorm: normalizeText(product.name),
      skuNorm: normalizeText(product.sku),
      searchText: normalizeText(
        [
          product.name,
          product.sku,
          ...variants.map((v) => v.sku),
          product.brand ?? '',
          product.shortDescription ?? '',
          ...categoryNames,
          ...attributeValues.map((v) => v.replace(/-/g, ' ')),
        ].join(' ')
      ),
      order,
    });
  });

  candidateCache[scope].set(index, candidates);
  return candidates;
}

function matchesFilters(
  index: CatalogIndex,
  candidate: Candidate,
  filters: SearchFilters,
  tokens: string[]
): boolean {
  if (filters.productTypes?.length && !filters.productTypes.includes(candidate.product.type)) {
    return false;
  }

  if (tokens.length > 0 && !tokens.every((token) => candidate.searchText.includes(token))) {
    return false;
  }

  if (filters.categorySlug) {
    const scope = index.categoryScope.get(filters.categorySlug);
    if (!scope || ![...candidate.categoryIds].some((id) => scope.has(id))) return false;
  }

  if (filters.brand && candidate.product.brand !== filters.brand) return false;
  if (typeof filters.minPriceCents === 'number' && candidate.priceCents < filters.minPriceCents) return false;
  if (typeof filters.maxPriceCents === 'number' && candidate.priceCents > filters.maxPriceCents) return false;
  if (filters.inStockOnly && !candidate.inStock) return false;
  if (filters.onSaleOnly && !candidate.onSale) return false;

  // Atributos (equivalente a `variation_attributes @> {...}` sobre alguna variante):
  // OR dentro de un mismo atributo, AND entre atributos, resueltos sobre la MISMA variante.
  const attributeEntries = Object.entries(filters.attributes ?? {}).filter(([, v]) => v.length > 0);
  if (attributeEntries.length > 0) {
    const ok = candidate.variants.some((variant) =>
      attributeEntries.every(([name, values]) => values.includes(variant.variationAttributes[name]))
    );
    if (!ok) return false;
  }

  return true;
}

function relevanceScore(candidate: Candidate, queryNorm: string, tokens: string[]): number {
  if (!queryNorm) return 0;
  if (candidate.nameNorm === queryNorm) return 100;
  if (candidate.nameNorm.startsWith(queryNorm)) return 80;
  if (candidate.nameNorm.includes(queryNorm)) return 60;
  if (candidate.skuNorm.includes(queryNorm)) return 50;
  if (tokens.every((t) => candidate.nameNorm.includes(t))) return 40;
  return 10;
}

function sortCandidates(
  list: Candidate[],
  sort: SearchSortOption,
  queryNorm: string,
  tokens: string[],
  salesByProductId?: Map<string, ProductSalesMetric>
): Candidate[] {
  const sorted = [...list];
  switch (sort) {
    case 'best_sellers':
      return sorted.sort((a, b) => {
        const soldDiff =
          (salesByProductId?.get(b.product.id)?.soldCount ?? 0) -
          (salesByProductId?.get(a.product.id)?.soldCount ?? 0);
        if (soldDiff !== 0) return soldDiff;
        const revDiff =
          (salesByProductId?.get(b.product.id)?.revenueCents ?? 0) -
          (salesByProductId?.get(a.product.id)?.revenueCents ?? 0);
        return revDiff !== 0 ? revDiff : a.order - b.order;
      });
    case 'newest':
      return sorted.sort(
        (a, b) => b.product.createdAt.localeCompare(a.product.createdAt) || a.order - b.order
      );
    case 'price_asc':
      return sorted.sort((a, b) => a.priceCents - b.priceCents || a.order - b.order);
    case 'price_desc':
      return sorted.sort((a, b) => b.priceCents - a.priceCents || a.order - b.order);
    case 'name_asc':
      return sorted.sort((a, b) => a.product.name.localeCompare(b.product.name, 'es') || a.order - b.order);
    case 'relevance':
    default:
      return sorted.sort(
        (a, b) =>
          relevanceScore(b, queryNorm, tokens) - relevanceScore(a, queryNorm, tokens) || a.order - b.order
      );
  }
}

function buildRefinements(
  index: CatalogIndex,
  candidates: Candidate[],
  filters: SearchFilters,
  tokens: string[]
): SearchRefinement[] {
  const refinements: SearchRefinement[] = [];

  // Categorías (conteo respetando el resto de filtros)
  const categoryValues = [...index.snapshot.categories]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((category) => ({
      value: category.slug,
      label: category.name,
      count: candidates.filter((c) =>
        matchesFilters(index, c, { ...filters, categorySlug: category.slug }, tokens)
      ).length,
      selected: filters.categorySlug === category.slug,
    }))
    .filter((v) => v.count > 0 || v.selected);
  if (categoryValues.length > 0) {
    refinements.push({ id: 'category', type: 'category', label: 'Categoría', values: categoryValues });
  }

  // Atributos de variación (color, talla, sabor, presentación, tamaño)
  const attributeNames = sortAttributeNames(
    Array.from(new Set(candidates.flatMap((c) => c.variants.flatMap((v) => Object.keys(v.variationAttributes)))))
  );
  for (const name of attributeNames) {
    const rawValues = Array.from(
      new Set(candidates.flatMap((c) => c.variants.map((v) => v.variationAttributes[name]).filter(Boolean)))
    );
    const isSwatch = getAttributeDisplayType(name) === 'swatch';
    const values = rawValues
      .map((value) => ({
        value,
        label: formatAttributeValue(name, value),
        count: candidates.filter((c) =>
          matchesFilters(index, c, { ...filters, attributes: { ...filters.attributes, [name]: [value] } }, tokens)
        ).length,
        selected: Boolean(filters.attributes?.[name]?.includes(value)),
        swatchHex: isSwatch ? getColorHex(value) : null,
      }))
      .filter((v) => v.count > 0 || v.selected);
    if (values.length > 0) {
      refinements.push({ id: name, type: 'attribute', label: getAttributeLabel(name), values });
    }
  }

  // Marca (solo si hay más de una)
  const brands = Array.from(new Set(candidates.map((c) => c.product.brand).filter((b): b is string => Boolean(b))));
  if (brands.length > 1) {
    refinements.push({
      id: 'brand',
      type: 'brand',
      label: 'Marca',
      values: brands.map((brand) => ({
        value: brand,
        label: brand,
        count: candidates.filter((c) => matchesFilters(index, c, { ...filters, brand }, tokens)).length,
        selected: filters.brand === brand,
      })),
    });
  }

  return refinements;
}

/**
 * Engine central de búsqueda reutilizable por:
 * - PLP (`/api/search/show`, `/api/search/grid`)
 * - Sugerencias predictivas (`/api/search/suggestions`)
 * - Buscador interno del Business Manager Lite (`/api/admin/products`)
 *
 * Opera sobre el snapshot del catálogo del tenant (mock en memoria o Supabase con caché de 60 s).
 * Nota de escalabilidad: el filtrado/ordenamiento se resuelve en memoria; para catálogos grandes
 * deberá migrarse a consultas SQL (tsvector + JSONB `@>`), manteniendo este mismo contrato.
 */
export class SearchEngine {
  public async searchProducts(params: SearchProductsParams): Promise<SearchProductsResult> {
    const index = await loadCatalogIndex(params.tenantId);
    const sales = await loadTenantSalesMetrics(params.tenantId, index);
    const scope: Scope = params.context === 'admin' ? 'admin' : 'storefront';
    const candidates = getCandidates(index, scope);

    const filters: SearchFilters = params.filters ?? {};
    const queryText = (params.query ?? '').trim();
    const queryNorm = normalizeText(queryText);
    const tokens = queryNorm.split(/\s+/).filter(Boolean);
    const sort = normalizeSort(params.sort);

    const matched = candidates.filter((c) => matchesFilters(index, c, filters, tokens));
    const sorted = sortCandidates(matched, sort, queryNorm, tokens, sales.byProductId);

    const pageSize = resolvePageSize(params.pageSize, params.plpPageSize);
    const totalItems = sorted.length;
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize);
    const page = totalPages === 0 ? 1 : Math.min(normalizePage(params.page), totalPages);
    const offset = (page - 1) * pageSize;

    const ctx = { currency: params.currency, locale: params.locale };
    const items = sorted
      .slice(offset, offset + pageSize)
      .map((c) => productEngine.buildTile(index, c.product, ctx, sales.byProductId.get(c.product.id)));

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
      appliedFilters: filters,
      availableRefinements:
        params.context === 'plp' || params.context === 'admin'
          ? buildRefinements(index, candidates, filters, tokens)
          : [],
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

    const limit = Math.min(Math.max(params.limit ?? DEFAULT_SUGGESTIONS_LIMIT, 1), 20);
    const result = await this.searchProducts({
      tenantId: params.tenantId,
      context: 'suggestions',
      plpPageSize: params.plpPageSize,
      currency: params.currency,
      locale: params.locale,
      query: trimmed,
      page: 1,
      pageSize: limit,
      sort: 'relevance',
    });

    const products: SearchSuggestionItem[] = result.items.map((item) => ({
      id: item.id,
      slug: item.slug,
      sku: item.sku,
      name: item.name,
      thumbUrl: getDisImageUrl(item.imagePath, 'thumb'),
      formattedPrice: item.priceFrom
        ? `Desde ${item.price.formattedEffectivePrice}`
        : item.price.formattedEffectivePrice,
    }));

    return { query: trimmed, products, totalMatches: result.pagination.totalItems };
  }
}

export const searchEngine = new SearchEngine();
