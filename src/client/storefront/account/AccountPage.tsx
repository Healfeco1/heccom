import { useEffect, useState, type FormEvent } from 'react';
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

const INPUT_CLASS =
  'mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100';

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
      <div className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
        Cargando tu cuenta...
      </div>
    );
  }

  const primary = tenant?.branding.primaryColor ?? '#111827';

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
    <section className="mx-auto max-w-5xl space-y-6 py-2">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-white/10">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Hola, {customer.firstName || customer.name}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {customer.email} · Cliente #{customer.customerNo}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/');
          }}
          className="rounded-full border border-neutral-300 px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/10"
        >
          Cerrar sesión
        </button>
      </div>

      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        {/* Navegación lateral / tabs */}
        <nav className="flex gap-2 overflow-x-auto md:flex-col">
          {[
            { id: 'orders', to: '/account/orders', label: 'Mis Pedidos' },
            { id: 'profile', to: '/account/profile', label: 'Mi Perfil' },
            { id: 'addresses', to: '/account/addresses', label: 'Mis Direcciones' },
          ].map((nav) => {
            const active = section === nav.id;
            return (
              <Link
                key={nav.id}
                to={nav.to}
                onClick={() => {
                  setFeedbackMsg(null);
                  setErrorMsg(null);
                }}
                className={`whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                  active
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                    : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-white/10'
                }`}
              >
                {nav.label}
              </Link>
            );
          })}
        </nav>

        {/* Contenido */}
        <div className="space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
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

          {/* MIS PEDIDOS */}
          {section === 'orders' && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                Mis Pedidos
              </h2>
              {ordersLoading ? (
                <p className="text-sm text-neutral-500">Cargando historial...</p>
              ) : orders.length === 0 ? (
                <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center dark:border-white/10 dark:bg-neutral-900">
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">
                    Aún no tienes pedidos registrados en esta tienda.
                  </p>
                  <Link
                    to="/"
                    style={{ backgroundColor: primary }}
                    className="mt-4 inline-block rounded-full px-5 py-2 text-xs font-semibold text-white"
                  >
                    Explorar catálogo
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map((order) => {
                    const isExpanded = expandedOrderId === order.id;
                    return (
                      <div
                        key={order.id}
                        className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-bold text-neutral-900 dark:text-neutral-100">
                                {order.order_number}
                              </span>
                              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                {STATUS_LABELS[order.status] ?? order.status}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                              {new Date(order.created_at).toLocaleDateString('es-MX', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}{' '}
                              · {(order.items ?? []).length} producto(s)
                            </p>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                              {(order.total_cents / 100).toLocaleString('es-MX', {
                                style: 'currency',
                                currency: order.currency || 'MXN',
                              })}
                            </span>
                            {order.status === 'delivered' &&
                              Boolean((order as unknown as { review_token?: string | null }).review_token) && (
                                <Link
                                  to={`/opinar/${encodeURIComponent(
                                    String((order as unknown as { review_token?: string | null }).review_token)
                                  )}`}
                                  className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 dark:text-amber-300"
                                >
                                  ★ Calificar compra
                                </Link>
                              )}
                            <button
                              type="button"
                              disabled={reorderingId === order.id}
                              onClick={() => void handleReorder(order)}
                              className="rounded-full border border-neutral-300 px-3 py-1 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/10"
                            >
                              {reorderingId === order.id ? 'Agregando...' : 'Volver a pedir'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                              className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                            >
                              {isExpanded ? 'Ocultar' : 'Ver detalle'}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-4 space-y-3 border-t border-neutral-200 pt-3 text-xs dark:border-white/10">
                            <ul className="space-y-1.5">
                              {(order.items ?? []).map((item) => (
                                <li
                                  key={item.id}
                                  className="flex justify-between text-neutral-700 dark:text-neutral-300"
                                >
                                  <span>
                                    {item.quantity}× {item.product_name}{' '}
                                    <span className="font-mono text-[10px] text-neutral-400">
                                      ({item.sku})
                                    </span>
                                  </span>
                                  <span className="font-semibold">
                                    {(item.line_total_cents / 100).toLocaleString('es-MX', {
                                      style: 'currency',
                                      currency: order.currency || 'MXN',
                                    })}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <div className="grid gap-2 rounded-xl bg-neutral-50 p-3 text-neutral-600 dark:bg-neutral-800/40 dark:text-neutral-400 sm:grid-cols-2">
                              <div>
                                <p className="font-semibold text-neutral-800 dark:text-neutral-200">
                                  Entrega ({order.fulfillment_method === 'pickup' ? 'Recoger en tienda' : 'Envío a domicilio'})
                                </p>
                                {order.shipping_address ? (
                                  <p>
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
                                  <p>Recolección en sucursal</p>
                                )}
                              </div>
                              <div>
                                <p className="font-semibold text-neutral-800 dark:text-neutral-200">
                                  Método de pago
                                </p>
                                <p>{order.payment_method}</p>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* MI PERFIL */}
          {section === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-neutral-900"
            >
              <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                Mi Perfil
              </h2>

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

              <div className="border-t border-neutral-200 pt-4 dark:border-white/10">
                <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  Cambiar contraseña (opcional)
                </p>
                <div className="mt-2 grid gap-4 sm:grid-cols-2">
                  <label className="block text-xs text-neutral-600 dark:text-neutral-400">
                    Contraseña actual
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </label>
                  <label className="block text-xs text-neutral-600 dark:text-neutral-400">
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

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={profileSaving}
                  style={{ backgroundColor: primary }}
                  className="rounded-full px-6 py-2.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  {profileSaving ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          )}

          {/* MIS DIRECCIONES */}
          {section === 'addresses' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
                  Mis Direcciones
                </h2>
                <button
                  type="button"
                  onClick={openNewAddress}
                  style={{ backgroundColor: primary }}
                  className="rounded-full px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90"
                >
                  + Nueva dirección
                </button>
              </div>

              {customer.addresses.length === 0 && !addressFormOpen ? (
                <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500 dark:border-white/10 dark:bg-neutral-900">
                  Aún no tienes direcciones guardadas. Agrega una para comprar más rápido.
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {customer.addresses.map((addr) => (
                    <div
                      key={addr.id}
                      className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-4 text-xs dark:border-white/10 dark:bg-neutral-900"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                            {addr.label || addr.id}
                          </span>
                          {addr.isDefaultShipping && (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Envío predeterminada
                            </span>
                          )}
                          {addr.isDefaultBilling && (
                            <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                              Facturación predeterminada
                            </span>
                          )}
                        </div>
                        <p className="font-medium text-neutral-800 dark:text-neutral-200">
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
                            className="text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            Usar para envío
                          </button>
                        )}
                        {!addr.isDefaultBilling && (
                          <button
                            type="button"
                            onClick={() => void handleQuickDefault(addr, 'isDefaultBilling')}
                            className="text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                          >
                            Usar para facturación
                          </button>
                        )}
                        <div className="ml-auto flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditAddress(addr)}
                            className="font-semibold text-neutral-700 hover:underline dark:text-neutral-300"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAddress(addr.id)}
                            className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {addressFormOpen && (
                <form
                  onSubmit={handleSaveAddress}
                  className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                      {addrForm.id ? 'Editar dirección' : 'Nueva dirección'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setAddressFormOpen(false)}
                      className="text-xs text-neutral-500 hover:underline"
                    >
                      Cancelar
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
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
                    <label className="inline-flex items-center gap-2 text-neutral-700 dark:text-neutral-300">
                      <input
                        type="checkbox"
                        checked={addrForm.isDefaultShipping}
                        onChange={(e) =>
                          setAddrForm({ ...addrForm, isDefaultShipping: e.target.checked })
                        }
                      />
                      Envío predeterminada
                    </label>
                    <label className="inline-flex items-center gap-2 text-neutral-700 dark:text-neutral-300">
                      <input
                        type="checkbox"
                        checked={addrForm.isDefaultBilling}
                        onChange={(e) =>
                          setAddrForm({ ...addrForm, isDefaultBilling: e.target.checked })
                        }
                      />
                      Facturación predeterminada
                    </label>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAddressFormOpen(false)}
                      className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={addrSaving}
                      style={{ backgroundColor: primary }}
                      className="rounded-full px-5 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                    >
                      {addrSaving ? 'Guardando...' : 'Guardar dirección'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default AccountPage;
