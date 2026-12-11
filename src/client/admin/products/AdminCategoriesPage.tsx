import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface CategoryRow {
  id: string;
  slug: string;
  name: string;
}

export function AdminCategoriesPage() {
  const { tenantSlug } = useAdminTenant();
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    apiFetch<{ categories: CategoryRow[] }>('/admin/products', {
      params: { page: 1, pageSize: 1 },
      headers: { 'x-tenant-slug': tenantSlug },
      signal: controller.signal,
    })
      .then((res) => {
        setCategories(res.categories ?? []);
        setLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setLoading(false);
      });
    return () => controller.abort();
  }, [tenantSlug]);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Catálogos
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Categorías activas publicadas en el menú y filtros del Storefront.
          </p>
        </div>
        <Link
          to="/admin/catalog/products"
          className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
        >
          Ver productos →
        </Link>
      </div>

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        {loading ? (
          <div className="p-6 text-sm text-neutral-500 dark:text-neutral-400">
            Cargando categorías...
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="px-4 py-3">Nombre</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {categories.map((cat) => (
                <tr key={cat.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                  <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">
                    {cat.name}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-neutral-600 dark:text-neutral-400">
                    {cat.slug}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/admin/catalog/products?category=${encodeURIComponent(cat.slug)}`}
                      className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Ver productos
                    </Link>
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

export default AdminCategoriesPage;
