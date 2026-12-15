import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { apiFetch, isAbortError } from '../../core/apiClient';
import {
  buildReviewInviteUrl,
  buildReviewWhatsAppUrl,
} from '../../storefront/reviews/reviewHelpers';
import {
  buildPaymentReminderMessage,
  buildPaymentReminderWhatsAppUrl,
} from '../helpers/whatsappHelpers';
import { useAdminBreadcrumb } from '../layout/AdminBreadcrumbContext';
import { useAdminTenant } from '../layout/AdminTenantContext';
import {
  FULFILLMENT_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  formatCurrencyCents,
  formatShortDateTime,
} from '../utils/formatters';

type OrderTab = 'general' | 'items' | 'customer';

interface OrderItemRow {
  id: string;
  product_id: string | null;
  sku: string;
  product_name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
  variation_attributes?: Record<string, unknown> | null;
}

interface AdminOrderDetail {
  id: string;
  tenant_id: string;
  customer_id: string | null;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  payment_bucket: 'cash' | 'card' | 'transfer' | 'other';
  fulfillment_method: 'pickup' | 'delivery';
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: Record<string, unknown> | null;
  billing_address: Record<string, unknown> | null;
  currency: string;
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  total_cents: number;
  applied_coupons?: unknown[];
  payment_reference: string | null;
  review_token?: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  paid_at: string | null;
  items: OrderItemRow[];
}

interface OrderFormState {
  paymentStatus: string;
  paymentMethod: 'cash' | 'card' | 'transfer' | 'other';
  fulfillmentStatus: string;
}

const INPUT_CLASS =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100';

function normalizeFulfillmentSelect(status: string): string {
  if (status === 'pending_payment' || status === 'confirmed') return 'pending';
  if (status === 'ready_for_pickup') return 'ready';
  return status;
}

function paymentStatusBadgeClass(status: string): string {
  switch (status) {
    case 'paid':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
    case 'pending':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
    case 'cancelled':
    case 'failed':
      return 'bg-rose-500/10 text-rose-700 dark:text-rose-400';
    default:
      return 'bg-neutral-500/10 text-neutral-700 dark:text-neutral-300';
  }
}

function fulfillmentBadgeClass(status: string): string {
  switch (status) {
    case 'delivered':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
    case 'shipped':
    case 'ready':
    case 'ready_for_pickup':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
    case 'preparing':
    case 'confirmed':
      return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300';
    case 'cancelled':
      return 'bg-rose-500/10 text-rose-700 dark:text-rose-400';
    default:
      return 'bg-neutral-500/10 text-neutral-700 dark:text-neutral-300';
  }
}

function formatAddressLines(addr: Record<string, unknown> | null): string[] {
  if (!addr || typeof addr !== 'object') return [];
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const val = addr[k];
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
    return '';
  };

  const lines: string[] = [];
  const recipient = [pick('firstName', 'first_name', 'name'), pick('lastName', 'last_name')]
    .filter(Boolean)
    .join(' ');
  if (recipient) lines.push(recipient);

  const street = [pick('street', 'address1', 'line1'), pick('intNumber', 'int_number', 'address2')]
    .filter(Boolean)
    .join(' ');
  if (street) lines.push(street);

  const neighborhood = pick('neighborhood', 'colonia');
  if (neighborhood) lines.push(`Col. ${neighborhood}`);

  const cityStateZip = [
    pick('city', 'municipio'),
    pick('state', 'estado'),
    pick('postalCode', 'postal_code', 'zip'),
  ]
    .filter(Boolean)
    .join(', ');
  if (cityStateZip) lines.push(cityStateZip);

  const country = pick('country');
  if (country) lines.push(country);

  const phone = pick('phone');
  if (phone) lines.push(`Tel: ${phone}`);

  return lines;
}

export function AdminOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { tenantSlug, tenants } = useAdminTenant();
  const storeName =
    tenants.find((t) => t.slug === tenantSlug)?.label || tenantSlug;
  const { setTailLabel } = useAdminBreadcrumb();

  const tabParam = searchParams.get('tab');
  const activeTab: OrderTab =
    tabParam === 'items' || tabParam === 'customer' ? tabParam : 'general';

  const setActiveTab = (next: OrderTab) => {
    const p = new URLSearchParams(searchParams);
    p.set('tab', next);
    setSearchParams(p, { replace: true });
  };

  const [order, setOrder] = useState<AdminOrderDetail | null>(null);
  const [form, setForm] = useState<OrderFormState>({
    paymentStatus: 'pending',
    paymentMethod: 'transfer',
    fulfillmentStatus: 'pending',
  });
  const [initialForm, setInitialForm] = useState<OrderFormState>({
    paymentStatus: 'pending',
    paymentMethod: 'transfer',
    fulfillmentStatus: 'pending',
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const hydrateFromOrder = useCallback((o: AdminOrderDetail) => {
    const next: OrderFormState = {
      paymentStatus: o.payment_status,
      paymentMethod: o.payment_bucket,
      fulfillmentStatus: normalizeFulfillmentSelect(o.status),
    };
    setOrder(o);
    setForm(next);
    setInitialForm(next);
  }, []);

  useEffect(() => {
    setTailLabel(order?.order_number || id || 'Detalle de pedido');
    return () => setTailLabel(null);
  }, [order?.order_number, id, setTailLabel]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    apiFetch<{ order: AdminOrderDetail }>(`/admin/orders/${encodeURIComponent(id)}`, {
      headers: { 'x-tenant-slug': tenantSlug },
      signal: controller.signal,
    })
      .then((res) => {
        hydrateFromOrder(res.order);
        setLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el pedido.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [id, tenantSlug, hydrateFromOrder]);

  const changedFields = useMemo<Record<string, unknown>>(() => {
    const diff: Record<string, unknown> = {};
    if (form.paymentStatus !== initialForm.paymentStatus) {
      diff.payment_status = form.paymentStatus;
    }
    if (form.paymentMethod !== initialForm.paymentMethod) {
      diff.payment_method = form.paymentMethod;
    }
    if (form.fulfillmentStatus !== initialForm.fulfillmentStatus) {
      diff.status = form.fulfillmentStatus;
    }
    return diff;
  }, [form, initialForm]);

  const hasChanges = Object.keys(changedFields).length > 0;
  const canSave = hasChanges && !saving;

  useEffect(() => {
    if (!hasChanges) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasChanges]);

  const submitPatch = async (payload: Record<string, unknown>, successMsg: string) => {
    if (!id) return;
    setSaving(true);
    setError(null);
    setToast(null);
    try {
      const res = await apiFetch<{ order: AdminOrderDetail }>(
        `/admin/orders/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify(payload),
        }
      );
      hydrateFromOrder({
        ...res.order,
        items: res.order.items ?? order?.items ?? [],
      });
      setToast(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el pedido.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!hasChanges) return;
    await submitPatch(changedFields, 'Cambios del pedido guardados correctamente.');
  };

  const handleMarkAsPaid = async () => {
    await submitPatch(
      {
        payment_status: 'paid',
        payment_method: form.paymentMethod,
      },
      `Pedido marcado como pagado (${PAYMENT_METHOD_LABELS[form.paymentMethod]}).`
    );
  };

  if (loading) {
    return <p className="py-10 text-center text-sm text-neutral-500">Cargando pedido...</p>;
  }

  if (!order) {
    return (
      <section className="space-y-4">
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {error || 'No se encontró el pedido solicitado.'}
        </div>
        <Link
          to="/admin/orders"
          className="inline-block text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
        >
          ← Volver a Pedidos
        </Link>
      </section>
    );
  }

  const shippingLines = formatAddressLines(order.shipping_address);
  const billingLines = formatAddressLines(order.billing_address);

  return (
    <section className="space-y-5">
      {/* Header + Barra de acciones (mismo patrón que AdminCustomerDetailPage) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-mono text-xl font-bold text-neutral-900 dark:text-neutral-100">
            {order.order_number}
          </h1>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${paymentStatusBadgeClass(
              order.payment_status
            )}`}
          >
            {PAYMENT_STATUS_LABELS[order.payment_status] ?? order.payment_status}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${fulfillmentBadgeClass(
              order.status
            )}`}
          >
            {FULFILLMENT_STATUS_LABELS[order.status] ?? order.status}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {order.payment_status !== 'paid' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleMarkAsPaid()}
              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40"
            >
              Marcar como pagado
            </button>
          )}
          <button
            type="button"
            disabled={!hasChanges || saving}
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
            form="order-editor-form"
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

      {/* 3 Pestañas limpias (mismo componente de tabs del BM) */}
      <div className="flex gap-1 border-b border-neutral-200 dark:border-white/10">
        {[
          { id: 'general', label: 'General' },
          { id: 'items', label: `Artículos (${order.items.length})` },
          { id: 'customer', label: 'Cliente y Entrega' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as OrderTab)}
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

      <form id="order-editor-form" onSubmit={handleSave} className="space-y-6">
        {/* TAB 1: GENERAL */}
        {activeTab === 'general' && (
          <div className="space-y-5">
            {/* Resumen operativo */}
            <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
              <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                Resumen del pedido
              </h2>

              <div className="mt-4 grid gap-3 rounded-lg bg-neutral-50 p-3.5 text-xs text-neutral-600 dark:bg-neutral-800/40 dark:text-neutral-400 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <span className="block font-semibold text-neutral-500 dark:text-neutral-400">
                    Fecha de creación
                  </span>
                  <span className="mt-0.5 block font-medium text-neutral-900 dark:text-neutral-100">
                    {formatShortDateTime(order.created_at)}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold text-neutral-500 dark:text-neutral-400">
                    Fecha de cobro
                  </span>
                  <span className="mt-0.5 block font-medium text-neutral-900 dark:text-neutral-100">
                    {order.paid_at ? formatShortDateTime(order.paid_at) : 'Pendiente de cobro'}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold text-neutral-500 dark:text-neutral-400">
                    Tipo de entrega
                  </span>
                  <span className="mt-0.5 block font-medium text-neutral-900 dark:text-neutral-100">
                    {order.fulfillment_method === 'pickup'
                      ? 'Recoger en tienda (Pickup)'
                      : 'Envío a domicilio (Delivery)'}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold text-neutral-500 dark:text-neutral-400">
                    Total del pedido
                  </span>
                  <span className="mt-0.5 block text-sm font-bold text-neutral-900 dark:text-neutral-100">
                    {formatCurrencyCents(order.total_cents, order.currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Pago y Entrega editables */}
            <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
              <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                Pago y cumplimiento
              </h2>

              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Estatus de pago
                  <select
                    value={form.paymentStatus}
                    onChange={(e) => setForm({ ...form, paymentStatus: e.target.value })}
                    className={`${INPUT_CLASS} mt-1`}
                  >
                    <option value="pending">Pendiente</option>
                    <option value="paid">Pagado</option>
                    <option value="cancelled">Cancelado</option>
                    <option value="refunded">Reembolsado</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Método de pago real
                  <select
                    value={form.paymentMethod}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        paymentMethod: e.target.value as 'cash' | 'card' | 'transfer' | 'other',
                      })
                    }
                    className={`${INPUT_CLASS} mt-1`}
                  >
                    <option value="cash">Efectivo</option>
                    <option value="card">Tarjeta</option>
                    <option value="transfer">Transferencia</option>
                    <option value="other">Otro</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Estatus de entrega
                  <select
                    value={form.fulfillmentStatus}
                    onChange={(e) => setForm({ ...form, fulfillmentStatus: e.target.value })}
                    className={`${INPUT_CLASS} mt-1`}
                  >
                    <option value="pending">Pendiente</option>
                    <option value="preparing">Preparando</option>
                    <option value="ready">Listo</option>
                    <option value="shipped">Enviado</option>
                    <option value="delivered">Entregado</option>
                    <option value="cancelled">Cancelado</option>
                  </select>
                </label>
              </div>

              {order.payment_reference && (
                <div className="rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:bg-neutral-800/40 dark:text-neutral-300">
                  <span className="font-semibold">Referencia de pago:</span>{' '}
                  <span className="font-mono">{order.payment_reference}</span>
                </div>
              )}

              {order.payment_status === 'pending' && order.status !== 'cancelled' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-500/20 dark:bg-amber-950/30">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                        Pago pendiente de confirmación
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-800/80 dark:text-amber-300/80">
                        Envía un recordatorio amable por WhatsApp con el número de orden y monto pendiente.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {order.customer_phone && order.customer_phone.replace(/[^\d]/g, '').length >= 10 && (
                        <a
                          href={buildPaymentReminderWhatsAppUrl({
                            phone: order.customer_phone,
                            customerName: order.customer_name,
                            orderNumber: order.order_number,
                            formattedTotal: formatCurrencyCents(order.total_cents, order.currency),
                            storeName,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                        >
                          Recordar pago por WhatsApp
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const msg = buildPaymentReminderMessage({
                            customerName: order.customer_name,
                            orderNumber: order.order_number,
                            formattedTotal: formatCurrencyCents(order.total_cents, order.currency),
                            storeName,
                          });
                          try {
                            await navigator.clipboard.writeText(msg);
                            setToast('Mensaje de recordatorio copiado al portapapeles.');
                          } catch {
                            setToast(msg);
                          }
                        }}
                        className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-50 dark:border-amber-500/30 dark:bg-neutral-900 dark:text-amber-200 dark:hover:bg-amber-950/60"
                      >
                        Copiar mensaje
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {order.status === 'delivered' && order.review_token && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-500/20 dark:bg-emerald-950/30">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                        Invitación de opinión verificada
                      </p>
                      <p className="mt-0.5 text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                        Comparte este enlace directo para que el cliente califique los productos recibidos sin iniciar sesión.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {order.customer_phone && (
                        <a
                          href={buildReviewWhatsAppUrl({
                            phone: order.customer_phone,
                            customerName: order.customer_name,
                            orderNumber: order.order_number,
                            reviewUrl: buildReviewInviteUrl(order.review_token, tenantSlug),
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                        >
                          Pedir opinión por WhatsApp
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const url = buildReviewInviteUrl(order.review_token!, tenantSlug);
                          try {
                            await navigator.clipboard.writeText(url);
                            setToast('Enlace de opinión copiado al portapapeles.');
                          } catch {
                            setToast(`Enlace de opinión: ${url}`);
                          }
                        }}
                        className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-neutral-900 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
                      >
                        Copiar enlace de opinión
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: ARTÍCULOS */}
        {activeTab === 'items' && (
          <div className="space-y-5">
            <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Producto</th>
                      <th className="whitespace-nowrap px-3 py-3 font-semibold">SKU</th>
                      <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                        Cantidad
                      </th>
                      <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                        Precio unitario
                      </th>
                      <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                        Subtotal
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                    {order.items.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-neutral-500">
                          Esta orden no tiene artículos registrados.
                        </td>
                      </tr>
                    ) : (
                      order.items.map((item) => (
                        <tr key={item.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                          <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">
                            {item.product_id ? (
                              <Link
                                to={`/admin/catalog/products/${encodeURIComponent(item.product_id)}`}
                                className="text-blue-600 hover:underline dark:text-blue-400"
                              >
                                {item.product_name}
                              </Link>
                            ) : (
                              item.product_name
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 font-mono text-neutral-600 dark:text-neutral-300">
                            {item.sku}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-neutral-900 dark:text-neutral-100">
                            {item.quantity}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-neutral-700 dark:text-neutral-300">
                            {formatCurrencyCents(item.unit_price_cents, order.currency)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                            {formatCurrencyCents(item.line_total_cents, order.currency)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="border-t border-neutral-200 bg-neutral-50/70 px-4 py-3.5 text-xs dark:border-white/10 dark:bg-neutral-800/40">
                <div className="ml-auto max-w-xs space-y-1.5">
                  <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                    <span>Subtotal</span>
                    <span className="tabular-nums">
                      {formatCurrencyCents(order.subtotal_cents, order.currency)}
                    </span>
                  </div>
                  {order.discount_cents > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Descuento</span>
                      <span className="tabular-nums">
                        -{formatCurrencyCents(order.discount_cents, order.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                    <span>Envío</span>
                    <span className="tabular-nums">
                      {order.shipping_cents > 0
                        ? formatCurrencyCents(order.shipping_cents, order.currency)
                        : 'Gratis'}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-neutral-200 pt-2 text-sm font-bold text-neutral-900 dark:border-white/10 dark:text-neutral-100">
                    <span>Total</span>
                    <span className="tabular-nums">
                      {formatCurrencyCents(order.total_cents, order.currency)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: CLIENTE Y ENTREGA */}
        {activeTab === 'customer' && (
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Datos del cliente */}
            <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                  Información del cliente
                </h2>
                {order.customer_id && (
                  <Link
                    to={`/admin/customers/${encodeURIComponent(order.customer_id)}`}
                    className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Ver perfil del cliente →
                  </Link>
                )}
              </div>

              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-4 border-b border-neutral-100 pb-2 dark:border-white/5">
                  <dt className="font-semibold text-neutral-500 dark:text-neutral-400">Nombre</dt>
                  <dd className="text-right font-medium text-neutral-900 dark:text-neutral-100">
                    {order.customer_name || 'Invitado'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-neutral-100 pb-2 dark:border-white/5">
                  <dt className="font-semibold text-neutral-500 dark:text-neutral-400">Correo</dt>
                  <dd className="text-right text-neutral-800 dark:text-neutral-200">
                    {order.customer_email || '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="font-semibold text-neutral-500 dark:text-neutral-400">
                    Teléfono / WhatsApp
                  </dt>
                  <dd className="text-right font-mono text-neutral-800 dark:text-neutral-200">
                    {order.customer_phone || '—'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Entrega, dirección y notas */}
            <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
              <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                Entrega y notas
              </h2>

              <div className="space-y-3 text-xs">
                <div>
                  <span className="font-semibold text-neutral-500 dark:text-neutral-400">
                    Modalidad:
                  </span>{' '}
                  <span className="inline-flex rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-800 dark:bg-white/10 dark:text-neutral-200">
                    {order.fulfillment_method === 'pickup'
                      ? 'Recoger en tienda (Pickup)'
                      : 'Envío a domicilio (Delivery)'}
                  </span>
                </div>

                {shippingLines.length > 0 && (
                  <div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-800/40">
                    <p className="font-semibold text-neutral-700 dark:text-neutral-300">
                      Dirección de envío
                    </p>
                    <div className="mt-1 space-y-0.5 text-neutral-600 dark:text-neutral-400">
                      {shippingLines.map((line, i) => (
                        <p key={i}>{line}</p>
                      ))}
                    </div>
                  </div>
                )}

                {billingLines.length > 0 && (
                  <div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-800/40">
                    <p className="font-semibold text-neutral-700 dark:text-neutral-300">
                      Dirección de facturación
                    </p>
                    <div className="mt-1 space-y-0.5 text-neutral-600 dark:text-neutral-400">
                      {billingLines.map((line, i) => (
                        <p key={i}>{line}</p>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-800/40">
                  <p className="font-semibold text-neutral-700 dark:text-neutral-300">
                    Notas del pedido
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-neutral-600 dark:text-neutral-400">
                    {order.notes || 'Sin notas adicionales.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}

export default AdminOrderDetailPage;
