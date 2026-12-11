import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { CustomerGroup } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface GroupRow extends CustomerGroup {
  memberCount: number;
}

export function AdminCustomerGroupsPage() {
  const { tenantSlug } = useAdminTenant();
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      apiFetch<{ groups: GroupRow[] }>('/admin/customer-groups', {
        headers: { 'x-tenant-slug': tenantSlug },
        signal,
      })
        .then((res) => {
          setGroups(res.groups ?? []);
          setLoading(false);
        })
        .catch((err) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los grupos');
          setLoading(false);
        });
    },
    [tenantSlug]
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/admin/customer-groups', {
        method: 'POST',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify({ name: name.trim(), description: description.trim() }),
      });
      setName('');
      setDescription('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el grupo');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (groupId: string) => {
    if (!window.confirm(`¿Eliminar el grupo "${groupId}"?`)) return;
    await apiFetch(`/admin/customer-groups/${encodeURIComponent(groupId)}`, {
      method: 'DELETE',
      headers: { 'x-tenant-slug': tenantSlug },
    });
    load();
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Grupos de clientes
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Segmenta clientes (VIP, Mayoristas, Frecuentes) para campañas y beneficios.
          </p>
        </div>
        <Link
          to="/admin/customers/import-export"
          className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200"
        >
          Importar / Exportar
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="grid gap-3 rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900 sm:grid-cols-[1fr_2fr_auto]"
      >
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nombre del grupo (ej. VIP)"
          className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descripción breve (opcional)"
          className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
        />
        <button
          type="submit"
          disabled={saving || !name.trim()}
          className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          + Crear grupo
        </button>
      </form>

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
            <tr>
              <th className="px-4 py-3">ID</th>
              <th className="px-3 py-3">Nombre</th>
              <th className="px-3 py-3">Descripción</th>
              <th className="px-3 py-3 text-center">Miembros</th>
              <th className="px-4 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-neutral-500">
                  Cargando grupos...
                </td>
              </tr>
            ) : (
              groups.map((g) => (
                <tr key={g.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                  <td className="px-4 py-3 font-mono font-semibold text-neutral-800 dark:text-neutral-200">
                    {g.id}
                  </td>
                  <td className="px-3 py-3 font-semibold text-neutral-900 dark:text-neutral-100">
                    {g.name}
                  </td>
                  <td className="px-3 py-3 text-neutral-600 dark:text-neutral-400">
                    {g.description || '—'}
                  </td>
                  <td className="px-3 py-3 text-center font-semibold">{g.memberCount}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => void handleDelete(g.id)}
                      className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
                    >
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default AdminCustomerGroupsPage;
