import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';
import {
  FULFILLMENT_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  formatCurrencyCents,
  formatShortDateTime,
} from '../utils/formatters';

interface AdminOrderRow {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  payment_bucket: 'cash' | 'card' | 'transfer' | 'other';
  fulfillment_method: 'pickup' | 'delivery';
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  currency: string;
  total_cents: number;
  items_count: number;
  created_at: string;
  paid_at: string | null;
}

function paymentStatusBadgeClass(status: string): string {
  switch (status) {
    case 'paid':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
    case 'pending':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
    case 'cancelled':
    case 'failed':
      return 'bg-rose-500/10 text-rose-700 dark:text-rose-400';
    case 'refunded':
      return 'bg-neutral-500/15 text-neutral-700 dark:text-neutral-300';
    default:
      return 'bg-neutral-500/10 text-neutral-700 dark:text-neutral-300';
  }
}

function fulfillmentBadgeClass(status: string): string {
  switch (status) {
    case 'delivered':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
    case 'shipped':
    case 'ready':
    case 'ready_for_pickup':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
    case 'preparing':
    case 'confirmed':
      return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300';
    case 'cancelled':
      return 'bg-rose-500/10 text-rose-700 dark:text-rose-400';
    default:
      return 'bg-neutral-500/10 text-neutral-700 dark:text-neutral-300';
  }
}

export function AdminOrdersPage() {
  const { tenantSlug } = useAdminTenant();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialPaymentFilter = searchParams.get('payment_status') ?? 'all';
  const [searchTab, setSearchTab] = useState<'simple' | 'advanced'>(
    initialPaymentFilter !== 'all' ? 'advanced' : 'simple'
  );

  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState(initialPaymentFilter);
  const [fulfillmentFilter, setFulfillmentFilter] = useState('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<'10' | '50' | '100' | 'all'>('10');

  const fetchOrders = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<{ orders: AdminOrderRow[]; total: number }>('/admin/orders', {
          headers: { 'x-tenant-slug': tenantSlug },
          params: {
            payment_status: paymentStatusFilter !== 'all' ? paymentStatusFilter : undefined,
            status: fulfillmentFilter !== 'all' ? fulfillmentFilter : undefined,
            payment_method: paymentMethodFilter !== 'all' ? paymentMethodFilter : undefined,
            q: query.trim() || undefined,
            from: fromDate || undefined,
            to: toDate || undefined,
          },
          signal,
        });
        setOrders(res.orders ?? []);
      } catch (err: unknown) {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los pedidos.');
      } finally {
        setLoading(false);
      }
    },
    [tenantSlug, paymentStatusFilter, fulfillmentFilter, paymentMethodFilter, query, fromDate, toDate]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchOrders(controller.signal);
    return () => controller.abort();
  }, [fetchOrders]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchOrders();
  };

  const hasActiveAdvancedFilters =
    paymentStatusFilter !== 'all' ||
    fulfillmentFilter !== 'all' ||
    paymentMethodFilter !== 'all' ||
    Boolean(fromDate) ||
    Boolean(toDate);

  const handleResetFilters = () => {
    setQuery('');
    setPaymentStatusFilter('all');
    setFulfillmentFilter('all');
    setPaymentMethodFilter('all');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const total = orders.length;
  const numericPageSize = pageSize === 'all' ? Math.max(1, total) : Number(pageSize);
  const totalPages = Math.max(1, Math.ceil(total / numericPageSize));
  const safePage = Math.min(page, totalPages);

  const paginatedOrders = useMemo(() => {
    if (pageSize === 'all') return orders;
    const start = (safePage - 1) * numericPageSize;
    return orders.slice(start, start + numericPageSize);
  }, [orders, pageSize, safePage, numericPageSize]);

  const startIdx = total === 0 ? 0 : (safePage - 1) * numericPageSize + 1;
  const endIdx = pageSize === 'all' ? total : Math.min(total, safePage * numericPageSize);

  return (
    <section className="space-y-5">
      {/* Encabezado estilo BM */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Pedidos</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Consulta pedidos, confirma pagos recibidos y gestiona el estatus de entrega.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/ordering/import-export"
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            Exportar
          </Link>
          <button
            type="button"
            disabled={loading}
            onClick={() => fetchOrders()}
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            {loading ? 'Actualizando...' : 'Actualizar'}
          </button>
        </div>
      </div>

      {/* Panel de búsqueda (mismo cascarón que Clientes y Productos) */}
      <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-2.5 dark:border-white/10">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
            Búsqueda de pedidos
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
              Avanzado{hasActiveAdvancedFilters ? ' •' : ''}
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
              placeholder="Buscar por # de orden (00000001), nombre, correo o teléfono..."
              className="min-w-[260px] flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
            />
            <button
              type="submit"
              className="rounded-lg bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900"
            >
              Buscar
            </button>
            {(query || hasActiveAdvancedFilters) && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-600 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/10"
              >
                Limpiar
              </button>
            )}
          </div>

          {searchTab === 'advanced' && (
            <div className="grid gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-5">
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Estatus de pago
                <select
                  value={paymentStatusFilter}
                  onChange={(e) => {
                    setPaymentStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="all">Todos</option>
                  <option value="pending">Pendiente</option>
                  <option value="paid">Pagado</option>
                  <option value="cancelled">Cancelado</option>
                  <option value="refunded">Reembolsado</option>
                </select>
              </label>

              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Estatus de entrega
                <select
                  value={fulfillmentFilter}
                  onChange={(e) => {
                    setFulfillmentFilter(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="all">Todos</option>
                  <option value="pending">Pendiente</option>
                  <option value="preparing">Preparando</option>
                  <option value="ready">Listo</option>
                  <option value="shipped">Enviado</option>
                  <option value="delivered">Entregado</option>
                  <option value="cancelled">Cancelado</option>
                </select>
              </label>

              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Método de pago
                <select
                  value={paymentMethodFilter}
                  onChange={(e) => {
                    setPaymentMethodFilter(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="all">Todos</option>
                  <option value="cash">Efectivo</option>
                  <option value="card">Tarjeta</option>
                  <option value="transfer">Transferencia</option>
                  <option value="other">Otro</option>
                </select>
              </label>

              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Desde
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                />
              </label>

              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Hasta
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                />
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

      {/* Tabla compacta estilo BM (sin overflow ni columnas cortadas en 1280px-1440px) */}
      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="w-24 whitespace-nowrap px-3 py-2.5 font-semibold">Orden</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-semibold">Fecha</th>
                <th className="px-2.5 py-2.5 font-semibold">Cliente</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-semibold">Entrega</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-semibold">Método</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-semibold">Pago</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-semibold">Estatus</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-neutral-500">
                    Cargando pedidos...
                  </td>
                </tr>
              ) : paginatedOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-neutral-500">
                    No se encontraron pedidos con los filtros actuales.
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => navigate(`/admin/orders/${encodeURIComponent(o.id)}`)}
                    className="cursor-pointer transition hover:bg-neutral-50 dark:hover:bg-white/5"
                  >
                    <td className="w-24 whitespace-nowrap px-3 py-2.5 font-mono font-semibold">
                      <Link
                        to={`/admin/orders/${encodeURIComponent(o.id)}`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {o.order_number}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-[11px] text-neutral-700 dark:text-neutral-300">
                      <div>{formatShortDateTime(o.created_at)}</div>
                      {o.paid_at && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          Cobro: {formatShortDateTime(o.paid_at)}
                        </div>
                      )}
                    </td>
                    <td className="max-w-[175px] px-2.5 py-2.5">
                      <div className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                        {o.customer_name || 'Invitado'}
                      </div>
                      <div className="truncate text-[10px] text-neutral-500 dark:text-neutral-400">
                        {o.customer_phone || o.customer_email || '—'}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <span className="inline-flex rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-700 dark:bg-white/10 dark:text-neutral-300">
                        {o.fulfillment_method === 'pickup' ? 'Pickup' : 'Delivery'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-neutral-700 dark:text-neutral-300">
                      {PAYMENT_METHOD_LABELS[o.payment_method] ?? o.payment_method}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${paymentStatusBadgeClass(
                          o.payment_status
                        )}`}
                      >
                        {PAYMENT_STATUS_LABELS[o.payment_status] ?? o.payment_status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${fulfillmentBadgeClass(
                          o.status
                        )}`}
                      >
                        {FULFILLMENT_STATUS_LABELS[o.status] ?? o.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                      {formatCurrencyCents(o.total_cents, o.currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Barra de paginación estilo BM (idéntica a Clientes y Productos) */}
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

export default AdminOrdersPage;
