import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { SearchPagination, SearchProductsResult, SearchRefinement, ProductTile } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { PlpFilters } from './PlpFilters';
import { Pagination } from './Pagination';
import { ProductTileCard } from './ProductTileCard';
import {
  clearFilters,
  filterSignature,
  pickApiParams,
  readAttributeFilters,
  setSingleParam,
  toggleAttributeValue,
} from './plpParams';

const SORT_LABELS: Record<string, string> = {
  relevance: 'Destacados',
  newest: 'Más nuevos',
  price_asc: 'Precio: menor a mayor',
  price_desc: 'Precio: mayor a menor',
  name_asc: 'Nombre (A-Z)',
};

interface GridResponse {
  items: ProductTile[];
  pagination: SearchPagination;
}

export function PlpPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<ProductTile[]>([]);
  const [pagination, setPagination] = useState<SearchPagination | null>(null);
  const [refinements, setRefinements] = useState<SearchRefinement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const lastSignature = useRef<string | null>(null);

  const query = searchParams.get('q') ?? '';
  const sort = searchParams.get('sort') ?? 'relevance';
  const category = searchParams.get('category');
  const attributeFilters = readAttributeFilters(searchParams);
  const paramsKey = searchParams.toString();

  useEffect(() => {
    const controller = new AbortController();
    const apiParams = pickApiParams(new URLSearchParams(paramsKey));
    const signature = filterSignature(new URLSearchParams(paramsKey));
    // Si solo cambió página u orden, las refinaciones siguen siendo válidas → basta el grid.
    const useGrid = lastSignature.current === signature;

    setLoading(true);
    setError(null);

    const request = useGrid
      ? apiFetch<GridResponse>('/search/grid', { params: apiParams, signal: controller.signal }).then((data) => ({
          ...data,
          availableRefinements: null as SearchRefinement[] | null,
        }))
      : apiFetch<SearchProductsResult>('/search/show', { params: apiParams, signal: controller.signal }).then(
          (data) => ({ items: data.items, pagination: data.pagination, availableRefinements: data.availableRefinements })
        );

    request
      .then((data) => {
        lastSignature.current = signature;
        setItems(data.items);
        setPagination(data.pagination);
        if (data.availableRefinements) setRefinements(data.availableRefinements);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el catálogo');
        setLoading(false);
      });

    return () => controller.abort();
  }, [paramsKey]);

  const update = (next: URLSearchParams) => setSearchParams(next);

  const goToPage = (page: number) => {
    const next = new URLSearchParams(searchParams);
    if (page <= 1) next.delete('page');
    else next.set('page', String(page));
    update(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; remove: () => void }> = [];
    if (query) {
      chips.push({ key: 'q', label: `"${query}"`, remove: () => update(setSingleParam(searchParams, 'q', null)) });
    }
    for (const refinement of refinements) {
      for (const value of refinement.values) {
        if (!value.selected) continue;
        chips.push({
          key: `${refinement.id}:${value.value}`,
          label: value.label,
          remove: () => {
            if (refinement.type === 'category') update(setSingleParam(searchParams, 'category', null));
            else if (refinement.type === 'brand') update(setSingleParam(searchParams, 'brand', null));
            else update(toggleAttributeValue(searchParams, refinement.id, value.value));
          },
        });
      }
    }
    return chips;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refinements, paramsKey]);

  const categoryName = refinements
    .find((r) => r.type === 'category')
    ?.values.find((v) => v.value === category)?.label;
  const title = query ? `Resultados para "${query}"` : (categoryName ?? 'Catálogo');
  const hasFilters = activeChips.length > 0 || Object.keys(attributeFilters).length > 0;

  const filtersPanel = (
    <PlpFilters
      refinements={refinements}
      onSelectCategory={(slug, selected) => update(setSingleParam(searchParams, 'category', selected ? null : slug))}
      onToggleAttribute={(name, value) => update(toggleAttributeValue(searchParams, name, value))}
      onSelectBrand={(brand, selected) => update(setSingleParam(searchParams, 'brand', selected ? null : brand))}
    />
  );

  return (
    <section>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
          {pagination && (
            <p className="text-sm text-gray-500">
              {pagination.totalItems} {pagination.totalItems === 1 ? 'producto' : 'productos'}
              {pagination.totalPages > 1 && ` · Página ${pagination.page} de ${pagination.totalPages}`}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFiltersOpen((open) => !open)}
            aria-expanded={filtersOpen}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 lg:hidden"
          >
            Filtros{activeChips.length > 0 ? ` (${activeChips.length})` : ''}
          </button>
          <label className="sr-only" htmlFor="plp-sort">
            Ordenar por
          </label>
          <select
            id="plp-sort"
            value={sort}
            onChange={(e) => update(setSingleParam(searchParams, 'sort', e.target.value === 'relevance' ? null : e.target.value))}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
          >
            {Object.entries(SORT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeChips.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.remove}
              className="flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-200"
            >
              {chip.label} <span aria-hidden>×</span>
              <span className="sr-only">Quitar filtro</span>
            </button>
          ))}
          {hasFilters && (
            <button
              type="button"
              onClick={() => update(clearFilters(searchParams))}
              className="text-xs font-medium text-gray-500 underline"
            >
              Limpiar todo
            </button>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-8 lg:grid-cols-[220px_1fr]">
        <aside className={`${filtersOpen ? 'block' : 'hidden'} lg:block`}>{filtersPanel}</aside>

        <div>
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}

          {!error && loading && items.length === 0 && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4" aria-busy="true">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="animate-pulse">
                  <div className="aspect-square rounded-xl bg-gray-100" />
                  <div className="mt-3 h-4 w-3/4 rounded bg-gray-100" />
                  <div className="mt-2 h-4 w-1/3 rounded bg-gray-100" />
                </div>
              ))}
            </div>
          )}

          {!error && !loading && items.length === 0 && (
            <div className="rounded-xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500">
              No encontramos productos con esos filtros.
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => update(clearFilters(searchParams))}
                  className="mt-3 block w-full font-medium text-gray-900 underline"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          )}

          {items.length > 0 && (
            <div
              className={`grid grid-cols-2 gap-x-4 gap-y-8 transition-opacity md:grid-cols-3 xl:grid-cols-4 ${
                loading ? 'opacity-50' : ''
              }`}
            >
              {items.map((tile, i) => (
                <ProductTileCard key={tile.id} tile={tile} eager={i < 4} />
              ))}
            </div>
          )}

          {pagination && <Pagination page={pagination.page} totalPages={pagination.totalPages} onChange={goToPage} />}
        </div>
      </div>
    </section>
  );
}

export default PlpPage;
