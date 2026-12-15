import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';
import { formatShortDateTime } from '../utils/formatters';

interface AdminReviewRow {
  id: string;
  order_id: string | null;
  order_number: string | null;
  product_id: string | null;
  product_name: string | null;
  product_sku: string | null;
  author_name: string;
  rating: number;
  title: string;
  comment: string;
  helpful_count: number;
  is_verified_purchase: boolean;
  status: 'published' | 'hidden' | 'pending';
  created_at: string;
}

const STATUS_LABELS: Record<string, string> = {
  published: 'Publicada',
  hidden: 'Oculta',
  pending: 'Pendiente',
};

function statusBadgeClass(status: string): string {
  if (status === 'published') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
  if (status === 'hidden') return 'bg-neutral-500/15 text-neutral-600 dark:text-neutral-400';
  return 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
}

export function AdminReviewsPage() {
  const { tenantSlug } = useAdminTenant();

  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [searchTab, setSearchTab] = useState<'simple' | 'advanced'>('simple');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [ratingFilter, setRatingFilter] = useState('all');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<'10' | '50' | '100' | 'all'>('10');

  const fetchReviews = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<{ reviews: AdminReviewRow[]; total: number }>('/admin/reviews', {
          headers: { 'x-tenant-slug': tenantSlug },
          params: {
            status: statusFilter !== 'all' ? statusFilter : undefined,
            rating: ratingFilter !== 'all' ? ratingFilter : undefined,
            q: query.trim() || undefined,
          },
          signal,
        });
        setReviews(res.reviews ?? []);
      } catch (err) {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudieron cargar las opiniones.');
      } finally {
        setLoading(false);
      }
    },
    [tenantSlug, statusFilter, ratingFilter, query]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchReviews(controller.signal);
    return () => controller.abort();
  }, [fetchReviews]);

  const handleToggleStatus = async (row: AdminReviewRow) => {
    const nextStatus = row.status === 'published' ? 'hidden' : 'published';
    setUpdatingId(row.id);
    setError(null);
    try {
      await apiFetch(`/admin/reviews/${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify({ status: nextStatus }),
      });
      setReviews((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, status: nextStatus } : r))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la opinión.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchReviews();
  };

  const total = reviews.length;
  const numericPageSize = pageSize === 'all' ? Math.max(1, total) : Number(pageSize);
  const totalPages = Math.max(1, Math.ceil(total / numericPageSize));
  const safePage = Math.min(page, totalPages);

  const paginated = useMemo(() => {
    if (pageSize === 'all') return reviews;
    const start = (safePage - 1) * numericPageSize;
    return reviews.slice(start, start + numericPageSize);
  }, [reviews, pageSize, safePage, numericPageSize]);

  const startIdx = total === 0 ? 0 : (safePage - 1) * numericPageSize + 1;
  const endIdx = pageSize === 'all' ? total : Math.min(total, safePage * numericPageSize);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Opiniones</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Modera reseñas verificadas de clientes (publicar u ocultar en la tienda).
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => fetchReviews()}
          className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          {loading ? 'Actualizando...' : 'Actualizar'}
        </button>
      </div>

      {/* Panel de búsqueda estilo BM (mismo cascarón que Clientes y Pedidos) */}
      <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-2.5 dark:border-white/10">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
            Búsqueda de opiniones
          </h2>
          <div className="inline-flex rounded-lg bg-neutral-100 p-0.5 text-xs dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => setSearchTab('simple')}
              className={`rounded-md px-2.5 py-1 font-semibold ${
                searchTab === 'simple'
                  ? 'bg-white text-neutral-900 shadow-2xs dark:bg-neutral-900 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Simple
            </button>
            <button
              type="button"
              onClick={() => setSearchTab('advanced')}
              className={`rounded-md px-2.5 py-1 font-semibold ${
                searchTab === 'advanced'
                  ? 'bg-white text-neutral-900 shadow-2xs dark:bg-neutral-900 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Avanzado
            </button>
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar por autor, título, comentario, producto o # de orden..."
              className="min-w-[260px] flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
            />
            <button
              type="submit"
              className="rounded-lg bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900"
            >
              Buscar
            </button>
          </div>

          {searchTab === 'advanced' && (
            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Estado
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="all">Todos</option>
                  <option value="published">Publicada</option>
                  <option value="hidden">Oculta</option>
                  <option value="pending">Pendiente</option>
                </select>
              </label>

              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Calificación
                <select
                  value={ratingFilter}
                  onChange={(e) => {
                    setRatingFilter(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="all">Todas</option>
                  <option value="5">5 estrellas</option>
                  <option value="4">4 estrellas</option>
                  <option value="3">3 estrellas</option>
                  <option value="2">2 estrellas</option>
                  <option value="1">1 estrella</option>
                </select>
              </label>
            </div>
          )}
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Tabla compacta estilo BM */}
      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Fecha</th>
                <th className="px-2.5 py-2.5 font-semibold">Autor / Orden</th>
                <th className="px-2.5 py-2.5 font-semibold">Alcance</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-semibold">Calif.</th>
                <th className="px-2.5 py-2.5 font-semibold">Opinión</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-semibold">Estado</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-neutral-500">
                    Cargando opiniones...
                  </td>
                </tr>
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-neutral-500">
                    No se encontraron opiniones con los filtros actuales.
                  </td>
                </tr>
              ) : (
                paginated.map((r) => (
                  <tr key={r.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                    <td className="whitespace-nowrap px-3 py-2.5 text-[11px] text-neutral-600 dark:text-neutral-400">
                      {formatShortDateTime(r.created_at)}
                    </td>
                    <td className="max-w-[160px] px-2.5 py-2.5">
                      <div className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                        {r.author_name}
                      </div>
                      {r.order_id && r.order_number ? (
                        <Link
                          to={`/admin/orders/${encodeURIComponent(r.order_id)}`}
                          className="font-mono text-[10px] text-blue-600 hover:underline dark:text-blue-400"
                        >
                          #{r.order_number}
                        </Link>
                      ) : (
                        <span className="text-[10px] text-neutral-400">—</span>
                      )}
                    </td>
                    <td className="max-w-[160px] px-2.5 py-2.5">
                      {r.product_name ? (
                        <span className="block truncate font-medium text-neutral-800 dark:text-neutral-200">
                          {r.product_name}
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-700 dark:bg-white/10 dark:text-neutral-300">
                          Tienda / Entrega
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 font-semibold text-amber-500">
                      {'★'.repeat(r.rating)}
                      <span className="ml-1 text-[11px] text-neutral-500">{r.rating}</span>
                    </td>
                    <td className="max-w-[280px] px-2.5 py-2.5">
                      <div className="truncate font-semibold text-neutral-900 dark:text-neutral-100">
                        {r.title}
                      </div>
                      <div className="line-clamp-2 text-[11px] text-neutral-600 dark:text-neutral-400">
                        {r.comment}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(
                          r.status
                        )}`}
                      >
                        {STATUS_LABELS[r.status] ?? r.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={updatingId === r.id}
                        onClick={() => void handleToggleStatus(r)}
                        className="font-semibold text-blue-600 hover:underline disabled:opacity-40 dark:text-blue-400"
                      >
                        {r.status === 'published' ? 'Ocultar' : 'Publicar'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 px-4 py-3 text-xs text-neutral-600 dark:border-white/10 dark:text-neutral-400">
          <span>
            Mostrando {startIdx} - {endIdx} de {total} ítems
          </span>

          <div className="flex items-center gap-1">
            <span>Mostrar:</span>
            {(['10', '50', '100', 'all'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setPageSize(sz);
                  setPage(1);
                }}
                className={`rounded px-2 py-0.5 font-semibold ${
                  pageSize === sz
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                    : 'hover:bg-neutral-100 dark:hover:bg-white/10'
                }`}
              >
                {sz === 'all' ? 'Todos' : sz}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-neutral-300 px-2 py-0.5 disabled:opacity-40 dark:border-white/15"
            >
              ‹ Anterior
            </button>
            <span className="px-2">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded border border-neutral-300 px-2 py-0.5 disabled:opacity-40 dark:border-white/15"
            >
              Siguiente ›
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export default AdminReviewsPage;
