import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AdminPaymentKind, PaymentMethodConfig } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

const INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100';

export function AdminPaymentMethodsPage() {
  const { tenantSlug } = useAdminTenant();

  const [methods, setMethods] = useState<PaymentMethodConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<AdminPaymentKind>('spei');
  const [active, setActive] = useState(true);
  const [instructions, setInstructions] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [clabe, setClabe] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      apiFetch<{ methods: PaymentMethodConfig[] }>('/admin/ordering/payment-methods', {
        headers: { 'x-tenant-slug': tenantSlug },
        signal,
      })
        .then((res) => {
          setMethods(res.methods ?? []);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los métodos de pago');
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
    setType('spei');
    setActive(true);
    setInstructions('');
    setBankName('');
    setAccountHolder('');
    setClabe('');
  };

  const startEdit = (m: PaymentMethodConfig) => {
    setEditingId(m.id);
    setId(m.id);
    setName(m.name);
    setType(m.type);
    setActive(m.active);
    setInstructions(m.instructions ?? '');
    setBankName(m.bankDetails?.bankName ?? '');
    setAccountHolder(m.bankDetails?.accountHolder ?? '');
    setClabe(m.bankDetails?.clabe ?? '');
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
        type,
        active,
        instructions: instructions.trim(),
        bankDetails:
          type === 'spei'
            ? {
                bankName: bankName.trim(),
                accountHolder: accountHolder.trim(),
                clabe: clabe.trim(),
              }
            : undefined,
      };
      const url = editingId
        ? `/admin/ordering/payment-methods/${encodeURIComponent(editingId)}`
        : '/admin/ordering/payment-methods';
      const res = await apiFetch<{ methods: PaymentMethodConfig[] }>(url, {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify(payload),
      });
      setMethods(res.methods);
      setToast(
        editingId
          ? `Método de pago "${payload.name}" actualizado.`
          : `Método de pago "${payload.name}" agregado.`
      );
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el método de pago');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (m: PaymentMethodConfig) => {
    try {
      const res = await apiFetch<{ methods: PaymentMethodConfig[] }>(
        `/admin/ordering/payment-methods/${encodeURIComponent(m.id)}`,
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
    if (!window.confirm(`¿Eliminar el método de pago "${methodId}"?`)) return;
    try {
      const res = await apiFetch<{ methods: PaymentMethodConfig[] }>(
        `/admin/ordering/payment-methods/${encodeURIComponent(methodId)}`,
        { method: 'DELETE', headers: { 'x-tenant-slug': tenantSlug } }
      );
      setMethods(res.methods);
      if (editingId === methodId) resetForm();
      setToast('Método de pago eliminado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al eliminar');
    }
  };

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Métodos de pago
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Administra los métodos de pago habilitados en el Checkout y tus datos bancarios SPEI.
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
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Nombre</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Detalles</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-neutral-500">
                    Cargando métodos de pago...
                  </td>
                </tr>
              ) : (
                methods.map((m) => (
                  <tr key={m.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                    <td className="px-4 py-3 font-mono text-xs text-neutral-700 dark:text-neutral-300">
                      {m.id}
                    </td>
                    <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">
                      {m.name}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-mono text-xs uppercase text-neutral-700 dark:bg-white/10 dark:text-neutral-300">
                        {m.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-400">
                      {m.type === 'spei' && m.bankDetails?.clabe
                        ? `${m.bankDetails.bankName || 'Banco'} · CLABE ${m.bankDetails.clabe}`
                        : m.instructions || '—'}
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
            {editingId ? `Editar método: ${editingId}` : 'Nuevo método de pago'}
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

        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            ID *
            <input
              type="text"
              required
              disabled={Boolean(editingId)}
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="Ej. spei"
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
              placeholder="Ej. Transferencia SPEI"
              className={INPUT_CLASS}
            />
          </label>

          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Tipo *
            <select
              value={type}
              onChange={(e) => setType(e.target.value as AdminPaymentKind)}
              className={INPUT_CLASS}
            >
              <option value="spei">SPEI (Transferencia)</option>
              <option value="cash">Efectivo / Sucursal</option>
              <option value="card">Tarjeta (Stripe / MP)</option>
            </select>
          </label>
        </div>

        {type === 'spei' && (
          <div className="grid gap-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-neutral-800/40 sm:grid-cols-3">
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Banco
              <input
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Ej. BBVA México"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Titular
              <input
                type="text"
                value={accountHolder}
                onChange={(e) => setAccountHolder(e.target.value)}
                placeholder="Titular de la cuenta"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              CLABE (18 dígitos)
              <input
                type="text"
                value={clabe}
                onChange={(e) => setClabe(e.target.value)}
                placeholder="012180015432109876"
                className={`${INPUT_CLASS} font-mono`}
              />
            </label>
          </div>
        )}

        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
          Instrucciones para el cliente
          <input
            type="text"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Ej. Envía tu comprobante por WhatsApp indicando tu número de orden."
            className={INPUT_CLASS}
          />
        </label>

        <div className="flex items-center justify-between">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-neutral-800 dark:text-neutral-200">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 rounded border-neutral-300"
            />
            <span>Activo en Checkout</span>
          </label>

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

export default AdminPaymentMethodsPage;
