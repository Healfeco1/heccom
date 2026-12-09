import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type {
  ProductTile,
  SearchPagination,
  SearchProductsResult,
  SearchRefinement,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useTenant } from '../../core/store';
import { Pagination } from './Pagination';
import { PlpFilterBar, PlpMobileFilterDrawer } from './PlpFilters';
import { ProductTileCard } from './ProductTileCard';
import {
  clearFilters,
  filterSignature,
  pickApiParams,
  readAttributeFilters,
  setPriceRangeParams,
  setSingleParam,
  toggleAttributeValue,
} from './plpParams';

const ReviewsSection = lazy(() => import('../reviews/ReviewsSection'));

const SORT_LABELS: Record<string, string> = {
  relevance: 'Destacados',
  newest: 'Más nuevos',
  price_asc: 'Precio: menor a mayor',
  price_desc: 'Precio: mayor a menor',
  name_asc: 'Nombre (A-Z)',
};

const PAGE_SIZE_OPTIONS = [12, 24, 36, 48];

interface GridResponse {
  items: ProductTile[];
  pagination: SearchPagination;
}

export function PlpPage() {
  const { tenant } = useTenant();
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<ProductTile[]>([]);
  const [pagination, setPagination] = useState<SearchPagination | null>(null);
  const [refinements, setRefinements] = useState<SearchRefinement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [desktopCols, setDesktopCols] = useState<3 | 4>(4);
  const [showReviews, setShowReviews] = useState(false);
  const reviewsAnchorRef = useRef<HTMLDivElement>(null);
  const lastSignature = useRef<string | null>(null);

  const query = searchParams.get('q') ?? '';
  const sort = searchParams.get('sort') ?? 'relevance';
  const minPrice = searchParams.get('minPrice') ?? '';
  const maxPrice = searchParams.get('maxPrice') ?? '';
  const onSaleOnly = searchParams.get('onSale') === 'true';
  const defaultPageSize = tenant?.plpPageSize ?? 12;
  const currentPageSize = Number(searchParams.get('pageSize') || defaultPageSize);
  const attributeFilters = readAttributeFilters(searchParams);
  const paramsKey = searchParams.toString();

  // Lazy mount de reseñas de la tienda solo al hacer scroll hacia abajo
  useEffect(() => {
    const node = reviewsAnchorRef.current;
    if (!node || showReviews) return;
    if (!('IntersectionObserver' in window)) {
      setShowReviews(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShowReviews(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [showReviews]);

  useEffect(() => {
    const controller = new AbortController();
    const apiParams = pickApiParams(new URLSearchParams(paramsKey));
    const signature = filterSignature(new URLSearchParams(paramsKey));
    const useGrid = lastSignature.current === signature;

    setLoading(true);
    setError(null);

    const request = useGrid
      ? apiFetch<GridResponse>('/search/grid', { params: apiParams, signal: controller.signal }).then(
          (data) => ({
            ...data,
            availableRefinements: null as SearchRefinement[] | null,
          })
        )
      : apiFetch<SearchProductsResult>('/search/show', {
          params: apiParams,
          signal: controller.signal,
        }).then((data) => ({
          items: data.items,
          pagination: data.pagination,
          availableRefinements: data.availableRefinements,
        }));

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

  const pageSizeOptions = useMemo(() => {
    const set = new Set<number>([defaultPageSize, ...PAGE_SIZE_OPTIONS]);
    return Array.from(set).sort((a, b) => a - b);
  }, [defaultPageSize]);

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; remove: () => void }> = [];
    if (query) {
      chips.push({
        key: 'q',
        label: `"${query}"`,
        remove: () => update(setSingleParam(searchParams, 'q', null)),
      });
    }
    if (onSaleOnly) {
      chips.push({
        key: 'onSale',
        label: 'Solo en oferta',
        remove: () => update(setSingleParam(searchParams, 'onSale', null)),
      });
    }
    if (minPrice || maxPrice) {
      const label =
        minPrice && maxPrice
          ? `$${minPrice} - $${maxPrice}`
          : minPrice
            ? `Desde $${minPrice}`
            : `Hasta $${maxPrice}`;
      chips.push({
        key: 'price',
        label,
        remove: () => update(setPriceRangeParams(searchParams, null, null)),
      });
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

  const hasFilters = activeChips.length > 0 || Object.keys(attributeFilters).length > 0;

  const gridClass =
    desktopCols === 3
      ? 'grid-cols-2 md:grid-cols-3'
      : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4';

  const sharedFilterProps = {
    refinements,
    minPrice,
    maxPrice,
    onSaleOnly,
    onSelectCategory: (slug: string, selected: boolean) =>
      update(setSingleParam(searchParams, 'category', selected ? null : slug)),
    onToggleAttribute: (name: string, value: string) =>
      update(toggleAttributeValue(searchParams, name, value)),
    onSelectBrand: (brand: string, selected: boolean) =>
      update(setSingleParam(searchParams, 'brand', selected ? null : brand)),
    onApplyPriceRange: (min: string, max: string) =>
      update(setPriceRangeParams(searchParams, min, max)),
    onToggleOnSale: (checked: boolean) =>
      update(setSingleParam(searchParams, 'onSale', checked ? 'true' : null)),
  };

  return (
    <section className="space-y-10">
      <div className="space-y-4">
        {/* Barra horizontal superior sticky de filtros (izq) y controles de vista/orden (der) */}
        <div
          style={{ top: 'var(--storefront-header-height, 104px)' }}
          className="sticky z-20 -mx-4 -mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-white/10 dark:bg-neutral-950/95 sm:-mx-6 sm:px-6"
        >
          <div className="flex items-center gap-2">
            {/* Botón móvil que abre el drawer de filtros */}
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              aria-expanded={mobileFiltersOpen}
              className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-4 py-1.5 text-sm font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 lg:hidden"
            >
              <span>Filtros</span>
              {activeChips.length > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-neutral-900 px-1 text-xs font-bold text-white dark:bg-white dark:text-neutral-900">
                  {activeChips.length}
                </span>
              )}
            </button>

            {/* Barra de dropdowns horizontales en desktop */}
            <PlpFilterBar {...sharedFilterProps} />
          </div>

          {/* Controles de cantidad, grid 3x3 / 4x4 y ordenamiento */}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="plp-page-size">
              Productos por página
            </label>
            <select
              id="plp-page-size"
              value={currentPageSize}
              onChange={(e) => {
                const chosen = Number(e.target.value);
                update(
                  setSingleParam(
                    searchParams,
                    'pageSize',
                    chosen === defaultPageSize ? null : String(chosen)
                  )
                );
              }}
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  Ver {size}
                </option>
              ))}
            </select>

            <div
              className="hidden items-center overflow-hidden rounded-lg border border-neutral-300 dark:border-white/15 lg:inline-flex"
              role="group"
              aria-label="Columnas de la grilla"
            >
              <button
                type="button"
                onClick={() => setDesktopCols(3)}
                aria-pressed={desktopCols === 3}
                className={`px-2.5 py-1.5 text-xs font-semibold transition ${
                  desktopCols === 3
                    ? 'bg-neutral-900 text-white dark:bg-white/15 dark:text-white'
                    : 'bg-white text-neutral-600 hover:bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                3×3
              </button>
              <button
                type="button"
                onClick={() => setDesktopCols(4)}
                aria-pressed={desktopCols === 4}
                className={`px-2.5 py-1.5 text-xs font-semibold transition ${
                  desktopCols === 4
                    ? 'bg-neutral-900 text-white dark:bg-white/15 dark:text-white'
                    : 'bg-white text-neutral-600 hover:bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                4×4
              </button>
            </div>

            <label className="sr-only" htmlFor="plp-sort">
              Ordenar por
            </label>
            <select
              id="plp-sort"
              value={sort}
              onChange={(e) =>
                update(
                  setSingleParam(
                    searchParams,
                    'sort',
                    e.target.value === 'relevance' ? null : e.target.value
                  )
                )
              }
              className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
            >
              {Object.entries(SORT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Chips de filtros activos */}
        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.remove}
                className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              >
                <span>{chip.label}</span>
                <span aria-hidden="true">×</span>
                <span className="sr-only">Quitar filtro {chip.label}</span>
              </button>
            ))}
            {hasFilters && (
              <button
                type="button"
                onClick={() => update(clearFilters(searchParams))}
                className="text-xs font-semibold text-neutral-600 underline hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        )}

        {/* Grilla de productos al 100% del ancho */}
        <div className="pt-2">
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}

          {!error && loading && items.length === 0 && (
            <div className={`grid gap-x-4 gap-y-8 ${gridClass}`} aria-busy="true">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="animate-pulse">
                  <div className="aspect-square rounded-xl bg-neutral-100 dark:bg-neutral-900" />
                  <div className="mt-3 h-4 w-3/4 rounded bg-neutral-100 dark:bg-neutral-900" />
                  <div className="mt-2 h-4 w-1/3 rounded bg-neutral-100 dark:bg-neutral-900" />
                </div>
              ))}
            </div>
          )}

          {!error && !loading && items.length === 0 && (
            <div className="rounded-xl border border-dashed border-neutral-300 p-10 text-center text-sm text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
              No encontramos productos con esos filtros.
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => update(clearFilters(searchParams))}
                  className="mt-3 block w-full font-medium text-neutral-900 underline dark:text-neutral-100"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          )}

          {items.length > 0 && (
            <div
              className={`grid gap-x-4 gap-y-8 transition-opacity ${gridClass} ${
                loading ? 'opacity-50' : ''
              }`}
            >
              {items.map((tile, i) => (
                <ProductTileCard key={tile.id} tile={tile} eager={i < 4} />
              ))}
            </div>
          )}

          {pagination && (
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              onChange={goToPage}
            />
          )}
        </div>
      </div>

      {/* Drawer móvil de filtros */}
      <PlpMobileFilterDrawer
        {...sharedFilterProps}
        isOpen={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        onClearAll={() => update(clearFilters(searchParams))}
        hasFilters={hasFilters}
      />

      {/* Opiniones de la tienda cargadas bajo demanda al entrar al viewport */}
      {tenant?.storefrontFeatures?.show_reviews !== false && (
        <div ref={reviewsAnchorRef}>
          {showReviews && (
            <Suspense fallback={null}>
              <ReviewsSection title="Opiniones de nuestros clientes" />
            </Suspense>
          )}
        </div>
      )}
    </section>
  );
}

export default PlpPage;
