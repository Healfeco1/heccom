import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { CustomerGroup, PublicCustomer } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface CustomerRow extends PublicCustomer {
  ordersCount: number;
}

interface CustomersListResponse {
  items: CustomerRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  groups: CustomerGroup[];
}

export function AdminCustomersPage() {
  const { tenantSlug } = useAdminTenant();
  const navigate = useNavigate();

  const [searchTab, setSearchTab] = useState<'simple' | 'advanced'>('simple');
  const [query, setQuery] = useState('');
  const [enabledFilter, setEnabledFilter] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<'10' | '50' | '100' | 'all'>('10');

  const [items, setItems] = useState<CustomerRow[]>([]);
  const [groups, setGroups] = useState<CustomerGroup[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCustomers = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      apiFetch<CustomersListResponse>('/admin/customers', {
        params: {
          q: query.trim() || undefined,
          enabled: enabledFilter || undefined,
          group: groupFilter || undefined,
          page,
          pageSize,
        },
        headers: { 'x-tenant-slug': tenantSlug },
        signal,
      })
        .then((res) => {
          setItems(res.items ?? []);
          setGroups(res.groups ?? []);
          setTotal(res.total ?? 0);
          setTotalPages(res.totalPages ?? 1);
          setSelectedIds([]);
          setLoading(false);
        })
        .catch((err) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los clientes');
          setLoading(false);
        });
    },
    [enabledFilter, groupFilter, page, pageSize, query, tenantSlug]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadCustomers(controller.signal);
    return () => controller.abort();
  }, [loadCustomers]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    loadCustomers();
  };

  const handleDeleteOne = async (c: CustomerRow) => {
    if (!window.confirm(`¿Eliminar al cliente ${c.customerNo} (${c.email})?`)) return;
    try {
      await apiFetch(`/admin/customers/${encodeURIComponent(c.id)}`, {
        method: 'DELETE',
        headers: { 'x-tenant-slug': tenantSlug },
      });
      loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el cliente');
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`¿Eliminar ${selectedIds.length} cliente(s) seleccionado(s)?`)) return;
    for (const id of selectedIds) {
      await apiFetch(`/admin/customers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'x-tenant-slug': tenantSlug },
      }).catch(() => undefined);
    }
    loadCustomers();
  };

  const allChecked = items.length > 0 && selectedIds.length === items.length;
  const startIdx = total === 0 ? 0 : (page - 1) * (pageSize === 'all' ? total : Number(pageSize)) + 1;
  const endIdx = pageSize === 'all' ? total : Math.min(total, page * Number(pageSize));

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Clientes</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Administra cuentas registradas, direcciones guardadas, grupos y credenciales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/customers/import-export"
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            Importar / Exportar
          </Link>
          <Link
            to="/admin/customers/groups"
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            Grupos
          </Link>
          <Link
            to="/admin/customers/new"
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            + Nuevo cliente
          </Link>
        </div>
      </div>

      {/* Panel Customer Search (mismo cascarón que Products) */}
      <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-2.5 dark:border-white/10">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
            Búsqueda de clientes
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
              placeholder="Buscar por Customer No., nombre, apellido, correo o código postal..."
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
                  value={enabledFilter}
                  onChange={(e) => {
                    setEnabledFilter(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="">Todos</option>
                  <option value="true">Activo</option>
                  <option value="false">Inactivo</option>
                </select>
              </label>

              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Grupo de clientes
                <select
                  value={groupFilter}
                  onChange={(e) => {
                    setGroupFilter(e.target.value);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="">Todos los grupos</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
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
        {selectedIds.length > 0 && (
          <div className="flex items-center justify-between border-b border-neutral-200 bg-blue-50/70 px-4 py-2 text-xs dark:border-white/10 dark:bg-blue-950/30">
            <span className="font-semibold text-blue-800 dark:text-blue-200">
              {selectedIds.length} seleccionado(s)
            </span>
            <button
              type="button"
              onClick={() => void handleDeleteSelected()}
              className="rounded-md bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-700"
            >
              Eliminar seleccionados
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? items.map((i) => i.id) : [])
                    }
                  />
                </th>
                <th className="px-3 py-3 font-semibold">Customer No.</th>
                <th className="px-3 py-3 font-semibold">Nombre</th>
                <th className="px-3 py-3 font-semibold">Apellido</th>
                <th className="px-3 py-3 font-semibold">Email</th>
                <th className="px-3 py-3 font-semibold">Estado</th>
                <th className="px-3 py-3 text-center font-semibold">Pedidos</th>
                <th className="px-4 py-3 text-right font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-neutral-500">
                    Cargando clientes...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-neutral-500">
                    No se encontraron clientes.
                  </td>
                </tr>
              ) : (
                items.map((c) => (
                  <tr key={c.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(c.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)
                          )
                        }
                      />
                    </td>
                    <td className="px-3 py-3 font-mono font-semibold">
                      <Link
                        to={`/admin/customers/${encodeURIComponent(c.id)}`}
                        className="text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {c.customerNo}
                      </Link>
                    </td>
                    <td className="px-3 py-3 font-medium text-neutral-900 dark:text-neutral-100">
                      {c.firstName || c.name}
                    </td>
                    <td className="px-3 py-3 text-neutral-700 dark:text-neutral-300">
                      {c.lastName || '—'}
                    </td>
                    <td className="px-3 py-3 text-neutral-700 dark:text-neutral-300">{c.email}</td>
                    <td className="px-3 py-3">
                      {c.enabled ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Activo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-neutral-400" />
                          Inactivo
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold text-neutral-700 dark:text-neutral-300">
                      {c.ordersCount}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/customers/${encodeURIComponent(c.id)}`)}
                          className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteOne(c)}
                          className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
                        >
                          Eliminar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Barra de paginación estilo BM */}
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
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-neutral-300 px-2 py-0.5 disabled:opacity-40 dark:border-white/15"
            >
              ‹ Anterior
            </button>
            <span className="px-2">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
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

export default AdminCustomersPage;
