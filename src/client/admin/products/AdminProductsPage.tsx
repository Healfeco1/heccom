import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { ProductType } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface AdminProductRow {
  id: string;
  sku: string;
  slug: string;
  name: string;
  productType: ProductType;
  masterId: string | null;
  masterSku: string | null;
  masterName: string | null;
  categories: Array<{ id: string; slug: string; name: string }>;
  isCategorized: boolean;
  listCents: number | null;
  saleCents: number | null;
  ats: number;
  perpetual: boolean;
  inStock: boolean;
  isOnline: boolean;
  onlineStatus: 'online' | 'offline' | 'scheduled';
  onlineFrom?: string | null;
  onlineTo?: string | null;
  isSearchable: boolean;
  primaryImageUrl: string;
  variantCount: number;
}

interface AdminProductsResponse {
  items: AdminProductRow[];
  categories: Array<{ id: string; slug: string; name: string }>;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    from: number;
    to: number;
  };
}

type SearchTab = 'simple' | 'advanced' | 'byId';

function formatMoney(cents: number | null): string {
  if (cents === null || cents === undefined) return '—';
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

function typeBadge(type: ProductType): { label: string; className: string } {
  if (type === 'master') {
    return {
      label: 'Variation Base Product',
      className:
        'bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300',
    };
  }
  if (type === 'variation') {
    return {
      label: 'Variation Product',
      className:
        'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    };
  }
  return {
    label: 'Product',
    className: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
  };
}

export function AdminProductsPage() {
  const { tenantSlug } = useAdminTenant();
  const [searchParams] = useSearchParams();

  const [searchTab, setSearchTab] = useState<SearchTab>(() =>
    searchParams.get('category') ? 'advanced' : 'simple'
  );

  // Inputs de búsqueda
  const [simpleQuery, setSimpleQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(() => searchParams.get('category') ?? '');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [idsInput, setIdsInput] = useState('');

  // Filtros aplicados
  const [appliedParams, setAppliedParams] = useState<{
    q?: string;
    category?: string;
    type?: string;
    status?: string;
    ids?: string;
  }>(() => ({
    category: searchParams.get('category') ?? undefined,
  }));

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<'10' | '50' | '100' | 'all'>('10');
  const [data, setData] = useState<AdminProductsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busyAction, setBusyAction] = useState<'delete' | 'copy' | null>(null);

  const loadProducts = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      apiFetch<AdminProductsResponse>('/admin/products', {
        params: {
          ...appliedParams,
          page,
          pageSize,
        },
        headers: { 'x-tenant-slug': tenantSlug },
        signal,
      })
        .then((res) => {
          setData(res);
          setSelectedIds(new Set());
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los productos');
          setLoading(false);
        });
    },
    [appliedParams, page, pageSize, tenantSlug]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadProducts(controller.signal);
    return () => controller.abort();
  }, [loadProducts]);

  // Al cambiar tenant, volver a página 1
  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [tenantSlug]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    if (searchTab === 'simple') {
      setAppliedParams({ q: simpleQuery.trim() || undefined });
    } else if (searchTab === 'advanced') {
      setAppliedParams({
        q: simpleQuery.trim() || undefined,
        category: categoryFilter || undefined,
        type: typeFilter || undefined,
        status: statusFilter || undefined,
      });
    } else {
      setAppliedParams({ ids: idsInput.trim() || undefined });
    }
  };

  const handleResetFilters = () => {
    setSimpleQuery('');
    setCategoryFilter('');
    setTypeFilter('');
    setStatusFilter('');
    setIdsInput('');
    setPage(1);
    setAppliedParams({});
  };

  const items = data?.items ?? [];
  const allSelected = items.length > 0 && items.every((item) => selectedIds.has(item.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopySelected = async () => {
    if (selectedIds.size === 0) return;
    setBusyAction('copy');
    setError(null);
    try {
      for (const id of selectedIds) {
        await apiFetch(`/admin/products/${encodeURIComponent(id)}/copy`, {
          method: 'POST',
          headers: { 'x-tenant-slug': tenantSlug },
        });
      }
      loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron copiar los productos');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`¿Eliminar ${selectedIds.size} producto(s) seleccionado(s)?`)) return;
    setBusyAction('delete');
    setError(null);
    try {
      for (const id of selectedIds) {
        await apiFetch(`/admin/products/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { 'x-tenant-slug': tenantSlug },
        });
      }
      loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron eliminar los productos');
    } finally {
      setBusyAction(null);
    }
  };

  const pagination = data?.pagination;
  const pageNumbers = (() => {
    if (!pagination) return [];
    const total = pagination.totalPages;
    const current = pagination.page;
    const start = Math.max(1, current - 2);
    const end = Math.min(total, current + 2);
    const nums: number[] = [];
    for (let i = start; i <= end; i += 1) nums.push(i);
    return nums;
  })();

  return (
    <section className="space-y-5">
      {/* Título */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Productos
          </h1>
          <p className="mt-0.5 text-sm text-neutral-600 dark:text-neutral-400">
            Busca, filtra y edita productos standard, master y variaciones del catálogo.
          </p>
        </div>
        <Link
          to="/admin/catalog/import-export"
          className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          Importar / Exportar
        </Link>
      </div>

      {/* Panel Product Search estilo Salesforce BM */}
      <div className="rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-4 py-2.5 dark:border-white/10">
          <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Product Search
          </span>

          <div
            role="tablist"
            aria-label="Modo de búsqueda de productos"
            className="inline-flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 text-xs dark:border-white/10 dark:bg-neutral-800"
          >
            {(
              [
                { id: 'simple', label: 'Simple' },
                { id: 'advanced', label: 'Avanzado' },
                { id: 'byId', label: 'Por ID' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={searchTab === tab.id}
                onClick={() => setSearchTab(tab.id)}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  searchTab === tab.id
                    ? 'bg-white text-neutral-900 shadow-2xs dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="p-4">
          {searchTab === 'simple' && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="block flex-1 text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Nombre o ID / SKU
                <input
                  type="search"
                  value={simpleQuery}
                  onChange={(e) => {
                    setSimpleQuery(e.target.value);
                    setPage(1);
                    setAppliedParams({ q: e.target.value.trim() || undefined });
                  }}
                  placeholder="Ej. Set Deportivo, PRO-KEF-001, Pre-Meal..."
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                />
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
                >
                  Buscar
                </button>
                {simpleQuery && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/10"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          )}

          {searchTab === 'advanced' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Nombre o SKU
                <input
                  type="text"
                  value={simpleQuery}
                  onChange={(e) => setSimpleQuery(e.target.value)}
                  placeholder="Opcional"
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                />
              </label>

              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Categoría
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="">Todas</option>
                  {(data?.categories ?? []).map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Tipo de producto
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="">Todos</option>
                  <option value="standard">Standard (Product)</option>
                  <option value="master">Master (Variation Base)</option>
                  <option value="variation">Variation (SKU hijo)</option>
                </select>
              </label>

              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Estado
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="">Todos</option>
                  <option value="online">Online</option>
                  <option value="offline">Offline</option>
                  <option value="out_of_stock">Sin stock</option>
                </select>
              </label>

              <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
                >
                  Aplicar filtros
                </button>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/10"
                >
                  Limpiar filtros
                </button>
              </div>
            </div>
          )}

          {searchTab === 'byId' && (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                IDs o SKUs (separados por coma o salto de línea)
                <textarea
                  rows={3}
                  value={idsInput}
                  onChange={(e) => setIdsInput(e.target.value)}
                  placeholder={'258.050502\n111.050002, 310.050003'}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 font-mono text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                />
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
                >
                  Buscar por ID
                </button>
                {idsInput && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/10"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          )}
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {/* Tabla compacta de productos */}
      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Seleccionar todos"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded border-neutral-300 dark:border-white/20"
                  />
                </th>
                <th className="px-3 py-2.5">ID / SKU</th>
                <th className="px-3 py-2.5">Nombre</th>
                <th className="px-3 py-2.5">Categoría</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Precio</th>
                <th className="px-3 py-2.5">Stock (ATS)</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">View</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-8 text-center text-sm text-neutral-500 dark:text-neutral-400"
                  >
                    Cargando productos...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-8 text-center text-sm text-neutral-500 dark:text-neutral-400"
                  >
                    No se encontraron productos con los filtros aplicados.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const badge = typeBadge(item.productType);
                  const editPath = `/admin/catalog/products/${encodeURIComponent(item.id)}`;

                  return (
                    <tr
                      key={item.id}
                      className="transition hover:bg-neutral-50 dark:hover:bg-white/5"
                    >
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar ${item.name}`}
                          checked={selectedIds.has(item.id)}
                          onChange={() => toggleSelectRow(item.id)}
                          className="h-4 w-4 rounded border-neutral-300 dark:border-white/20"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs">
                        <Link
                          to={editPath}
                          className="text-blue-600 hover:underline dark:text-blue-400"
                        >
                          {item.sku}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={item.primaryImageUrl}
                            alt={item.name}
                            loading="lazy"
                            className="h-8 w-8 flex-none rounded-md border border-neutral-200 bg-neutral-100 object-cover dark:border-white/10 dark:bg-neutral-800"
                          />
                          <div className="min-w-0">
                            <Link
                              to={editPath}
                              className="block truncate font-medium text-blue-600 hover:underline dark:text-blue-400"
                            >
                              {item.name}
                            </Link>
                            {item.productType === 'variation' && item.masterId && (
                              <Link
                                to={`/admin/catalog/products/${encodeURIComponent(item.masterId)}`}
                                className="text-[11px] text-neutral-500 hover:underline dark:text-neutral-400"
                              >
                                Master: {item.masterSku || item.masterName}
                              </Link>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-neutral-600 dark:text-neutral-400">
                        {item.categories.length > 0
                          ? item.categories.map((c) => c.name).join(', ')
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${badge.className}`}
                        >
                          {badge.label}
                          {item.productType === 'master' && item.variantCount > 0
                            ? ` (${item.variantCount})`
                            : ''}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs tabular-nums">
                        {item.saleCents !== null &&
                        item.listCents !== null &&
                        item.saleCents < item.listCents ? (
                          <div className="flex flex-col">
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatMoney(item.saleCents)}
                            </span>
                            <span className="text-[11px] text-neutral-400 line-through">
                              {formatMoney(item.listCents)}
                            </span>
                          </div>
                        ) : (
                          <span className="font-medium text-neutral-900 dark:text-neutral-100">
                            {formatMoney(item.listCents)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs tabular-nums">
                        {item.perpetual ? (
                          <span className="text-neutral-700 dark:text-neutral-300">∞ Perpetuo</span>
                        ) : item.ats <= 0 ? (
                          <span className="font-medium text-rose-500">0 · Agotado</span>
                        ) : item.ats <= 5 ? (
                          <span className="font-medium text-amber-500">{item.ats}</span>
                        ) : (
                          <span className="text-neutral-700 dark:text-neutral-300">{item.ats}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.onlineStatus === 'online' ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Online
                            </span>
                          ) : item.onlineStatus === 'scheduled' ? (
                            <span
                              title={`Vigencia: ${item.onlineFrom ? item.onlineFrom.replace('T', ' ').slice(0, 16) : '—'} → ${item.onlineTo ? item.onlineTo.replace('T', ' ').slice(0, 16) : '—'}`}
                              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400"
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                              Programado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-500/10 px-2.5 py-0.5 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-neutral-400" />
                              Offline
                            </span>
                          )}

                          {!item.isSearchable && (
                            <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 dark:bg-white/5 dark:text-neutral-400">
                              No buscable
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <a
                          href={`/p/${encodeURIComponent(item.slug)}?tenant=${encodeURIComponent(tenantSlug)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Abrir PDP en el Storefront"
                          aria-label={`Ver ${item.name} en Storefront`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-neutral-200 text-neutral-600 transition hover:border-blue-500 hover:text-blue-600 dark:border-white/15 dark:text-neutral-300 dark:hover:text-blue-400"
                        >
                          <svg
                            className="h-3.5 w-3.5"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <circle cx="11" cy="11" r="8" />
                            <path d="m21 21-4.3-4.3" />
                          </svg>
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Barra única de acciones + paginación estilo BM */}
        <div className="space-y-3 border-t border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-white/10 dark:bg-neutral-800/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/admin/catalog/products/new"
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Nuevo
              </Link>

              <button
                type="button"
                disabled={selectedIds.size === 0 || busyAction !== null}
                onClick={handleCopySelected}
                className="rounded-lg border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
              >
                {busyAction === 'copy'
                  ? 'Copiando...'
                  : selectedIds.size > 0
                    ? `Copiar (${selectedIds.size})`
                    : 'Copiar'}
              </button>

              <button
                type="button"
                disabled={selectedIds.size === 0 || busyAction !== null}
                onClick={handleDeleteSelected}
                className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-900/50"
              >
                {busyAction === 'delete'
                  ? 'Eliminando...'
                  : selectedIds.size > 0
                    ? `Eliminar (${selectedIds.size})`
                    : 'Eliminar'}
              </button>
            </div>
          </div>

          {pagination && (
            <div className="flex flex-col gap-2 border-t border-neutral-200/80 pt-2.5 text-xs text-neutral-600 dark:border-white/10 dark:text-neutral-400 md:flex-row md:items-center md:justify-between">
              {/* Izquierda */}
              <span>
                Mostrando {pagination.from} - {pagination.to} de {pagination.total} ítems
              </span>

              {/* Centro: selector rápido de cantidad */}
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1">Mostrar:</span>
                {(
                  [
                    { value: '10', label: '10' },
                    { value: '50', label: '50' },
                    { value: '100', label: '100' },
                    { value: 'all', label: 'Todos' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setPageSize(opt.value);
                      setPage(1);
                    }}
                    className={`rounded px-2 py-0.5 font-medium transition ${
                      pageSize === opt.value
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                        : 'text-blue-600 hover:bg-neutral-200/70 dark:text-blue-400 dark:hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                <span className="ml-1">ítems</span>
              </div>

              {/* Derecha: paginación numérica */}
              <div className="flex items-center gap-1">
                {pagination.page > 1 && (
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded px-2 py-0.5 text-blue-600 hover:underline dark:text-blue-400"
                  >
                    &lt;&lt; Anterior
                  </button>
                )}

                {pageNumbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setPage(num)}
                    className={`min-w-[24px] rounded px-2 py-0.5 font-medium transition ${
                      pagination.page === num
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                        : 'text-blue-600 hover:bg-neutral-200/70 dark:text-blue-400 dark:hover:bg-white/10'
                    }`}
                  >
                    {num}
                  </button>
                ))}

                {pagination.page < pagination.totalPages && (
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                    className="rounded px-2 py-0.5 text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Siguiente &gt;&gt;
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default AdminProductsPage;
