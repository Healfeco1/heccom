import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SystemObjectSummary } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

export function AdminSystemObjectsPage() {
  const { tenantSlug } = useAdminTenant();
  const [objects, setObjects] = useState<SystemObjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    apiFetch<{ objects: SystemObjectSummary[] }>('/admin/system-objects', {
      headers: { 'x-tenant-slug': tenantSlug },
      signal: controller.signal,
    })
      .then((res) => {
        setObjects(res.objects ?? []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los System Objects');
        setLoading(false);
      });
    return () => controller.abort();
  }, [tenantSlug]);

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          System Object Types
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Define atributos personalizados dinámicos que aparecen automáticamente en los formularios
          del Business Manager.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
        >
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        {loading ? (
          <div className="p-6 text-sm text-neutral-500 dark:text-neutral-400">
            Cargando objetos del sistema...
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="px-4 py-3">Object Type</th>
                <th className="px-4 py-3">Descripción</th>
                <th className="px-4 py-3 text-right">Atributos definidos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {objects.map((obj) => (
                <tr key={obj.objectType} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                  <td className="px-4 py-3">
                    <Link
                      to={`/admin/system-objects/${encodeURIComponent(obj.objectType)}`}
                      className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {obj.label}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400">
                    {obj.description}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="inline-flex rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-800 dark:bg-white/10 dark:text-neutral-200">
                      {obj.attributeCount}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

export default AdminSystemObjectsPage;
