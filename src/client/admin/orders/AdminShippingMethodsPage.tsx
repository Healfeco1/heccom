import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ShippingMethodConfig } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

const INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100';

function fmtMxn(cents: number | null): string {
  if (cents === null) return '—';
  if (cents === 0) return 'Gratis';
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(cents / 100);
}

export function AdminShippingMethodsPage() {
  const { tenantSlug } = useAdminTenant();

  const [methods, setMethods] = useState<ShippingMethodConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [baseCostMxn, setBaseCostMxn] = useState('0');
  const [freeOverMxn, setFreeOverMxn] = useState('');
  const [estimatedTime, setEstimatedTime] = useState('2-4 días hábiles');
  const [fulfillmentType, setFulfillmentType] = useState<'delivery' | 'pickup'>('delivery');
  const [active, setActive] = useState(true);
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      apiFetch<{ methods: ShippingMethodConfig[] }>('/admin/ordering/shipping-methods', {
        headers: { 'x-tenant-slug': tenantSlug },
        signal,
      })
        .then((res) => {
          setMethods(res.methods ?? []);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los métodos de envío');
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

  const resetForm = () => {
    setEditingId(null);
    setId('');
    setName('');
    setDescription('');
    setBaseCostMxn('99');
    setFreeOverMxn('');
    setEstimatedTime('2-4 días hábiles');
    setFulfillmentType('delivery');
    setActive(true);
    setIsDefault(false);
  };

  const startEdit = (m: ShippingMethodConfig) => {
    setEditingId(m.id);
    setId(m.id);
    setName(m.name);
    setDescription(m.description);
    setBaseCostMxn(String(m.baseCostCents / 100));
    setFreeOverMxn(m.freeOverCents !== null ? String(m.freeOverCents / 100) : '');
    setEstimatedTime(m.estimatedTime);
    setFulfillmentType(m.fulfillmentType);
    setActive(m.active);
    setIsDefault(m.isDefault);
    setToast(null);
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setToast(null);
    try {
      const payload = {
        id: id.trim().toLowerCase(),
        name: name.trim(),
        description: description.trim(),
        baseCostCents: Math.max(0, Math.round((Number(baseCostMxn) || 0) * 100)),
        freeOverCents:
          freeOverMxn.trim() === '' ? null : Math.max(0, Math.round((Number(freeOverMxn) || 0) * 100)),
        estimatedTime: estimatedTime.trim(),
        fulfillmentType,
        active,
        isDefault,
      };
      const url = editingId
        ? `/admin/ordering/shipping-methods/${encodeURIComponent(editingId)}`
        : '/admin/ordering/shipping-methods';
      const res = await apiFetch<{ methods: ShippingMethodConfig[] }>(url, {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify(payload),
      });
      setMethods(res.methods);
      setToast(
        editingId
          ? `Método "${payload.name}" actualizado.`
          : `Método "${payload.name}" agregado.`
      );
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el método de envío');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (m: ShippingMethodConfig) => {
    try {
      const res = await apiFetch<{ methods: ShippingMethodConfig[] }>(
        `/admin/ordering/shipping-methods/${encodeURIComponent(m.id)}`,
        {
          method: 'PUT',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify({ ...m, active: !m.active }),
        }
      );
      setMethods(res.methods);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al actualizar estado');
    }
  };

  const handleDelete = async (methodId: string) => {
    if (!window.confirm(`¿Eliminar el método de envío "${methodId}"?`)) return;
    try {
      const res = await apiFetch<{ methods: ShippingMethodConfig[] }>(
        `/admin/ordering/shipping-methods/${encodeURIComponent(methodId)}`,
        { method: 'DELETE', headers: { 'x-tenant-slug': tenantSlug } }
      );
      setMethods(res.methods);
      if (editingId === methodId) resetForm();
      setToast('Método de envío eliminado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al eliminar');
    }
  };

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Métodos de envío
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Configura los métodos de envío y recolección disponibles en el Checkout del Storefront.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}
      {toast && (
        <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/60 dark:text-emerald-200">
          ✓ {toast}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Nombre</th>
                <th className="px-4 py-3">Costo base</th>
                <th className="px-4 py-3">Gratis desde</th>
                <th className="px-4 py-3">Tiempo estimado</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-neutral-500">
                    Cargando métodos de envío...
                  </td>
                </tr>
              ) : (
                methods.map((m) => (
                  <tr key={m.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                    <td className="px-4 py-3 font-mono text-xs text-neutral-700 dark:text-neutral-300">
                      {m.id}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-neutral-900 dark:text-neutral-100">
                        {m.name}{' '}
                        {m.isDefault && (
                          <span className="ml-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                            Default
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {m.description}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium tabular-nums">
                      {fmtMxn(m.baseCostCents)}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                      {fmtMxn(m.freeOverCents)}
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-400">
                      {m.estimatedTime}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(m)}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          m.active
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-400'
                        }`}
                      >
                        {m.active ? 'Activo' : 'Inactivo'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => startEdit(m)}
                          className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(m.id)}
                          className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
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
      </div>

      {/* Formulario Crear / Editar */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
            {editingId ? `Editar método: ${editingId}` : 'Nuevo método de envío'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-neutral-500 hover:underline dark:text-neutral-400"
            >
              Cancelar edición
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            ID *
            <input
              type="text"
              required
              disabled={Boolean(editingId)}
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="Ej. same-day"
              className={`${INPUT_CLASS} font-mono disabled:opacity-50`}
            />
          </label>
          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Nombre *
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Envío mismo día"
              className={INPUT_CLASS}
            />
          </label>
          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Tipo de entrega
            <select
              value={fulfillmentType}
              onChange={(e) => setFulfillmentType(e.target.value as 'delivery' | 'pickup')}
              className={INPUT_CLASS}
            >
              <option value="delivery">Envío a domicilio</option>
              <option value="pickup">Recoger en tienda</option>
            </select>
          </label>
          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Costo base ($ MXN)
            <input
              type="number"
              min={0}
              step="0.01"
              value={baseCostMxn}
              onChange={(e) => setBaseCostMxn(e.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Envío gratis desde ($ MXN)
            <input
              type="number"
              min={0}
              step="0.01"
              value={freeOverMxn}
              onChange={(e) => setFreeOverMxn(e.target.value)}
              placeholder="Opcional"
              className={INPUT_CLASS}
            />
          </label>
          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Tiempo estimado
            <input
              type="text"
              value={estimatedTime}
              onChange={(e) => setEstimatedTime(e.target.value)}
              placeholder="Ej. 24 horas"
              className={INPUT_CLASS}
            />
          </label>
        </div>

        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
          Descripción
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Breve detalle mostrado al cliente"
            className={INPUT_CLASS}
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-neutral-800 dark:text-neutral-200">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="h-4 w-4 rounded border-neutral-300"
              />
              <span>Activo</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-neutral-800 dark:text-neutral-200">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="h-4 w-4 rounded border-neutral-300"
              />
              <span>Por defecto</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Guardando...' : editingId ? 'Actualizar método' : 'Agregar método'}
          </button>
        </div>
      </form>
    </section>
  );
}

export default AdminShippingMethodsPage;
