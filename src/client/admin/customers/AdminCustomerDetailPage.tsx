import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { CustomerAddress, CustomerGroup, PublicCustomer } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { CustomAttributesSection } from '../components/CustomAttributesSection';
import { useAdminBreadcrumb } from '../layout/AdminBreadcrumbContext';
import { useAdminTenant } from '../layout/AdminTenantContext';

type CustomerTab = 'general' | 'addresses' | 'groups';

interface CustomerFormState {
  customerNo: string;
  enabled: boolean;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  newPassword: string;
  confirmPassword: string;
  groups: string[];
  customAttributes: Record<string, unknown>;
}

const EMPTY_FORM: CustomerFormState = {
  customerNo: '',
  enabled: true,
  email: '',
  firstName: '',
  lastName: '',
  phone: '',
  newPassword: '',
  confirmPassword: '',
  groups: [],
  customAttributes: {},
};

const EMPTY_ADDR = {
  id: '',
  label: '',
  firstName: '',
  lastName: '',
  street: '',
  intNumber: '',
  neighborhood: '',
  city: '',
  postalCode: '',
  state: '',
  country: 'México',
  phone: '',
  isDefaultShipping: false,
  isDefaultBilling: false,
  rfc: '',
};

const INPUT_CLASS =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100';

function generateRandomPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
  let out = '';
  for (let i = 0; i < 12; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function AdminCustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { tenantSlug } = useAdminTenant();
  const { setTailLabel } = useAdminBreadcrumb();

  const tabParam = searchParams.get('tab');
  const activeTab: CustomerTab =
    tabParam === 'addresses' || tabParam === 'groups' ? tabParam : 'general';

  const setActiveTab = (next: CustomerTab) => {
    const p = new URLSearchParams(searchParams);
    p.set('tab', next);
    setSearchParams(p, { replace: true });
  };

  const [form, setForm] = useState<CustomerFormState>(EMPTY_FORM);
  const [initialForm, setInitialForm] = useState<CustomerFormState>(EMPTY_FORM);
  const [customerMeta, setCustomerMeta] = useState<{
    createdAt: string;
    lastLoginAt: string | null;
    addresses: CustomerAddress[];
  }>({ createdAt: '', lastLoginAt: null, addresses: [] });
  const [availableGroups, setAvailableGroups] = useState<CustomerGroup[]>([]);

  // Editor de dirección en tab Addresses
  const [editingAddr, setEditingAddr] = useState<typeof EMPTY_ADDR | null>(null);
  const [addrSaving, setAddrSaving] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const label = isNew
      ? 'Nuevo cliente'
      : `${form.customerNo || id} - ${`${form.firstName} ${form.lastName}`.trim() || form.email}`;
    setTailLabel(label);
    return () => setTailLabel(null);
  }, [form.customerNo, form.email, form.firstName, form.lastName, id, isNew, setTailLabel]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    if (isNew) {
      apiFetch<{ groups: CustomerGroup[] }>('/admin/customer-groups', {
        headers: { 'x-tenant-slug': tenantSlug },
        signal: controller.signal,
      })
        .then((res) => {
          setAvailableGroups(res.groups ?? []);
          setForm(EMPTY_FORM);
          setInitialForm(EMPTY_FORM);
          setLoading(false);
        })
        .catch((err) => {
          if (isAbortError(err)) return;
          setLoading(false);
        });
      return () => controller.abort();
    }

    apiFetch<{ customer: PublicCustomer; groups: CustomerGroup[] }>(
      `/admin/customers/${encodeURIComponent(id)}`,
      {
        headers: { 'x-tenant-slug': tenantSlug },
        signal: controller.signal,
      }
    )
      .then(({ customer, groups }) => {
        setAvailableGroups(groups ?? []);
        setCustomerMeta({
          createdAt: customer.createdAt,
          lastLoginAt: customer.lastLoginAt,
          addresses: customer.addresses ?? [],
        });
        const hydrated: CustomerFormState = {
          customerNo: customer.customerNo,
          enabled: customer.enabled,
          email: customer.email,
          firstName: customer.firstName,
          lastName: customer.lastName,
          phone: customer.phone,
          newPassword: '',
          confirmPassword: '',
          groups: customer.groups ?? [],
          customAttributes: customer.customAttributes ?? {},
        };
        setForm(hydrated);
        setInitialForm(hydrated);
        setLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el cliente');
        setLoading(false);
      });

    return () => controller.abort();
  }, [id, isNew, tenantSlug]);

  const changedFields = useMemo<Record<string, unknown>>(() => {
    const diff: Record<string, unknown> = {};
    if (form.customerNo.trim() !== initialForm.customerNo.trim()) {
      diff.customerNo = form.customerNo.trim();
    }
    if (form.enabled !== initialForm.enabled) diff.enabled = form.enabled;
    if (form.email.trim().toLowerCase() !== initialForm.email.trim().toLowerCase()) {
      diff.email = form.email.trim().toLowerCase();
    }
    if (form.firstName.trim() !== initialForm.firstName.trim()) {
      diff.firstName = form.firstName.trim();
    }
    if (form.lastName.trim() !== initialForm.lastName.trim()) {
      diff.lastName = form.lastName.trim();
    }
    if (form.phone.trim() !== initialForm.phone.trim()) diff.phone = form.phone.trim();
    if (form.newPassword.trim()) diff.password = form.newPassword.trim();
    if (JSON.stringify(form.groups) !== JSON.stringify(initialForm.groups)) {
      diff.groups = form.groups;
    }
    if (JSON.stringify(form.customAttributes) !== JSON.stringify(initialForm.customAttributes)) {
      diff.customAttributes = form.customAttributes;
    }
    return diff;
  }, [form, initialForm]);

  const hasChanges = Object.keys(changedFields).length > 0;
  const canSave = isNew ? Boolean(form.email.trim()) && !saving : hasChanges && !saving;

  // Unsaved changes guard
  useEffect(() => {
    if (!hasChanges) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasChanges]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setToast(null);
    if (form.newPassword && form.newPassword !== form.confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSaving(true);
    try {
      if (isNew) {
        const created = await apiFetch<{ customer: PublicCustomer }>('/admin/customers', {
          method: 'POST',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify({
            customerNo: form.customerNo.trim() || undefined,
            enabled: form.enabled,
            email: form.email.trim(),
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            phone: form.phone.trim(),
            password: form.newPassword.trim() || undefined,
            groups: form.groups,
            customAttributes: form.customAttributes,
          }),
        });
        setToast('Cliente creado correctamente.');
        navigate(`/admin/customers/${encodeURIComponent(created.customer.id)}`, { replace: true });
      } else {
        const res = await apiFetch<{ customer: PublicCustomer }>(
          `/admin/customers/${encodeURIComponent(id!)}`,
          {
            method: 'PATCH',
            headers: { 'x-tenant-slug': tenantSlug },
            body: JSON.stringify(changedFields),
          }
        );
        const c = res.customer;
        const synced: CustomerFormState = {
          customerNo: c.customerNo,
          enabled: c.enabled,
          email: c.email,
          firstName: c.firstName,
          lastName: c.lastName,
          phone: c.phone,
          newPassword: '',
          confirmPassword: '',
          groups: c.groups ?? [],
          customAttributes: c.customAttributes ?? {},
        };
        setForm(synced);
        setInitialForm(synced);
        setToast('Cambios guardados correctamente.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el cliente');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingAddr || isNew || !id) return;
    setAddrSaving(true);
    setError(null);
    try {
      const isEdit = Boolean(
        editingAddr.id && customerMeta.addresses.some((a) => a.id === editingAddr.id)
      );
      const url = isEdit
        ? `/admin/customers/${encodeURIComponent(id)}/addresses/${encodeURIComponent(editingAddr.id)}`
        : `/admin/customers/${encodeURIComponent(id)}/addresses`;
      const res = await apiFetch<{ customer: PublicCustomer }>(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify({
          ...editingAddr,
          label: editingAddr.label.trim() || editingAddr.id.trim() || 'Dirección',
          recipientName: `${editingAddr.firstName} ${editingAddr.lastName}`.trim(),
        }),
      });
      setCustomerMeta((prev) => ({ ...prev, addresses: res.customer.addresses }));
      setEditingAddr(null);
      setToast('Dirección guardada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la dirección');
    } finally {
      setAddrSaving(false);
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    if (!id || !window.confirm(`¿Eliminar la dirección "${addressId}"?`)) return;
    try {
      const res = await apiFetch<{ customer: PublicCustomer }>(
        `/admin/customers/${encodeURIComponent(id)}/addresses/${encodeURIComponent(addressId)}`,
        {
          method: 'DELETE',
          headers: { 'x-tenant-slug': tenantSlug },
        }
      );
      setCustomerMeta((prev) => ({ ...prev, addresses: res.customer.addresses }));
      setToast('Dirección eliminada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la dirección');
    }
  };

  if (loading) {
    return <p className="py-10 text-center text-sm text-neutral-500">Cargando cliente...</p>;
  }

  return (
    <section className="space-y-5">
      {/* Header + Barra de acciones */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            {isNew
              ? 'Nuevo cliente'
              : `${form.customerNo} - ${`${form.firstName} ${form.lastName}`.trim() || form.email}`}
          </h1>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              form.enabled
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'bg-neutral-500/10 text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {form.enabled ? 'Activo' : 'Inactivo'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasChanges}
            onClick={() => {
              setForm(initialForm);
              setToast('Cambios restablecidos.');
            }}
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-300"
          >
            Restablecer
          </button>
          <button
            type="submit"
            form="customer-editor-form"
            disabled={!canSave}
            className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
          >
            {saving ? 'Guardando...' : 'Guardar (Apply)'}
          </button>
        </div>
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

      {/* 3 Pestañas limpias */}
      <div className="flex gap-1 border-b border-neutral-200 dark:border-white/10">
        {[
          { id: 'general', label: 'General' },
          { id: 'addresses', label: `Addresses (${customerMeta.addresses.length})` },
          { id: 'groups', label: `Customer Groups (${form.groups.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as CustomerTab)}
            className={`border-b-2 px-4 py-2 text-xs font-semibold transition ${
              activeTab === t.id
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <form id="customer-editor-form" onSubmit={handleSave} className="space-y-6">
        {/* TAB 1: GENERAL */}
        {activeTab === 'general' && (
          <div className="space-y-5">
            {/* Credenciales */}
            <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
              <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                Credenciales
              </h2>

              {!isNew && (
                <div className="grid gap-3 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600 dark:bg-neutral-800/40 dark:text-neutral-400 sm:grid-cols-2">
                  <div>
                    <span className="font-semibold">Creación:</span>{' '}
                    {customerMeta.createdAt
                      ? new Date(customerMeta.createdAt).toLocaleString('es-MX')
                      : '—'}
                  </div>
                  <div>
                    <span className="font-semibold">Último acceso:</span>{' '}
                    {customerMeta.lastLoginAt
                      ? new Date(customerMeta.lastLoginAt).toLocaleString('es-MX')
                      : 'Sin accesos'}
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-center gap-2 sm:col-span-2">
                  <input
                    id="customer-enabled"
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                  />
                  <label
                    htmlFor="customer-enabled"
                    className="text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                  >
                    Activo (Enabled)
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Customer No.
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      value={form.customerNo}
                      onChange={(e) => setForm({ ...form, customerNo: e.target.value })}
                      placeholder="00000001 (automático si se deja vacío)"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await apiFetch<{ customerNo: string }>(
                            '/admin/customers/next-number',
                            { headers: { 'x-tenant-slug': tenantSlug } }
                          );
                          setForm((prev) => ({ ...prev, customerNo: res.customerNo }));
                        } catch {
                          setForm((prev) => ({ ...prev, customerNo: '00000001' }));
                        }
                      }}
                      className="flex-none rounded-lg border border-neutral-300 px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      Generar
                    </button>
                  </div>
                </div>

                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Login / Email *
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className={`${INPUT_CLASS} mt-1`}
                  />
                </label>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Nueva contraseña (opcional)
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      value={form.newPassword}
                      onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
                      placeholder="Dejar vacío para no cambiar"
                      className={INPUT_CLASS}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const pwd = generateRandomPassword();
                        setForm({ ...form, newPassword: pwd, confirmPassword: pwd });
                      }}
                      className="flex-none rounded-lg border border-neutral-300 px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      Generar
                    </button>
                  </div>
                </div>

                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Confirmar contraseña
                  <input
                    type="text"
                    value={form.confirmPassword}
                    onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                    className={`${INPUT_CLASS} mt-1`}
                  />
                </label>
              </div>
            </div>

            {/* Atributos de perfil */}
            <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
              <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                Atributos de perfil
              </h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Nombre
                  <input
                    type="text"
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    className={`${INPUT_CLASS} mt-1`}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Apellido
                  <input
                    type="text"
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    className={`${INPUT_CLASS} mt-1`}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Teléfono
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className={`${INPUT_CLASS} mt-1`}
                  />
                </label>
              </div>
            </div>

            <CustomAttributesSection
              objectType="Customer"
              values={form.customAttributes}
              onChange={(next) => setForm({ ...form, customAttributes: next })}
              title="Atributos personalizados (Customer)"
            />
          </div>
        )}

        {/* TAB 2: ADDRESSES */}
        {activeTab === 'addresses' && (
          <div className="space-y-4">
            {isNew ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
                Guarda primero el cliente en la pestaña <strong>General</strong> para administrar
                sus direcciones.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                    {customerMeta.addresses.length} dirección(es) registrada(s)
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingAddr({
                        ...EMPTY_ADDR,
                        firstName: form.firstName,
                        lastName: form.lastName,
                        phone: form.phone,
                      })
                    }
                    className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    + Nueva dirección
                  </button>
                </div>

                <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
                      <tr>
                        <th className="px-4 py-2.5">Address ID / Nombre</th>
                        <th className="px-3 py-2.5">Resumen</th>
                        <th className="px-3 py-2.5">Uso</th>
                        <th className="px-4 py-2.5 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                      {customerMeta.addresses.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center text-neutral-500">
                            Sin direcciones guardadas.
                          </td>
                        </tr>
                      ) : (
                        customerMeta.addresses.map((addr) => (
                          <tr key={addr.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                            <td className="px-4 py-2.5 font-semibold text-blue-600 dark:text-blue-400">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingAddr({
                                    id: addr.id,
                                    label: addr.label,
                                    firstName: addr.firstName ?? '',
                                    lastName: addr.lastName ?? '',
                                    street: addr.street,
                                    intNumber: addr.intNumber ?? '',
                                    neighborhood: addr.neighborhood ?? '',
                                    city: addr.city,
                                    postalCode: addr.postalCode,
                                    state: addr.state,
                                    country: addr.country || 'México',
                                    phone: addr.phone,
                                    isDefaultShipping: addr.isDefaultShipping,
                                    isDefaultBilling: addr.isDefaultBilling,
                                    rfc: addr.rfc ?? '',
                                  })
                                }
                                className="hover:underline"
                              >
                                {addr.label || addr.id}
                              </button>
                            </td>
                            <td className="px-3 py-2.5 text-neutral-700 dark:text-neutral-300">
                              {[addr.street, addr.city, addr.state, addr.postalCode]
                                .filter(Boolean)
                                .join(', ')}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap gap-1">
                                {addr.isDefaultShipping && (
                                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                    Envío
                                  </span>
                                )}
                                {addr.isDefaultBilling && (
                                  <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                                    Facturación
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => void handleDeleteAddress(addr.id)}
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

                {editingAddr && (
                  <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                        {editingAddr.id ? `Editar dirección: ${editingAddr.label || editingAddr.id}` : 'Nueva dirección'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setEditingAddr(null)}
                        className="text-xs text-neutral-500 hover:underline"
                      >
                        Cerrar
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Address ID / Etiqueta *
                        <input
                          type="text"
                          required
                          value={editingAddr.label}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, label: e.target.value })
                          }
                          placeholder="Casa, Oficina..."
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        País *
                        <input
                          type="text"
                          required
                          value={editingAddr.country}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, country: e.target.value })
                          }
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Nombre
                        <input
                          type="text"
                          value={editingAddr.firstName}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, firstName: e.target.value })
                          }
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Apellido *
                        <input
                          type="text"
                          required
                          value={editingAddr.lastName}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, lastName: e.target.value })
                          }
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-2">
                        Calle / Dirección 1 *
                        <input
                          type="text"
                          required
                          value={editingAddr.street}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, street: e.target.value })
                          }
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Dirección 2 / Interior
                        <input
                          type="text"
                          value={editingAddr.intNumber}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, intNumber: e.target.value })
                          }
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Colonia
                        <input
                          type="text"
                          value={editingAddr.neighborhood}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, neighborhood: e.target.value })
                          }
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Ciudad *
                        <input
                          type="text"
                          required
                          value={editingAddr.city}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, city: e.target.value })
                          }
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Código Postal *
                        <input
                          type="text"
                          required
                          value={editingAddr.postalCode}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, postalCode: e.target.value })
                          }
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Estado *
                        <input
                          type="text"
                          required
                          value={editingAddr.state}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, state: e.target.value })
                          }
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Teléfono
                        <input
                          type="tel"
                          value={editingAddr.phone}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, phone: e.target.value })
                          }
                          className={`${INPUT_CLASS} mt-1`}
                        />
                      </label>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-2">
                        RFC / Datos fiscales (opcional)
                        <input
                          type="text"
                          value={editingAddr.rfc}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, rfc: e.target.value.toUpperCase() })
                          }
                          placeholder="XAXX010101000"
                          className={`${INPUT_CLASS} mt-1 font-mono`}
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-4 text-xs">
                      <label className="inline-flex items-center gap-2 text-neutral-700 dark:text-neutral-300">
                        <input
                          type="checkbox"
                          checked={editingAddr.isDefaultShipping}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, isDefaultShipping: e.target.checked })
                          }
                        />
                        Dirección de envío predeterminada
                      </label>
                      <label className="inline-flex items-center gap-2 text-neutral-700 dark:text-neutral-300">
                        <input
                          type="checkbox"
                          checked={editingAddr.isDefaultBilling}
                          onChange={(e) =>
                            setEditingAddr({ ...editingAddr, isDefaultBilling: e.target.checked })
                          }
                        />
                        Dirección de facturación
                      </label>
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingAddr(null)}
                        className="rounded-lg border border-neutral-300 px-3.5 py-1.5 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-300"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        disabled={addrSaving}
                        onClick={(e) => void handleSaveAddress(e)}
                        className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {addrSaving ? 'Guardando...' : 'Apply'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 3: CUSTOMER GROUPS */}
        {activeTab === 'groups' && (
          <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Grupos asignados
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Marca los grupos a los que pertenece este cliente y haz clic en Guardar (Apply).
            </p>
            <div className="divide-y divide-neutral-200 dark:divide-white/10">
              {availableGroups.map((g) => {
                const checked = form.groups.includes(g.id);
                return (
                  <label
                    key={g.id}
                    className="flex cursor-pointer items-center justify-between py-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                        {g.name}
                      </p>
                      {g.description && (
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {g.description}
                        </p>
                      )}
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...form.groups, g.id]
                          : form.groups.filter((x) => x !== g.id);
                        setForm({ ...form, groups: next });
                      }}
                      className="h-4 w-4"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </form>
    </section>
  );
}

export default AdminCustomerDetailPage;
