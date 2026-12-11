import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ContentAsset } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface AdminContentAssetRow extends ContentAsset {
  status: 'online' | 'offline' | 'scheduled';
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function AdminContentAssetsPage() {
  const { tenantSlug } = useAdminTenant();

  const [query, setQuery] = useState('');
  const [items, setItems] = useState<AdminContentAssetRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'copy' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    (q: string, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      apiFetch<{ items: AdminContentAssetRow[] }>('/admin/content-assets', {
        params: q.trim() ? { q: q.trim() } : undefined,
        headers: { 'x-tenant-slug': tenantSlug },
        signal,
      })
        .then((res) => {
          setItems(res.items ?? []);
          setSelectedIds(new Set());
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los Content Assets');
          setLoading(false);
        });
    },
    [tenantSlug]
  );

  useEffect(() => {
    const controller = new AbortController();
    load(query, controller.signal);
    return () => controller.abort();
  }, [load, query]);

  const allSelected = items.length > 0 && items.every((i) => selectedIds.has(i.id));

  const toggleAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(items.map((i) => i.id)));
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopy = async () => {
    if (selectedIds.size === 0) return;
    setBusy('copy');
    setError(null);
    try {
      for (const id of selectedIds) {
        await apiFetch(`/admin/content-assets/${encodeURIComponent(id)}/copy`, {
          method: 'POST',
          headers: { 'x-tenant-slug': tenantSlug },
        });
      }
      load(query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron copiar los assets');
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`¿Eliminar ${selectedIds.size} Content Asset(s)?`)) return;
    setBusy('delete');
    setError(null);
    try {
      for (const id of selectedIds) {
        await apiFetch(`/admin/content-assets/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { 'x-tenant-slug': tenantSlug },
        });
      }
      load(query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron eliminar los assets');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Content Assets / Slots
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Administra slots de contenido, campos propios por slot y bloques HTML consumibles desde{' '}
          <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs dark:bg-white/10">
            GET /api/content/:id
          </code>
          .
        </p>
      </div>

      {/* Buscador */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-white/10 dark:bg-neutral-900">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por ID o Name (ej. top-promo-bar, home-hero)..."
          className="flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="text-xs text-neutral-500 hover:underline dark:text-neutral-400"
          >
            Limpiar
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {/* Tabla */}
      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Seleccionar todos"
                    checked={allSelected}
                    onChange={toggleAll}
                    className="h-4 w-4 rounded border-neutral-300"
                  />
                </th>
                <th className="px-3 py-2.5">ID</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Tipo / Slot</th>
                <th className="px-3 py-2.5">Estado</th>
                <th className="px-3 py-2.5">Fecha de creación</th>
                <th className="px-3 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    Cargando Content Assets...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">
                    No se encontraron Content Assets.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Seleccionar ${item.id}`}
                        checked={selectedIds.has(item.id)}
                        onChange={() => toggleRow(item.id)}
                        className="h-4 w-4 rounded border-neutral-300"
                      />
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs">
                      <Link
                        to={`/admin/content/assets/${encodeURIComponent(item.id)}`}
                        className="text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {item.id}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">
                      <Link
                        to={`/admin/content/assets/${encodeURIComponent(item.id)}`}
                        className="font-medium text-neutral-900 hover:text-blue-600 dark:text-neutral-100 dark:hover:text-blue-400"
                      >
                        {item.name}
                      </Link>
                      {item.customFields.length > 0 && (
                        <span className="ml-2 text-[11px] text-neutral-400">
                          · {item.customFields.length} campo(s)
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-neutral-600 dark:text-neutral-400">
                      {item.slotType}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          item.status === 'online'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : item.status === 'scheduled'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                              : 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-400'
                        }`}
                      >
                        {item.status === 'online'
                          ? 'Online'
                          : item.status === 'scheduled'
                            ? 'Programado'
                            : 'Offline'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-neutral-600 dark:text-neutral-400">
                      {formatDate(item.createdAt)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-3">
                        <Link
                          to={`/admin/content/assets/${encodeURIComponent(item.id)}`}
                          className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Editar
                        </Link>
                        <a
                          href={`/api/content/${encodeURIComponent(item.id)}?tenant=${encodeURIComponent(tenantSlug)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Ver JSON público"
                          className="text-xs text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
                        >
                          View ↗
                        </a>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Barra de acciones */}
        <div className="flex flex-wrap items-center gap-2 border-t border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-white/10 dark:bg-neutral-800/40">
          <Link
            to="/admin/content/assets/new"
            className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Nuevo
          </Link>
          <button
            type="button"
            disabled={selectedIds.size === 0 || busy !== null}
            onClick={handleCopy}
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-40 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
          >
            {busy === 'copy' ? 'Copiando...' : 'Copiar'}
          </button>
          <button
            type="button"
            disabled={selectedIds.size === 0 || busy !== null}
            onClick={handleDelete}
            className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
          >
            {busy === 'delete' ? 'Eliminando...' : 'Eliminar'}
          </button>
        </div>
      </div>
    </section>
  );
}

export default AdminContentAssetsPage;
