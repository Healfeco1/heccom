import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

interface CategoryFormState {
  name: string;
  slug: string;
  description: string;
  sortOrder: string;
  isActive: boolean;
}

const EMPTY_FORM: CategoryFormState = {
  name: '',
  slug: '',
  description: '',
  sortOrder: '0',
  isActive: true,
};

function toSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function AdminCategoriesPage() {
  const { tenantSlug } = useAdminTenant();
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modal Crear / Editar
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [form, setForm] = useState<CategoryFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Eliminación
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadCategories = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      apiFetch<{ categories: CategoryRow[] }>('/admin/categories', {
        params: {
          ...(search.trim() ? { q: search.trim() } : {}),
          ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
        },
        headers: { 'x-tenant-slug': tenantSlug },
        signal,
      })
        .then((res) => {
          setCategories(res.categories ?? []);
          setLoading(false);
        })
        .catch((err) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudieron cargar las categorías.');
          setLoading(false);
        });
    },
    [tenantSlug, search, statusFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => loadCategories(controller.signal), 120);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadCategories]);

  const openCreateModal = () => {
    setEditing(null);
    setSlugTouched(false);
    setForm({
      ...EMPTY_FORM,
      sortOrder: String(categories.length),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (cat: CategoryRow) => {
    setEditing(cat);
    setSlugTouched(true);
    setForm({
      name: cat.name,
      slug: cat.slug,
      description: cat.description ?? '',
      sortOrder: String(cat.sortOrder),
      isActive: cat.isActive,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setEditing(null);
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = form.name.trim();
    const trimmedSlug = toSlug(form.slug.trim() || trimmedName);
    if (trimmedName.length < 2) {
      setFormError('El nombre debe tener al menos 2 caracteres.');
      return;
    }
    if (!trimmedSlug) {
      setFormError('Ingresa un slug válido (ej. proteinas-vegetales).');
      return;
    }

    const parsedOrder = Number(form.sortOrder);
    if (!Number.isFinite(parsedOrder) || parsedOrder < 0) {
      setFormError('La posición debe ser un número entero mayor o igual a 0.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: trimmedName,
        slug: trimmedSlug,
        description: form.description.trim() || null,
        sortOrder: Math.round(parsedOrder),
        isActive: form.isActive,
      };

      if (editing) {
        await apiFetch(`/admin/categories/${encodeURIComponent(editing.id)}`, {
          method: 'PATCH',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify(payload),
        });
        setToast(`Categoría "${trimmedName}" actualizada.`);
      } else {
        await apiFetch('/admin/categories', {
          method: 'POST',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify(payload),
        });
        setToast(`Categoría "${trimmedName}" creada.`);
      }

      setModalOpen(false);
      setEditing(null);
      loadCategories();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar la categoría.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: CategoryRow) => {
    const confirmMsg =
      cat.productCount > 0
        ? `La categoría "${cat.name}" tiene ${cat.productCount} producto(s) asociado(s). Si la eliminas, los productos permanecerán en el catálogo pero sin esta categoría. ¿Deseas continuar?`
        : `¿Eliminar la categoría "${cat.name}"? Esta acción no se puede deshacer.`;

    if (!window.confirm(confirmMsg)) return;

    setDeletingId(cat.id);
    setError(null);
    setToast(null);
    try {
      const query = cat.productCount > 0 ? '?force=true' : '';
      await apiFetch(`/admin/categories/${encodeURIComponent(cat.id)}${query}`, {
        method: 'DELETE',
        headers: { 'x-tenant-slug': tenantSlug },
      });
      setToast(`Categoría "${cat.name}" eliminada.`);
      loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la categoría.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Categorías
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Administra las categorías publicadas en el menú y filtros del Storefront.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/admin/catalog/products"
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            Ver productos →
          </Link>
          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
          >
            + Nueva categoría
          </button>
        </div>
      </div>

      {/* Barra de búsqueda y filtros estilo BM */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-white/10 dark:bg-neutral-900">
        <div className="flex min-w-[240px] flex-1 items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre o slug..."
            className="w-full max-w-md rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-950 dark:text-neutral-100"
          />
          <select
            aria-label="Filtrar por estado"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-800 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-950 dark:text-neutral-100"
          >
            <option value="all">Todas</option>
            <option value="active">Activas</option>
            <option value="inactive">Inactivas</option>
          </select>
        </div>
        <span className="text-xs text-neutral-500 dark:text-neutral-400">
          {categories.length} categoría{categories.length === 1 ? '' : 's'}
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

      {toast && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          ✓ {toast}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        {loading ? (
          <div className="p-6 text-sm text-neutral-500 dark:text-neutral-400">
            Cargando categorías...
          </div>
        ) : categories.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
              No se encontraron categorías.
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Crea tu primera categoría para organizar el catálogo del Storefront.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
                <tr>
                  <th className="w-16 px-4 py-3">Orden</th>
                  <th className="px-4 py-3">Nombre</th>
                  <th className="px-4 py-3">Slug</th>
                  <th className="px-4 py-3 text-center">Productos</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                {categories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                    <td className="px-4 py-3 font-mono text-neutral-500 dark:text-neutral-400">
                      {cat.sortOrder}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openEditModal(cat)}
                        className="text-left font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {cat.name}
                      </button>
                      {cat.description && (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                          {cat.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-neutral-600 dark:text-neutral-400">
                      {cat.slug}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Link
                        to={`/admin/catalog/products?category=${encodeURIComponent(cat.slug)}`}
                        className="inline-flex items-center rounded-full bg-neutral-100 px-2.5 py-0.5 font-medium text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                      >
                        {cat.productCount}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          cat.isActive
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400'
                        }`}
                      >
                        {cat.isActive ? 'Activa' : 'Inactiva'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openEditModal(cat)}
                          className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === cat.id}
                          onClick={() => void handleDelete(cat)}
                          className="font-semibold text-rose-600 hover:underline disabled:opacity-40 dark:text-rose-400"
                        >
                          {deletingId === cat.id ? 'Eliminando...' : 'Eliminar'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Crear / Editar Categoría */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="category-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
          onClick={closeModal}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2
                id="category-modal-title"
                className="text-base font-bold text-neutral-900 dark:text-neutral-100"
              >
                {editing ? `Editar categoría: ${editing.name}` : 'Nueva categoría'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Cerrar"
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Nombre *
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        name: nextName,
                        slug: slugTouched ? prev.slug : toSlug(nextName),
                      }));
                    }}
                    placeholder="Ej. Proteínas vegetales"
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-2">
                  Slug (URL) *
                  <input
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setForm((prev) => ({ ...prev, slug: e.target.value }));
                    }}
                    placeholder="proteinas-vegetales"
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 font-mono text-xs text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </label>

                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Posición
                  <input
                    type="number"
                    min={0}
                    max={99999}
                    value={form.sortOrder}
                    onChange={(e) => setForm((prev) => ({ ...prev, sortOrder: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Descripción (opcional)
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={form.description}
                    onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                    placeholder="Breve descripción de la categoría..."
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                  className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                />
                Categoría activa (visible en navegación y filtros del Storefront)
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={closeModal}
                  className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                >
                  {saving ? 'Guardando...' : editing ? 'Guardar cambios' : 'Crear categoría'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminCategoriesPage;
