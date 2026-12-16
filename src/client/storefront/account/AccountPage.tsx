import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type {
  CartViewModel,
  CustomerAddress,
  MiniCartViewModel,
  Order,
  PublicCustomer,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useCart, useTenant } from '../../core/store';
import { useCustomerAuth } from '../../core/store/CustomerAuthProvider';

type AccountSection = 'orders' | 'profile' | 'addresses';

const STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Pendiente de pago',
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  preparing: 'En preparación',
  ready_for_pickup: 'Listo para recoger',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'delivered':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300';
    case 'confirmed':
    case 'preparing':
    case 'ready_for_pickup':
    case 'shipped':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300';
    case 'cancelled':
      return 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300';
    default:
      return 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300';
  }
}

const INPUT_CLASS =
  'mt-1.5 min-h-[44px] w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500';

const EMPTY_ADDRESS_FORM = {
  id: '',
  label: '',
  recipientName: '',
  phone: '',
  street: '',
  extNumber: '',
  intNumber: '',
  neighborhood: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'México',
  references: '',
  rfc: '',
  isDefaultShipping: false,
  isDefaultBilling: false,
};

function PackageIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function MapPinIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

const ACCOUNT_TABS: Array<{
  id: AccountSection;
  to: string;
  label: string;
  shortLabel: string;
  icon: () => ReactElement;
}> = [
  { id: 'orders', to: '/account/orders', label: 'Mis Pedidos', shortLabel: 'Pedidos', icon: PackageIcon },
  { id: 'profile', to: '/account/profile', label: 'Mi Perfil', shortLabel: 'Perfil', icon: UserIcon },
  { id: 'addresses', to: '/account/addresses', label: 'Mis Direcciones', shortLabel: 'Direcciones', icon: MapPinIcon },
];

export function AccountPage() {
  const { tenant } = useTenant();
  const { customer, loading, isAuthenticated, setCustomer, logout } = useCustomerAuth();
  const { syncCartCount, showCartToast } = useCart();
  const location = useLocation();
  const navigate = useNavigate();

  const section: AccountSection = location.pathname.includes('/addresses')
    ? 'addresses'
    : location.pathname.includes('/profile')
      ? 'profile'
      : 'orders';

  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);

  // Perfil
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Direcciones
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [addrForm, setAddrForm] = useState(EMPTY_ADDRESS_FORM);
  const [addrSaving, setAddrSaving] = useState(false);

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      navigate(`/login?redirect=${encodeURIComponent(location.pathname)}`, { replace: true });
    }
  }, [loading, isAuthenticated, location.pathname, navigate]);

  useEffect(() => {
    if (!customer) return;
    setProfileName(customer.name ?? '');
    setProfileEmail(customer.email ?? '');
    setProfilePhone(customer.phone ?? '');
  }, [customer]);

  useEffect(() => {
    if (!isAuthenticated || section !== 'orders') return;
    const controller = new AbortController();
    setOrdersLoading(true);
    apiFetch<{ orders: Order[] }>('/storefront/account/orders', { signal: controller.signal })
      .then((res) => {
        setOrders(res.orders ?? []);
        setOrdersLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setOrdersLoading(false);
      });
    return () => controller.abort();
  }, [isAuthenticated, section]);

  if (loading || !customer) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 py-6">
        <div className="h-24 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-900" />
        <div className="h-12 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-900" />
        <div className="h-44 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-900" />
      </div>
    );
  }

  const primary = tenant?.branding.primaryColor ?? '#111827';
  const initials = (customer.firstName || customer.name || 'US').slice(0, 2).toUpperCase();

  const handleReorder = async (order: Order) => {
    const items = order.items ?? [];
    if (items.length === 0) return;
    setReorderingId(order.id);
    setErrorMsg(null);
    let addedCount = 0;
    let lastCount = 0;
    for (const item of items) {
      try {
        const res = await apiFetch<{ cart: CartViewModel; miniCart: MiniCartViewModel }>(
          '/cart/add',
          {
            method: 'POST',
            body: JSON.stringify({ productId: item.product_id, quantity: item.quantity }),
          }
        );
        addedCount += 1;
        lastCount = res.miniCart.itemCount;
      } catch {
        // Si algún SKU ya no tiene stock, continuamos con los demás
      }
    }
    setReorderingId(null);
    if (addedCount > 0) {
      syncCartCount(lastCount);
      showCartToast(undefined, `${addedCount} producto(s) agregados nuevamente al carrito`);
      navigate('/cart');
    } else {
      setErrorMsg('Los productos de este pedido ya no están disponibles en stock.');
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);
    setProfileSaving(true);
    try {
      const res = await apiFetch<{ customer: PublicCustomer }>('/storefront/account/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: profileName.trim(),
          email: profileEmail.trim(),
          phone: profilePhone.trim(),
          currentPassword: currentPassword || undefined,
          newPassword: newPassword || undefined,
        }),
      });
      setCustomer(res.customer);
      setCurrentPassword('');
      setNewPassword('');
      setFeedbackMsg('Perfil actualizado correctamente.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar tu perfil');
    } finally {
      setProfileSaving(false);
    }
  };

  const openNewAddress = () => {
    setAddrForm({
      ...EMPTY_ADDRESS_FORM,
      recipientName: customer.name,
      phone: customer.phone,
      isDefaultShipping: customer.addresses.length === 0,
      isDefaultBilling: customer.addresses.length === 0,
    });
    setAddressFormOpen(true);
    setErrorMsg(null);
  };

  const openEditAddress = (addr: CustomerAddress) => {
    setAddrForm({
      id: addr.id,
      label: addr.label,
      recipientName: addr.recipientName,
      phone: addr.phone,
      street: addr.street,
      extNumber: addr.extNumber ?? '',
      intNumber: addr.intNumber ?? '',
      neighborhood: addr.neighborhood ?? '',
      city: addr.city,
      state: addr.state,
      postalCode: addr.postalCode,
      country: addr.country || 'México',
      references: addr.references ?? '',
      rfc: addr.rfc ?? '',
      isDefaultShipping: addr.isDefaultShipping,
      isDefaultBilling: addr.isDefaultBilling,
    });
    setAddressFormOpen(true);
    setErrorMsg(null);
  };

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);
    setAddrSaving(true);
    try {
      const url = addrForm.id
        ? `/storefront/account/addresses/${encodeURIComponent(addrForm.id)}`
        : '/storefront/account/addresses';
      const res = await apiFetch<{ customer: PublicCustomer }>(url, {
        method: addrForm.id ? 'PATCH' : 'POST',
        body: JSON.stringify(addrForm),
      });
      setCustomer(res.customer);
      setAddressFormOpen(false);
      setFeedbackMsg('Dirección guardada correctamente.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la dirección');
    } finally {
      setAddrSaving(false);
    }
  };

  const handleQuickDefault = async (
    addr: CustomerAddress,
    field: 'isDefaultShipping' | 'isDefaultBilling'
  ) => {
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ customer: PublicCustomer }>(
        `/storefront/account/addresses/${encodeURIComponent(addr.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ [field]: true }),
        }
      );
      setCustomer(res.customer);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar la dirección');
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    if (!window.confirm('¿Eliminar esta dirección?')) return;
    try {
      const res = await apiFetch<{ customer: PublicCustomer }>(
        `/storefront/account/addresses/${encodeURIComponent(addressId)}`,
        { method: 'DELETE' }
      );
      setCustomer(res.customer);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo eliminar la dirección');
    }
  };

  return (
    <section className="mx-auto max-w-4xl space-y-5 pb-24 md:pb-8">
      {/* Cabecera tipo tarjeta del cliente */}
      <header className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-neutral-900 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              className="flex h-12 w-12 flex-none items-center justify-center rounded-full text-sm font-bold text-white shadow-xs"
              style={{ backgroundColor: primary }}
            >
              {initials}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-bold text-neutral-900 dark:text-neutral-100 sm:text-xl">
                  Hola, {customer.firstName || customer.name}
                </h1>
                <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                  #{customer.customerNo}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-neutral-500 dark:text-neutral-400">
                {customer.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/');
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
          >
            <LogoutIcon />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </header>

      {/* Navegación por pestañas estilo segmented/pills con íconos */}
      <nav
        aria-label="Secciones de mi cuenta"
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-neutral-200 bg-neutral-100/80 p-1.5 dark:border-white/10 dark:bg-neutral-900/80"
      >
        {ACCOUNT_TABS.map((tab) => {
          const active = section === tab.id;
          const Icon = tab.icon;
          return (
            <Link
              key={tab.id}
              to={tab.to}
              onClick={() => {
                setFeedbackMsg(null);
                setErrorMsg(null);
              }}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold transition sm:gap-2 sm:px-4 sm:text-sm ${
                active
                  ? 'bg-white text-neutral-900 shadow-xs ring-1 ring-neutral-200/80 dark:bg-neutral-800 dark:text-white dark:ring-white/15'
                  : 'text-neutral-600 hover:bg-white/60 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800/50 dark:hover:text-neutral-100'
              }`}
            >
              <Icon />
              <span className="sm:hidden">{tab.shortLabel}</span>
              <span className="hidden sm:inline">{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Alertas */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {errorMsg}
        </div>
      )}

      {feedbackMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          ✓ {feedbackMsg}
        </div>
      )}

      {/* =================================================================
          SECCIÓN 1: MIS PEDIDOS
         ================================================================= */}
      {section === 'orders' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100 sm:text-lg">
              Historial de pedidos
            </h2>
            {!ordersLoading && orders.length > 0 && (
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                {orders.length} pedido{orders.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          {ordersLoading ? (
            <div className="space-y-3">
              <div className="h-32 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-900" />
              <div className="h-32 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-900" />
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center dark:border-white/10 dark:bg-neutral-900">
              <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
                Aún no tienes pedidos registrados en esta tienda.
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Cuando realices tu primera compra podrás rastrearla y volver a pedir desde aquí.
              </p>
              <Link
                to="/"
                style={{ backgroundColor: primary }}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-full px-6 text-xs font-semibold text-white transition hover:opacity-90"
              >
                Explorar catálogo
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => {
                const isExpanded = expandedOrderId === order.id;
                const reviewToken = (order as unknown as { review_token?: string | null }).review_token;
                const formattedTotal = (order.total_cents / 100).toLocaleString('es-MX', {
                  style: 'currency',
                  currency: order.currency || 'MXN',
                });
                const formattedDate = new Date(order.created_at).toLocaleDateString('es-MX', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                });

                return (
                  <article
                    key={order.id}
                    className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs transition hover:border-neutral-300 dark:border-white/10 dark:bg-neutral-900 dark:hover:border-white/20 sm:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-neutral-900 dark:text-neutral-100">
                            #{order.order_number}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeClass(
                              order.status
                            )}`}
                          >
                            {STATUS_LABELS[order.status] ?? order.status}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {formattedDate} · {(order.items ?? []).length}{' '}
                          {(order.items ?? []).length === 1 ? 'producto' : 'productos'}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Total</p>
                        <p className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                          {formattedTotal}
                        </p>
                      </div>
                    </div>

                    {/* Acciones bien alineadas (primario Ver detalle, secundario Volver a pedir) */}
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3.5 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                        style={{ backgroundColor: primary }}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl px-4 text-xs font-semibold text-white transition hover:opacity-90 sm:flex-none"
                      >
                        {isExpanded ? 'Ocultar detalle' : 'Ver detalle'}
                      </button>

                      <button
                        type="button"
                        disabled={reorderingId === order.id}
                        onClick={() => void handleReorder(order)}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-50 disabled:opacity-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700 sm:flex-none"
                      >
                        {reorderingId === order.id ? 'Agregando...' : 'Volver a pedir'}
                      </button>

                      {order.status === 'delivered' && Boolean(reviewToken) && (
                        <Link
                          to={`/opinar/${encodeURIComponent(String(reviewToken))}`}
                          className="inline-flex min-h-[40px] w-full items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-4 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 sm:ml-auto sm:w-auto"
                        >
                          <span>★ Calificar compra</span>
                        </Link>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="mt-4 space-y-3 border-t border-neutral-200 pt-4 text-xs dark:border-white/10">
                        <ul className="divide-y divide-neutral-100 dark:divide-white/5">
                          {(order.items ?? []).map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center justify-between gap-2 py-2 text-neutral-700 dark:text-neutral-300"
                            >
                              <span className="min-w-0 flex-1">
                                <strong className="font-semibold">{item.quantity}×</strong>{' '}
                                {item.product_name}{' '}
                                <span className="font-mono text-[10px] text-neutral-400">
                                  ({item.sku})
                                </span>
                              </span>
                              <span className="flex-none font-semibold text-neutral-900 dark:text-neutral-100">
                                {(item.line_total_cents / 100).toLocaleString('es-MX', {
                                  style: 'currency',
                                  currency: order.currency || 'MXN',
                                })}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <div className="grid gap-3 rounded-xl bg-neutral-50 p-3.5 text-neutral-600 dark:bg-neutral-800/50 dark:text-neutral-400 sm:grid-cols-2">
                          <div>
                            <p className="font-semibold text-neutral-800 dark:text-neutral-200">
                              Entrega (
                              {order.fulfillment_method === 'pickup'
                                ? 'Recoger en tienda'
                                : 'Envío a domicilio'}
                              )
                            </p>
                            {order.shipping_address ? (
                              <p className="mt-0.5">
                                {[
                                  order.shipping_address.street,
                                  order.shipping_address.neighborhood,
                                  order.shipping_address.city,
                                  order.shipping_address.state,
                                  order.shipping_address.postalCode,
                                ]
                                  .filter(Boolean)
                                  .join(', ')}
                              </p>
                            ) : (
                              <p className="mt-0.5">Recolección en sucursal</p>
                            )}
                          </div>
                          <div>
                            <p className="font-semibold text-neutral-800 dark:text-neutral-200">
                              Método de pago
                            </p>
                            <p className="mt-0.5">{order.payment_method}</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          SECCIÓN 2: MI PERFIL
         ================================================================= */}
      {section === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-neutral-900 sm:p-6"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
              <UserIcon />
            </span>
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Datos personales
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Mantén actualizada tu información para agilizar tus compras.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Nombre completo *
              <input
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>

            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Teléfono / WhatsApp
              <input
                type="tel"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>

            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-2">
              Correo electrónico *
              <input
                type="email"
                required
                value={profileEmail}
                onChange={(e) => setProfileEmail(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
          </div>

          <div className="border-t border-neutral-200 pt-5 dark:border-white/10">
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Seguridad · Cambiar contraseña (opcional)
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Contraseña actual
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={INPUT_CLASS}
                />
              </label>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Nueva contraseña
                <input
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className={INPUT_CLASS}
                />
              </label>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={profileSaving}
              style={{ backgroundColor: primary }}
              className="min-h-[44px] w-full rounded-xl px-6 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 sm:w-auto"
            >
              {profileSaving ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      )}

      {/* =================================================================
          SECCIÓN 3: MIS DIRECCIONES
         ================================================================= */}
      {section === 'addresses' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                <MapPinIcon />
              </span>
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  Mis Direcciones
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Administra tus direcciones de envío y facturación.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openNewAddress}
              style={{ backgroundColor: primary }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-xs font-semibold text-white transition hover:opacity-90"
            >
              + Nueva dirección
            </button>
          </div>

          {customer.addresses.length === 0 && !addressFormOpen ? (
            <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center dark:border-white/10 dark:bg-neutral-900">
              <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
                Aún no tienes direcciones guardadas.
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Agrega una dirección para completar tus pedidos mucho más rápido.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {customer.addresses.map((addr) => (
                <article
                  key={addr.id}
                  className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-4 text-xs shadow-xs dark:border-white/10 dark:bg-neutral-900 sm:p-5"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                        {addr.label || addr.id}
                      </span>
                      {addr.isDefaultShipping && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                          Envío predeterminada
                        </span>
                      )}
                      {addr.isDefaultBilling && (
                        <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[10px] font-semibold text-blue-800 dark:bg-blue-500/15 dark:text-blue-300">
                          Facturación predeterminada
                        </span>
                      )}
                    </div>
                    <p className="font-semibold text-neutral-800 dark:text-neutral-200">
                      {addr.recipientName}
                    </p>
                    <p className="text-neutral-600 dark:text-neutral-400">
                      {[
                        addr.street,
                        addr.extNumber ? `#${addr.extNumber}` : '',
                        addr.intNumber ? `Int. ${addr.intNumber}` : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    </p>
                    <p className="text-neutral-600 dark:text-neutral-400">
                      {[addr.neighborhood, addr.city, addr.state, addr.postalCode]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    {addr.phone && (
                      <p className="text-neutral-500 dark:text-neutral-400">Tel: {addr.phone}</p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3 dark:border-white/10">
                    {!addr.isDefaultShipping && (
                      <button
                        type="button"
                        onClick={() => void handleQuickDefault(addr, 'isDefaultShipping')}
                        className="min-h-[36px] rounded-lg px-2 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
                      >
                        Usar para envío
                      </button>
                    )}
                    {!addr.isDefaultBilling && (
                      <button
                        type="button"
                        onClick={() => void handleQuickDefault(addr, 'isDefaultBilling')}
                        className="min-h-[36px] rounded-lg px-2 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/30"
                      >
                        Usar para facturación
                      </button>
                    )}
                    <div className="ml-auto flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditAddress(addr)}
                        className="min-h-[36px] rounded-lg px-2.5 font-semibold text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-white/10"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAddress(addr.id)}
                        className="min-h-[36px] rounded-lg px-2.5 font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {addressFormOpen && (
            <form
              onSubmit={handleSaveAddress}
              className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-neutral-900"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                  {addrForm.id ? 'Editar dirección' : 'Nueva dirección'}
                </h3>
                <button
                  type="button"
                  onClick={() => setAddressFormOpen(false)}
                  className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  Cancelar
                </button>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Etiqueta * (ej. Casa, Oficina)
                  <input
                    type="text"
                    required
                    value={addrForm.label}
                    onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
                    placeholder="Casa"
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Nombre de quien recibe *
                  <input
                    type="text"
                    required
                    value={addrForm.recipientName}
                    onChange={(e) => setAddrForm({ ...addrForm, recipientName: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-2">
                  Calle *
                  <input
                    type="text"
                    required
                    value={addrForm.street}
                    onChange={(e) => setAddrForm({ ...addrForm, street: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Número exterior
                  <input
                    type="text"
                    value={addrForm.extNumber}
                    onChange={(e) => setAddrForm({ ...addrForm, extNumber: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Número interior
                  <input
                    type="text"
                    value={addrForm.intNumber}
                    onChange={(e) => setAddrForm({ ...addrForm, intNumber: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Colonia
                  <input
                    type="text"
                    value={addrForm.neighborhood}
                    onChange={(e) => setAddrForm({ ...addrForm, neighborhood: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Código postal *
                  <input
                    type="text"
                    required
                    value={addrForm.postalCode}
                    onChange={(e) => setAddrForm({ ...addrForm, postalCode: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Ciudad *
                  <input
                    type="text"
                    required
                    value={addrForm.city}
                    onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Estado *
                  <input
                    type="text"
                    required
                    value={addrForm.state}
                    onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Teléfono
                  <input
                    type="tel"
                    value={addrForm.phone}
                    onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Referencias
                  <input
                    type="text"
                    value={addrForm.references}
                    onChange={(e) => setAddrForm({ ...addrForm, references: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs">
                <label className="inline-flex min-h-[36px] items-center gap-2 text-neutral-700 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    checked={addrForm.isDefaultShipping}
                    onChange={(e) =>
                      setAddrForm({ ...addrForm, isDefaultShipping: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-neutral-300"
                  />
                  Envío predeterminada
                </label>
                <label className="inline-flex min-h-[36px] items-center gap-2 text-neutral-700 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    checked={addrForm.isDefaultBilling}
                    onChange={(e) =>
                      setAddrForm({ ...addrForm, isDefaultBilling: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-neutral-300"
                  />
                  Facturación predeterminada
                </label>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setAddressFormOpen(false)}
                  className="min-h-[44px] rounded-xl border border-neutral-300 bg-white px-5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={addrSaving}
                  style={{ backgroundColor: primary }}
                  className="min-h-[44px] rounded-xl px-6 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  {addrSaving ? 'Guardando...' : 'Guardar dirección'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

export default AccountPage;
