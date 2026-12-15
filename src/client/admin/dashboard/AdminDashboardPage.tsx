import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminAuth } from '../auth/AdminAuthContext';
import { useAdminTenant } from '../layout/AdminTenantContext';
import { buildCsvContent, downloadCsvFile } from '../utils/csvExport';
import {
  computeQuickDateRange,
  formatCompactCurrencyCents,
  formatCurrencyCents,
  formatDateRangeLabel,
  formatDayLabel,
  shiftDateRange,
  toLocalDateInput,
  type QuickDateRangeKey,
} from '../utils/formatters';

interface DashboardOverviewResponse {
  range: { from: string; to: string };
  currency: string;
  tenant?: { id: string; slug: string; name: string };
  kpis: {
    totalCobradoCents: number;
    ordenesPagadas: number;
    ticketPromedioCents: number;
    pendientePorCobrarCents: number;
    ordenesPendientes: number;
    ordenesPorEntregar: number;
    nuevosClientes: number;
  };
  cashClose: Array<{
    method: 'cash' | 'card' | 'transfer' | 'other';
    label: string;
    count: number;
    totalCents: number;
    percentage: number;
  }>;
  dailySales: Array<{
    date: string;
    totalCents: number;
    count: number;
  }>;
  topProducts: Array<{
    productId: string;
    name: string;
    sku: string;
    unitsSold: number;
    totalCents: number;
  }>;
  lowStockProducts: Array<{
    productId: string;
    name: string;
    sku: string;
    stock: number;
  }>;
}

const QUICK_FILTERS: Array<{ key: QuickDateRangeKey; label: string }> = [
  { key: 'today', label: 'Hoy' },
  { key: 'yesterday', label: 'Ayer' },
  { key: 'last7', label: '7 días' },
  { key: 'thisMonth', label: 'Este mes' },
  { key: 'custom', label: 'Personalizado' },
];

const PAYMENT_BAR_COLORS: Record<'cash' | 'card' | 'transfer' | 'other', string> = {
  cash: 'bg-emerald-500 dark:bg-emerald-400',
  card: 'bg-sky-500 dark:bg-sky-400',
  transfer: 'bg-indigo-500 dark:bg-indigo-400',
  other: 'bg-neutral-400 dark:bg-neutral-500',
};

const PAYMENT_DOT_COLORS: Record<'cash' | 'card' | 'transfer' | 'other', string> = {
  cash: 'bg-emerald-500',
  card: 'bg-sky-500',
  transfer: 'bg-indigo-500',
  other: 'bg-neutral-400',
};

// Caché SWR en memoria por (tenantSlug|from|to) para cambios instantáneos entre filtros/vistas
const clientDashboardCache = new Map<string, DashboardOverviewResponse>();

function makeClientCacheKey(tenantSlug: string, from: string, to: string): string {
  return `${tenantSlug}|${from}|${to}`;
}

export function AdminDashboardPage() {
  const { tenantSlug } = useAdminTenant();
  const { adminUser } = useAdminAuth();
  const hasFinancialAccess =
    adminUser?.role === 'super_admin' || adminUser?.role === 'store_admin';

  const initialRange = computeQuickDateRange('today');
  const [rangeKey, setRangeKey] = useState<QuickDateRangeKey>('today');
  const [fromDate, setFromDate] = useState(initialRange.from);
  const [toDate, setToDate] = useState(initialRange.to);

  const [popoverOpen, setPopoverOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(initialRange.from);
  const [draftTo, setDraftTo] = useState(initialRange.to);
  const [draftError, setDraftError] = useState<string | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [hoveredDay, setHoveredDay] = useState<{
    date: string;
    totalCents: number;
    count: number;
  } | null>(null);

  const initialKey = makeClientCacheKey(tenantSlug, initialRange.from, initialRange.to);
  const [data, setData] = useState<DashboardOverviewResponse | null>(
    () => clientDashboardCache.get(initialKey) ?? null
  );
  const [loading, setLoading] = useState(() => !clientDashboardCache.has(initialKey));
  const [revalidating, setRevalidating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPopoverOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [popoverOpen]);

  const fetchOverview = useCallback(
    async (opts?: { signal?: AbortSignal; forceRefresh?: boolean }) => {
      if (!hasFinancialAccess) return;
      const cacheKey = makeClientCacheKey(tenantSlug, fromDate, toDate);
      const cached = opts?.forceRefresh ? undefined : clientDashboardCache.get(cacheKey);

      if (cached) {
        setData(cached);
        setLoading(false);
        setRevalidating(true);
      } else {
        if (!opts?.forceRefresh) {
          setData(null);
        }
        setLoading(true);
        setRevalidating(Boolean(opts?.forceRefresh));
      }
      setError(null);

      try {
        const res = await apiFetch<DashboardOverviewResponse>('/admin/dashboard/overview', {
          headers: { 'x-tenant-slug': tenantSlug },
          params: {
            from: fromDate,
            to: toDate,
            tzOffset: String(new Date().getTimezoneOffset()),
            ...(opts?.forceRefresh ? { refresh: '1' } : {}),
          },
          signal: opts?.signal,
        });
        clientDashboardCache.set(cacheKey, res);
        setData(res);
      } catch (err: unknown) {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el Dashboard Ejecutivo.');
      } finally {
        setLoading(false);
        setRevalidating(false);
      }
    },
    [hasFinancialAccess, tenantSlug, fromDate, toDate]
  );

  useEffect(() => {
    if (!hasFinancialAccess) return;
    const controller = new AbortController();
    void fetchOverview({ signal: controller.signal });
    return () => controller.abort();
  }, [hasFinancialAccess, fetchOverview]);

  const openRangePopover = () => {
    setDraftFrom(fromDate);
    setDraftTo(toDate);
    setDraftError(null);
    setPopoverOpen((prev) => !prev);
  };

  const applyQuickRange = (key: QuickDateRangeKey) => {
    if (key === 'custom') {
      setDraftFrom(fromDate);
      setDraftTo(toDate);
      setDraftError(null);
      setPopoverOpen(true);
      return;
    }
    const next = computeQuickDateRange(key);
    setRangeKey(key);
    setFromDate(next.from);
    setToDate(next.to);
    setPopoverOpen(false);
  };

  const handleApplyCustomRange = () => {
    if (!draftFrom || !draftTo) {
      setDraftError('Selecciona ambas fechas.');
      return;
    }
    if (draftFrom > draftTo) {
      setDraftError('La fecha "Desde" no puede ser mayor que "Hasta".');
      return;
    }
    setRangeKey('custom');
    setFromDate(draftFrom);
    setToDate(draftTo);
    setDraftError(null);
    setPopoverOpen(false);
  };

  const todayIso = toLocalDateInput(new Date());
  const canShiftForward = toDate < todayIso;

  const handleShiftRange = (direction: -1 | 1) => {
    if (direction === 1 && !canShiftForward) return;
    const shifted = shiftDateRange(fromDate, toDate, direction, rangeKey);
    const clampedTo = shifted.to > todayIso ? todayIso : shifted.to;
    const clampedFrom = shifted.from > clampedTo ? clampedTo : shifted.from;
    setFromDate(clampedFrom);
    setToDate(clampedTo);

    const todayRange = computeQuickDateRange('today');
    const yesterdayRange = computeQuickDateRange('yesterday');
    if (clampedFrom === todayRange.from && clampedTo === todayRange.to) {
      setRangeKey('today');
    } else if (clampedFrom === yesterdayRange.from && clampedTo === yesterdayRange.to) {
      setRangeKey('yesterday');
    } else if (rangeKey !== 'thisMonth') {
      setRangeKey('custom');
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const rows: Array<Array<string | number>> = [
      ['Sección', 'Concepto', 'Cantidad / Pedidos', 'Monto', 'Porcentaje'],
      [
        'Resumen',
        'Total cobrado (por fecha de pago)',
        data.kpis.ordenesPagadas,
        (data.kpis.totalCobradoCents / 100).toFixed(2),
        '100%',
      ],
      [
        'Resumen',
        'Pendiente por cobrar',
        data.kpis.ordenesPendientes,
        (data.kpis.pendientePorCobrarCents / 100).toFixed(2),
        '',
      ],
      [
        'Resumen',
        'Ticket promedio',
        '',
        (data.kpis.ticketPromedioCents / 100).toFixed(2),
        '',
      ],
      ['Resumen', 'Órdenes por entregar', data.kpis.ordenesPorEntregar, '', ''],
      ['Resumen', 'Nuevos clientes', data.kpis.nuevosClientes, '', ''],
      ...data.cashClose.map((row) => [
        'Corte de Caja',
        row.label,
        row.count,
        (row.totalCents / 100).toFixed(2),
        `${row.percentage}%`,
      ]),
      ...data.dailySales.map((d) => [
        'Ventas Diarias',
        d.date,
        d.count,
        (d.totalCents / 100).toFixed(2),
        '',
      ]),
      ...data.topProducts.map((p) => [
        'Top Productos',
        `${p.name} (${p.sku})`,
        p.unitsSold,
        (p.totalCents / 100).toFixed(2),
        '',
      ]),
    ];

    const csv = buildCsvContent(
      ['Sección', 'Concepto', 'Cantidad', `Monto (${data.currency})`, 'Porcentaje'],
      rows.slice(1)
    );
    downloadCsvFile(`corte-${tenantSlug}-${data.range.from}_${data.range.to}.csv`, csv);
  };

  // Vista limpia para roles sin acceso financiero (merchandiser / support)
  if (!hasFinancialAccess) {
    return (
      <section className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Centro de Trabajo
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Bienvenido, <strong>{adminUser?.name || adminUser?.email}</strong>. Accede directamente
            a los módulos habilitados para tu rol ({adminUser?.role}).
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {adminUser?.permissions?.catalog?.read && (
            <Link
              to="/admin/catalog/products"
              className="rounded-xl border border-neutral-200 bg-white p-5 transition hover:border-sky-500/60 dark:border-white/10 dark:bg-neutral-900"
            >
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Productos y Catálogo →
              </h2>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Administra productos, variantes, precios e inventario ATS.
              </p>
            </Link>
          )}
          {adminUser?.permissions?.cms?.read && (
            <Link
              to="/admin/content/assets"
              className="rounded-xl border border-neutral-200 bg-white p-5 transition hover:border-sky-500/60 dark:border-white/10 dark:bg-neutral-900"
            >
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Contenido y CMS →
              </h2>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Edita banners promocionales, Media Library y Content Assets.
              </p>
            </Link>
          )}
          {adminUser?.permissions?.orders?.read && (
            <Link
              to="/admin/orders"
              className="rounded-xl border border-neutral-200 bg-white p-5 transition hover:border-sky-500/60 dark:border-white/10 dark:bg-neutral-900"
            >
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Pedidos →
              </h2>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Consulta pedidos, confirma pagos y actualiza estatus de entrega.
              </p>
            </Link>
          )}
          {adminUser?.permissions?.customers?.read && (
            <Link
              to="/admin/customers"
              className="rounded-xl border border-neutral-200 bg-white p-5 transition hover:border-sky-500/60 dark:border-white/10 dark:bg-neutral-900"
            >
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Clientes →
              </h2>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Atiende cuentas de clientes, direcciones e historial de compras.
              </p>
            </Link>
          )}
        </div>
      </section>
    );
  }

  const currency = data?.currency ?? 'MXN';
  const maxDailyCents = Math.max(
    1,
    ...(data?.dailySales.map((d) => d.totalCents) ?? [0])
  );

  return (
    <section className="space-y-6">
      <style>{`@media print { header, nav, .no-print { display: none !important; } body { background: white !important; } }`}</style>

      {/* Encabezado y controles */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Dashboard Ejecutivo
          </h1>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            Resumen operativo y corte de caja de tu tienda
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || revalidating}
            onClick={() => void fetchOverview({ forceRefresh: true })}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 disabled:opacity-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-white/10"
          >
            {loading || revalidating ? 'Actualizando...' : 'Actualizar'}
          </button>
          <button
            type="button"
            disabled={!data}
            onClick={handleExportCsv}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 disabled:opacity-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-white/10"
          >
            Exportar Corte CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700"
          >
            Imprimir / PDF
          </button>
        </div>
      </div>

      {/* Barra unificada de filtros de fecha */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-neutral-900">
        {/* Segmented control de presets */}
        <div
          role="group"
          aria-label="Filtros rápidos de fecha"
          className="inline-flex flex-wrap items-center rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800/90"
        >
          {QUICK_FILTERS.map((f) => {
            const isActive = rangeKey === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => applyQuickRange(f.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  isActive
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-950 dark:text-white'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {/* Navegador unificado de rango + Popover */}
        <div ref={popoverRef} className="relative">
          <div className="inline-flex items-center rounded-lg border border-neutral-200 bg-neutral-50/70 dark:border-white/10 dark:bg-neutral-800/70">
            <button
              type="button"
              onClick={() => handleShiftRange(-1)}
              aria-label="Periodo anterior"
              title="Periodo anterior"
              className="flex h-8 w-8 items-center justify-center rounded-l-lg text-neutral-600 transition hover:bg-neutral-200/70 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z"
                  clipRule="evenodd"
                />
              </svg>
            </button>

            <button
              type="button"
              onClick={openRangePopover}
              aria-expanded={popoverOpen}
              className="inline-flex h-8 items-center gap-2 border-x border-neutral-200 px-3 text-xs font-semibold text-neutral-800 transition hover:bg-white dark:border-white/10 dark:text-neutral-100 dark:hover:bg-neutral-800"
            >
              <svg
                className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M5.75 2a.75.75 0 01.75.75V4h7V2.75a.75.75 0 011.5 0V4h.25A2.75 2.75 0 0118 6.75v8.5A2.75 2.75 0 0115.25 18H4.75A2.75 2.75 0 012 15.25v-8.5A2.75 2.75 0 014.75 4H5V2.75A.75.75 0 015.75 2zm-1 5.5c-.69 0-1.25.56-1.25 1.25v6.5c0 .69.56 1.25 1.25 1.25h10.5c.69 0 1.25-.56 1.25-1.25v-6.5c0-.69-.56-1.25-1.25-1.25H4.75z"
                  clipRule="evenodd"
                />
              </svg>
              <span>{formatDateRangeLabel(fromDate, toDate)}</span>
            </button>

            <button
              type="button"
              disabled={!canShiftForward}
              onClick={() => handleShiftRange(1)}
              aria-label="Periodo siguiente"
              title="Periodo siguiente"
              className="flex h-8 w-8 items-center justify-center rounded-r-lg text-neutral-600 transition hover:bg-neutral-200/70 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-35 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>

          {popoverOpen && (
            <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-white/15 dark:bg-neutral-900">
              <p className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
                Seleccionar rango de fechas
              </p>
              <div className="mt-3 space-y-2.5 text-xs">
                <label className="block">
                  <span className="mb-1 block font-medium text-neutral-600 dark:text-neutral-400">
                    Desde
                  </span>
                  <input
                    type="date"
                    max={todayIso}
                    value={draftFrom}
                    onChange={(e) => {
                      setDraftFrom(e.target.value);
                      setDraftError(null);
                    }}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-sky-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-medium text-neutral-600 dark:text-neutral-400">
                    Hasta
                  </span>
                  <input
                    type="date"
                    max={todayIso}
                    value={draftTo}
                    onChange={(e) => {
                      setDraftTo(e.target.value);
                      setDraftError(null);
                    }}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-sky-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                  />
                </label>

                {draftError && (
                  <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {draftError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPopoverOpen(false)}
                    className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-100 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/10"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyCustomRange}
                    className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Fila 1: KPIs principales (skeleton limpio sin flash de $0.00 en carga inicial) */}
      {loading && !data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" aria-busy="true" aria-label="Cargando indicadores">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="animate-pulse rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900"
              >
                <div className="h-3 w-24 rounded bg-neutral-200 dark:bg-neutral-800" />
                <div className="mt-3 h-7 w-28 rounded bg-neutral-200 dark:bg-neutral-800" />
                <div className="mt-2.5 h-2.5 w-32 rounded bg-neutral-100 dark:bg-neutral-800/70" />
              </div>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="animate-pulse rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900"
              >
                <div className="h-4 w-44 rounded bg-neutral-200 dark:bg-neutral-800" />
                <div className="mt-5 space-y-3">
                  <div className="h-6 w-full rounded bg-neutral-100 dark:bg-neutral-800/70" />
                  <div className="h-6 w-full rounded bg-neutral-100 dark:bg-neutral-800/70" />
                  <div className="h-6 w-3/4 rounded bg-neutral-100 dark:bg-neutral-800/70" />
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-emerald-200 bg-white p-4 dark:border-emerald-500/20 dark:bg-neutral-900">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Total cobrado
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatCurrencyCents(data?.kpis.totalCobradoCents ?? 0, currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            {data?.kpis.ordenesPagadas ?? 0} orden(es) pagada(s) en el rango
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-white p-4 dark:border-amber-500/20 dark:bg-neutral-900">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Por cobrar (pendientes)
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-700 dark:text-amber-400">
            {formatCurrencyCents(data?.kpis.pendientePorCobrarCents ?? 0, currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            {data?.kpis.ordenesPendientes ?? 0} pedido(s) activo(s) sin pagar
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Ticket promedio
          </p>
          <p className="mt-1.5 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {formatCurrencyCents(data?.kpis.ticketPromedioCents ?? 0, currency)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            Sobre órdenes cobradas
          </p>
        </div>

        <Link
          to="/admin/orders?payment_status=paid"
          className="rounded-2xl border border-neutral-200 bg-white p-4 transition hover:border-sky-500/50 dark:border-white/10 dark:bg-neutral-900"
        >
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Por entregar
          </p>
          <p className="mt-1.5 text-2xl font-bold text-sky-700 dark:text-sky-400">
            {data?.kpis.ordenesPorEntregar ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            Pagadas pendientes de entrega →
          </p>
        </Link>

        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Nuevos clientes
          </p>
          <p className="mt-1.5 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {data?.kpis.nuevosClientes ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            Registrados en el periodo
          </p>
        </div>
      </div>

      {/* Fila 2: Corte de Caja + Gráfica ligera de ventas diarias */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Tabla de Corte de Caja */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Corte de Caja por Método de Pago
            </h2>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Solo ingresos cobrados
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 text-neutral-500 dark:border-white/10 dark:text-neutral-400">
                <tr>
                  <th className="py-2 font-semibold">Método</th>
                  <th className="py-2 text-right font-semibold">Pedidos</th>
                  <th className="py-2 text-right font-semibold">Monto</th>
                  <th className="py-2 pl-4 text-right font-semibold">Participación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-white/5">
                {(data?.cashClose ?? []).map((row) => (
                  <tr key={row.method}>
                    <td className="py-2.5 font-medium text-neutral-900 dark:text-neutral-100">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full ${PAYMENT_DOT_COLORS[row.method]}`}
                          aria-hidden="true"
                        />
                        {row.label}
                      </span>
                    </td>
                    <td className="py-2.5 text-right text-neutral-600 dark:text-neutral-300">
                      {row.count}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-neutral-900 dark:text-neutral-100">
                      {formatCurrencyCents(row.totalCents, currency)}
                    </td>
                    <td className="py-2.5 pl-4">
                      <div className="flex items-center justify-end gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10">
                          <div
                            style={{ width: `${Math.min(100, Math.max(0, row.percentage))}%` }}
                            className={`h-full rounded-full transition-all duration-300 ${PAYMENT_BAR_COLORS[row.method]}`}
                          />
                        </div>
                        <span className="w-11 text-right tabular-nums text-neutral-600 dark:text-neutral-400">
                          {row.percentage.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-neutral-200 font-bold dark:border-white/15">
                <tr>
                  <td className="pt-2.5 text-neutral-900 dark:text-neutral-100">Total cobrado</td>
                  <td className="pt-2.5 text-right text-neutral-900 dark:text-neutral-100">
                    {data?.kpis.ordenesPagadas ?? 0}
                  </td>
                  <td className="pt-2.5 text-right text-emerald-700 dark:text-emerald-400">
                    {formatCurrencyCents(data?.kpis.totalCobradoCents ?? 0, currency)}
                  </td>
                  <td className="pt-2.5 text-right text-neutral-600 dark:text-neutral-300">
                    100%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Gráfica ligera de ventas diarias (SVG / CSS puro) */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                Ventas Diarias Cobradas
              </h2>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {hoveredDay
                  ? `${formatDayLabel(hoveredDay.date)} · ${formatCurrencyCents(hoveredDay.totalCents, currency)} (${hoveredDay.count} pedido${hoveredDay.count === 1 ? '' : 's'})`
                  : `${data?.dailySales.length ?? 0} día${(data?.dailySales.length ?? 0) === 1 ? '' : 's'} en el rango`}
              </p>
            </div>
            {data && data.dailySales.length === 1 && (
              <button
                type="button"
                onClick={() => applyQuickRange('last7')}
                className="no-print rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-semibold text-sky-600 transition hover:bg-sky-50 dark:border-white/10 dark:text-sky-400 dark:hover:bg-sky-500/10"
              >
                Ver tendencia 7 días →
              </button>
            )}
            {data && data.dailySales.length > 1 && (
              <button
                type="button"
                onClick={() => applyQuickRange('today')}
                className="no-print rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 transition hover:bg-neutral-100 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/10"
              >
                ← Volver a hoy
              </button>
            )}
          </div>

          {!data || data.dailySales.length === 0 ? (
            <p className="mt-10 text-center text-xs text-neutral-500">Sin datos en el periodo.</p>
          ) : data.dailySales.length === 1 ? (
            (() => {
              const single = data.dailySales[0];
              const totalCombined =
                single.totalCents + (data.kpis.pendientePorCobrarCents ?? 0);
              const collectedPct =
                totalCombined > 0 ? Math.round((single.totalCents / totalCombined) * 100) : 0;
              return (
                <div className="mt-5 flex flex-col justify-between gap-4 rounded-xl border border-neutral-100 bg-neutral-50/70 p-4 dark:border-white/10 dark:bg-neutral-800/40">
                  <div className="flex items-baseline justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                        {formatDateRangeLabel(single.date, single.date)}
                      </p>
                      <p className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
                        {formatCurrencyCents(single.totalCents, currency)}
                      </p>
                    </div>
                    <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-semibold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                      {single.count} pedido{single.count === 1 ? '' : 's'} cobrado{single.count === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                      <span>Proporción cobrada vs pendiente activo</span>
                      <span className="font-semibold text-neutral-700 dark:text-neutral-200">
                        {collectedPct}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-white/10">
                      <div
                        style={{ width: `${collectedPct}%` }}
                        className="h-full rounded-full bg-sky-600 transition-all duration-300 dark:bg-sky-500"
                      />
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="relative mt-5 flex gap-2">
              {/* Eje Y con referencias */}
              <div className="flex h-36 w-11 flex-none flex-col justify-between pb-1 text-right text-[10px] tabular-nums text-neutral-400 dark:text-neutral-500">
                <span>{formatCompactCurrencyCents(maxDailyCents, currency)}</span>
                <span>{formatCompactCurrencyCents(Math.round(maxDailyCents / 2), currency)}</span>
                <span>$0</span>
              </div>

              {/* Área de barras + líneas guía horizontales */}
              <div className="relative flex-1 overflow-x-auto pb-1">
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 flex h-36 flex-col justify-between"
                  aria-hidden="true"
                >
                  <div className="border-t border-dashed border-neutral-200/80 dark:border-white/10" />
                  <div className="border-t border-dashed border-neutral-200/80 dark:border-white/10" />
                  <div className="border-t border-neutral-200 dark:border-white/15" />
                </div>

                <div className="relative z-10 flex h-44 items-end gap-1.5">
                  {data.dailySales.map((day) => {
                    const heightPct =
                      day.totalCents > 0
                        ? Math.max(8, Math.round((day.totalCents / maxDailyCents) * 100))
                        : 2;
                    const showStaticAmount = data.dailySales.length <= 10 && day.totalCents > 0;
                    const isHovered = hoveredDay?.date === day.date;
                    return (
                      <div
                        key={day.date}
                        onMouseEnter={() => setHoveredDay(day)}
                        onMouseLeave={() => setHoveredDay(null)}
                        className="group relative flex min-w-[28px] flex-1 flex-col items-center justify-end gap-1"
                      >
                        {/* Tooltip flotante en hover */}
                        {isHovered && (
                          <div className="pointer-events-none absolute -top-2 z-20 -translate-y-full whitespace-nowrap rounded-lg bg-neutral-900 px-2.5 py-1.5 text-[10px] text-white shadow-lg dark:bg-neutral-100 dark:text-neutral-900">
                            <p className="font-bold">{formatDayLabel(day.date)}</p>
                            <p>{formatCurrencyCents(day.totalCents, currency)}</p>
                            <p className="opacity-80">
                              {day.count} pedido{day.count === 1 ? '' : 's'}
                            </p>
                          </div>
                        )}

                        <div className="flex h-36 w-full flex-col items-center justify-end">
                          {showStaticAmount && (
                            <span className="mb-1 text-[10px] font-semibold tabular-nums text-neutral-600 dark:text-neutral-300">
                              {formatCompactCurrencyCents(day.totalCents, currency)}
                            </span>
                          )}
                          <div
                            style={{ height: `${heightPct}%` }}
                            className={`w-full max-w-[34px] rounded-t-md transition-all ${
                              day.totalCents > 0
                                ? isHovered
                                  ? 'bg-sky-500 shadow-sm dark:bg-sky-400'
                                  : 'bg-sky-600 dark:bg-sky-500'
                                : 'bg-neutral-200 dark:bg-neutral-800'
                            }`}
                          />
                        </div>
                        <span className="truncate text-[10px] text-neutral-500 dark:text-neutral-400">
                          {formatDayLabel(day.date)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Fila 3: Top 5 Productos + Alertas de Stock Bajo */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
          <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
            Top 5 Productos Más Vendidos
          </h2>
          {!data || data.topProducts.length === 0 ? (
            <p className="mt-4 text-xs text-neutral-500 dark:text-neutral-400">
              No hay productos cobrados en este periodo.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-neutral-200 text-neutral-500 dark:border-white/10 dark:text-neutral-400">
                  <tr>
                    <th className="py-2 font-semibold">Producto</th>
                    <th className="py-2 text-right font-semibold">Unidades</th>
                    <th className="py-2 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-white/5">
                  {data.topProducts.map((p) => (
                    <tr key={`${p.productId}-${p.sku}`}>
                      <td className="py-2.5">
                        <div className="font-medium text-neutral-900 dark:text-neutral-100">
                          {p.name}
                        </div>
                        <div className="font-mono text-[10px] text-neutral-500">{p.sku}</div>
                      </td>
                      <td className="py-2.5 text-right font-semibold text-neutral-800 dark:text-neutral-200">
                        {p.unitsSold}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-neutral-900 dark:text-neutral-100">
                        {formatCurrencyCents(p.totalCents, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Alertas de Stock Bajo / Agotado (≤ 5)
            </h2>
            <Link
              to="/admin/catalog/products"
              className="no-print text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              Ver catálogo →
            </Link>
          </div>

          {!data || data.lowStockProducts.length === 0 ? (
            <p className="mt-4 text-xs text-emerald-700 dark:text-emerald-400">
              Todo tu catálogo activo cuenta con stock saludable.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-neutral-100 text-xs dark:divide-white/5">
              {data.lowStockProducts.map((item) => (
                <li
                  key={item.productId}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/admin/catalog/products/${encodeURIComponent(item.productId)}`}
                      className="block truncate font-medium text-neutral-900 hover:text-sky-600 dark:text-neutral-100 dark:hover:text-sky-400"
                    >
                      {item.name}
                    </Link>
                    <span className="font-mono text-[10px] text-neutral-500">{item.sku}</span>
                  </div>
                  <span
                    className={`flex-none rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      item.stock <= 0
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    }`}
                  >
                    {item.stock <= 0 ? 'Agotado (0)' : `${item.stock} disp.`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
        </>
      )}
    </section>
  );
}

export default AdminDashboardPage;
