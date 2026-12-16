import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';
import { formatCurrencyCents } from '../utils/formatters';

interface BestSellerCategoryRef {
  id?: string;
  slug: string;
  name: string;
}

interface BestSellerRow {
  productId: string;
  slug: string;
  sku: string;
  name: string;
  imageUrl: string;
  isOnline: boolean;
  inStock: boolean;
  ats: number;
  perpetual: boolean;
  priceCents: number;
  soldCount: number;
  soldLabel: string | null;
  revenueCents: number;
  globalRank: number | null;
  categoryRank: {
    position: number;
    categorySlug: string;
    categoryName: string;
  } | null;
  isBestSeller: boolean;
  categories: BestSellerCategoryRef[];
}

interface BestSellersResponse {
  currency: string;
  summary: {
    productsWithSales: number;
    totalUnitsSold: number;
    totalRevenueCents: number;
  };
  categories: BestSellerCategoryRef[];
  items: BestSellerRow[];
}

export function AdminBestSellersPage() {
  const { tenantSlug } = useAdminTenant();
  const [data, setData] = useState<BestSellersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const loadBestSellers = useCallback(
    (opts?: { signal?: AbortSignal; refresh?: boolean }) => {
      setLoading(true);
      setError(null);
      apiFetch<BestSellersResponse>('/admin/catalog/best-sellers', {
        params: {
          ...(search.trim() ? { q: search.trim() } : {}),
          ...(categoryFilter ? { category: categoryFilter } : {}),
          ...(opts?.refresh ? { refresh: '1' } : {}),
        },
        headers: { 'x-tenant-slug': tenantSlug },
        signal: opts?.signal,
      })
        .then((res) => {
          setData(res);
          setLoading(false);
        })
        .catch((err) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudo cargar el ranking de ventas.');
          setLoading(false);
        });
    },
    [tenantSlug, search, categoryFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => loadBestSellers({ signal: controller.signal }), 120);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadBestSellers]);

  const currency = data?.currency ?? 'MXN';
  const items = data?.items ?? [];

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Productos más vendidos
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Ranking real basado únicamente en pedidos pagados o entregados (excluye pendientes y cancelados).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => loadBestSellers({ refresh: true })}
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-40 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            {loading ? 'Actualizando...' : 'Actualizar'}
          </button>
          <Link
            to="/admin/catalog/products"
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            Ir a Productos →
          </Link>
        </div>
      </div>

      {/* KPIs rápidos */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            Productos con ventas
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {data?.summary.productsWithSales ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            Unidades vendidas
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {data?.summary.totalUnitsSold ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            Ingresos acumulados
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {formatCurrencyCents(data?.summary.totalRevenueCents ?? 0, currency)}
          </p>
        </div>
      </div>

      {/* Barra de búsqueda y filtro por categoría */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-white/10 dark:bg-neutral-900">
        <div className="flex min-w-[240px] flex-1 flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre o SKU..."
            className="w-full max-w-md rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-950 dark:text-neutral-100"
          />
          <select
            aria-label="Filtrar por categoría"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-800 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-950 dark:text-neutral-100"
          >
            <option value="">Todas las categorías</option>
            {(data?.categories ?? []).map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>
        <span className="text-xs text-neutral-500 dark:text-neutral-400">
          {items.length} producto{items.length === 1 ? '' : 's'}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Tabla de ranking */}
      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        {loading && !data ? (
          <div className="p-6 text-sm text-neutral-500 dark:text-neutral-400">
            Calculando ranking de productos más vendidos...
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
              Aún no hay productos con ventas pagadas o entregadas.
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              En cuanto se cobren o entreguen pedidos, verás aquí el ranking automático por unidades e ingresos.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
                <tr>
                  <th className="w-16 px-4 py-3">Pos.</th>
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3">Ranking en categoría</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Unidades vendidas</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Ingresos</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Stock ATS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                {items.map((row, idx) => (
                  <tr key={row.productId} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                    <td className="px-4 py-3 font-mono font-bold text-neutral-700 dark:text-neutral-200">
                      #{idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={row.imageUrl}
                          alt={row.name}
                          className="h-10 w-10 flex-none rounded-lg bg-neutral-100 object-cover dark:bg-neutral-800"
                          loading="lazy"
                        />
                        <div className="min-w-0">
                          <Link
                            to={`/admin/catalog/products/${encodeURIComponent(row.productId)}`}
                            className="line-clamp-1 font-semibold text-blue-600 hover:underline dark:text-blue-400"
                          >
                            {row.name}
                          </Link>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                            <span className="font-mono">{row.sku}</span>
                            {row.soldLabel && <span>· {row.soldLabel}</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {row.categoryRank ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {row.categoryRank.position <= 3 && (
                            <span className="rounded bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                              MÁS VENDIDO
                            </span>
                          )}
                          <span className="text-neutral-700 dark:text-neutral-300">
                            {row.categoryRank.position}º en {row.categoryRank.categoryName}
                          </span>
                        </div>
                      ) : (
                        <span className="text-neutral-400">Sin categoría</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-neutral-900 dark:text-neutral-100">
                      {row.soldCount}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatCurrencyCents(row.revenueCents, currency)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-neutral-600 dark:text-neutral-300">
                      {row.perpetual ? 'Perpetuo' : row.ats}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default AdminBestSellersPage;
