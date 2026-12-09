import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type {
  CartViewModel,
  FulfillmentMethod,
  PaymentMethod,
  PlaceOrderResult,
  ShippingAddress,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useCart, useTenant } from '../../core/store';

const GUEST_PROFILE_KEY = 'heccom.guestCheckoutProfile';

interface StoredGuestProfile {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  shippingAddress: ShippingAddress;
}

const EMPTY_ADDRESS: ShippingAddress = {
  street: '',
  neighborhood: '',
  city: '',
  state: '',
  postalCode: '',
  reference: '',
};

function loadGuestProfile(): StoredGuestProfile {
  if (typeof window === 'undefined') {
    return {
      customerName: '',
      customerPhone: '',
      customerEmail: '',
      shippingAddress: { ...EMPTY_ADDRESS },
    };
  }
  try {
    const raw = window.localStorage.getItem(GUEST_PROFILE_KEY);
    if (!raw) throw new Error('empty');
    const parsed = JSON.parse(raw) as Partial<StoredGuestProfile>;
    return {
      customerName: parsed.customerName ?? '',
      customerPhone: parsed.customerPhone ?? '',
      customerEmail: parsed.customerEmail ?? '',
      shippingAddress: {
        ...EMPTY_ADDRESS,
        ...(parsed.shippingAddress ?? {}),
      },
    };
  } catch {
    return {
      customerName: '',
      customerPhone: '',
      customerEmail: '',
      shippingAddress: { ...EMPTY_ADDRESS },
    };
  }
}

function saveGuestProfile(profile: StoredGuestProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignorar si localStorage no está disponible
  }
}

export function CheckoutPage() {
  const { tenant } = useTenant();
  const { syncCartCount } = useCart();

  const [cart, setCart] = useState<CartViewModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<PlaceOrderResult | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const initial = loadGuestProfile();
  const [customerName, setCustomerName] = useState(initial.customerName);
  const [customerPhone, setCustomerPhone] = useState(initial.customerPhone);
  const [customerEmail, setCustomerEmail] = useState(initial.customerEmail);
  const [address, setAddress] = useState<ShippingAddress>(initial.shippingAddress);
  const [fulfillmentMethod, setFulfillmentMethod] = useState<FulfillmentMethod>('pickup');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!tenant) return;
    if (!tenant.pickupEnabled && tenant.deliveryEnabled) {
      setFulfillmentMethod('delivery');
    }
  }, [tenant]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    apiFetch<{ cart: CartViewModel }>('/cart', { signal: controller.signal })
      .then(({ cart: data }) => {
        setCart(data);
        syncCartCount(data.itemCount);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el carrito');
        setLoading(false);
      });

    return () => controller.abort();
  }, [syncCartCount]);

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback silencioso si el navegador bloquea el portapapeles
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    // Guardar datos de invitado en localStorage para futuras compras
    saveGuestProfile({
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim(),
      shippingAddress: address,
    });

    try {
      const result = await apiFetch<PlaceOrderResult>('/checkout/place-order', {
        method: 'POST',
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim() || undefined,
          fulfillmentMethod,
          paymentMethod,
          shippingAddress: fulfillmentMethod === 'delivery' ? address : null,
          notes: notes.trim() || undefined,
        }),
      });

      setConfirmation(result);
      syncCartCount(0);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo confirmar tu pedido');
    } finally {
      setSubmitting(false);
    }
  };

  // -------------------------------------------------------------------------
  // Pantalla de confirmación de pedido
  // -------------------------------------------------------------------------
  if (confirmation) {
    const { order, formattedTotals, whatsappUrl, bankDetails, storeAddress } = confirmation;
    return (
      <section className="mx-auto max-w-2xl space-y-6">
        <div className="rounded-2xl border border-green-200 bg-green-50 p-6 text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-green-700">
            Pedido registrado
          </p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">
            ¡Gracias por tu pedido, {order.customer_name}!
          </h1>
          <p className="mt-2 text-sm text-gray-700">
            Número de orden:{' '}
            <strong className="font-mono text-base text-gray-900">{order.order_number}</strong>
          </p>
          <p className="mt-1 text-xs text-gray-600">
            Estado: Pendiente de pago · Total: <strong>{formattedTotals.total}</strong>
          </p>
        </div>

        {whatsappUrl && (
          <div className="rounded-2xl border border-gray-200 bg-white p-5 text-center shadow-sm">
            <p className="text-sm text-gray-700">
              Envía tu resumen de pedido por WhatsApp al comercio para confirmar tu entrega
              {order.payment_method === 'bank_transfer' ? ' y compartir tu comprobante.' : '.'}
            </p>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-green-600 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-green-700 sm:w-auto"
            >
              Enviar pedido por WhatsApp
            </a>
          </div>
        )}

        {bankDetails && (bankDetails.bankName || bankDetails.clabe || bankDetails.accountHolder) && (
          <div className="space-y-3 rounded-2xl border border-gray-200 bg-gray-50 p-5">
            <h2 className="text-base font-semibold text-gray-900">
              Datos para transferencia bancaria
            </h2>
            <dl className="space-y-2 text-sm">
              {bankDetails.bankName && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-gray-500">Banco</dt>
                  <dd className="font-medium text-gray-900">{bankDetails.bankName}</dd>
                </div>
              )}
              {bankDetails.accountHolder && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-gray-500">Titular</dt>
                  <dd className="font-medium text-gray-900">{bankDetails.accountHolder}</dd>
                </div>
              )}
              {bankDetails.clabe && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-gray-500">CLABE</dt>
                  <dd className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-gray-900">
                      {bankDetails.clabe}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('clabe', bankDetails.clabe!)}
                      className="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
                    >
                      {copiedField === 'clabe' ? '¡Copiada!' : 'Copiar'}
                    </button>
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <dt className="text-gray-500">Concepto / Referencia</dt>
                <dd className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-gray-900">
                    {order.order_number}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('order', order.order_number)}
                    className="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
                  >
                    {copiedField === 'order' ? '¡Copiado!' : 'Copiar'}
                  </button>
                </dd>
              </div>
            </dl>
            {bankDetails.instructions && (
              <p className="text-xs text-gray-600">{bankDetails.instructions}</p>
            )}
          </div>
        )}

        {storeAddress && storeAddress.street && (
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-gray-900">Dirección para recoger tu pedido</h2>
            <p className="mt-1 text-sm text-gray-700">
              {[storeAddress.street, storeAddress.city, storeAddress.state, storeAddress.postalCode]
                .filter(Boolean)
                .join(', ')}
            </p>
            {storeAddress.reference && (
              <p className="mt-1 text-xs text-gray-500">{storeAddress.reference}</p>
            )}
          </div>
        )}

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-gray-900">Resumen de productos</h2>
          <ul className="divide-y divide-gray-100 text-sm">
            {(order.items ?? []).map((item) => (
              <li key={item.id} className="flex justify-between py-2">
                <span className="text-gray-700">
                  {item.quantity}× {item.product_name}
                </span>
                <span className="font-medium text-gray-900">
                  {(item.line_total_cents / 100).toLocaleString(tenant?.locale ?? 'es-MX', {
                    style: 'currency',
                    currency: order.currency,
                  })}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t border-gray-100 pt-3 text-sm">
            <div className="flex justify-between text-gray-600">
              <dt>Subtotal</dt>
              <dd>{formattedTotals.subtotal}</dd>
            </div>
            {order.discount_cents > 0 && (
              <div className="flex justify-between text-green-700">
                <dt>Descuento</dt>
                <dd>-{formattedTotals.discount}</dd>
              </div>
            )}
            <div className="flex justify-between font-bold text-gray-900">
              <dt>Total</dt>
              <dd>{formattedTotals.total}</dd>
            </div>
          </dl>
        </div>

        <div className="text-center">
          <Link to="/" className="text-sm font-medium text-gray-900 underline">
            Volver al catálogo
          </Link>
        </div>
      </section>
    );
  }

  if (loading && !cart) {
    return (
      <div className="py-12 text-center text-sm text-gray-500">Preparando checkout...</div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <section className="mx-auto max-w-md space-y-4 py-12 text-center">
        <h1 className="text-2xl font-bold text-gray-900">Finalizar pedido</h1>
        <p className="text-sm text-gray-600">
          Tu carrito está vacío. Agrega productos antes de pasar al checkout.
        </p>
        <Link
          to="/"
          className="inline-block rounded-full px-5 py-2.5 text-sm font-semibold text-white"
          style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
        >
          Ir al catálogo
        </Link>
      </section>
    );
  }

  const storeAddr = tenant?.storeAddress;
  const formattedStoreAddress = storeAddr
    ? [storeAddr.street, storeAddr.city, storeAddr.state, storeAddr.postalCode]
        .filter(Boolean)
        .join(', ')
    : '';

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Finalizar pedido</h1>
          <p className="text-xs text-gray-500">
            Compra rápida sin registro · Guardamos tus datos en este dispositivo para futuras compras.
          </p>
        </div>
        <Link to="/cart" className="text-sm text-gray-600 underline hover:text-gray-900">
          Editar carrito
        </Link>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          {/* 1. Datos de contacto */}
          <fieldset className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5">
            <legend className="px-1 text-base font-semibold text-gray-900">
              1. Datos de contacto
            </legend>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="font-medium text-gray-700">Nombre completo *</span>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ej. María López"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-gray-700">Teléfono / WhatsApp *</span>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Ej. 55 1234 5678"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </label>
            </div>

            <label className="block text-sm">
              <span className="font-medium text-gray-700">Correo electrónico (opcional)</span>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="tu@correo.com"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
          </fieldset>

          {/* 2. Método de entrega */}
          <fieldset className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5">
            <legend className="px-1 text-base font-semibold text-gray-900">
              2. Método de entrega
            </legend>

            <div className="grid gap-3 sm:grid-cols-2">
              {tenant?.pickupEnabled !== false && (
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                    fulfillmentMethod === 'pickup'
                      ? 'border-gray-900 bg-gray-50'
                      : 'border-gray-200 hover:border-gray-400'
                  }`}
                >
                  <input
                    type="radio"
                    name="fulfillment"
                    value="pickup"
                    checked={fulfillmentMethod === 'pickup'}
                    onChange={() => setFulfillmentMethod('pickup')}
                    className="mt-1 accent-gray-900"
                  />
                  <div>
                    <span className="block text-sm font-semibold text-gray-900">
                      Recoger en tienda
                    </span>
                    <span className="text-xs text-gray-500">Sin costo de envío</span>
                  </div>
                </label>
              )}

              {tenant?.deliveryEnabled !== false && (
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                    fulfillmentMethod === 'delivery'
                      ? 'border-gray-900 bg-gray-50'
                      : 'border-gray-200 hover:border-gray-400'
                  }`}
                >
                  <input
                    type="radio"
                    name="fulfillment"
                    value="delivery"
                    checked={fulfillmentMethod === 'delivery'}
                    onChange={() => setFulfillmentMethod('delivery')}
                    className="mt-1 accent-gray-900"
                  />
                  <div>
                    <span className="block text-sm font-semibold text-gray-900">
                      Envío a domicilio
                    </span>
                    <span className="text-xs text-gray-500">Entrega en tu dirección</span>
                  </div>
                </label>
              )}
            </div>

            {fulfillmentMethod === 'pickup' && formattedStoreAddress && (
              <div className="rounded-xl bg-gray-50 p-3.5 text-sm text-gray-700">
                <p className="font-medium text-gray-900">Punto de entrega:</p>
                <p className="mt-0.5">{formattedStoreAddress}</p>
                {storeAddr?.reference && (
                  <p className="mt-0.5 text-xs text-gray-500">{storeAddr.reference}</p>
                )}
              </div>
            )}

            {fulfillmentMethod === 'delivery' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm sm:col-span-2">
                  <span className="font-medium text-gray-700">Calle y número *</span>
                  <input
                    type="text"
                    required
                    value={address.street}
                    onChange={(e) => setAddress({ ...address, street: e.target.value })}
                    placeholder="Calle, número exterior e interior"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-gray-700">Colonia</span>
                  <input
                    type="text"
                    value={address.neighborhood ?? ''}
                    onChange={(e) => setAddress({ ...address, neighborhood: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-gray-700">Código postal *</span>
                  <input
                    type="text"
                    required
                    value={address.postalCode}
                    onChange={(e) => setAddress({ ...address, postalCode: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-gray-700">Ciudad *</span>
                  <input
                    type="text"
                    required
                    value={address.city}
                    onChange={(e) => setAddress({ ...address, city: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-gray-700">Estado *</span>
                  <input
                    type="text"
                    required
                    value={address.state}
                    onChange={(e) => setAddress({ ...address, state: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                </label>

                <label className="block text-sm sm:col-span-2">
                  <span className="font-medium text-gray-700">Referencias (opcional)</span>
                  <input
                    type="text"
                    value={address.reference ?? ''}
                    onChange={(e) => setAddress({ ...address, reference: e.target.value })}
                    placeholder="Entre calles, color de fachada, horario..."
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                </label>
              </div>
            )}
          </fieldset>

          {/* 3. Método de pago */}
          <fieldset className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5">
            <legend className="px-1 text-base font-semibold text-gray-900">
              3. Método de pago
            </legend>

            {[
              {
                id: 'bank_transfer' as PaymentMethod,
                title: 'Transferencia bancaria (SPEI)',
                desc: 'Te mostraremos la CLABE al confirmar para enviar tu comprobante por WhatsApp.',
                enabled: tenant?.paymentMethods.bank_transfer !== false,
              },
              {
                id: 'cash_on_delivery' as PaymentMethod,
                title: 'Efectivo contra entrega',
                desc: 'Paga en efectivo al recibir tu pedido.',
                enabled: tenant?.paymentMethods.cash_on_delivery !== false,
              },
              {
                id: 'pay_in_store' as PaymentMethod,
                title: 'Pago en sucursal',
                desc: 'Paga directamente al recoger tu pedido en tienda.',
                enabled: tenant?.paymentMethods.pay_in_store !== false,
              },
            ]
              .filter((option) => option.enabled)
              .map((option) => (
                <label
                  key={option.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                    paymentMethod === option.id
                      ? 'border-gray-900 bg-gray-50'
                      : 'border-gray-200 hover:border-gray-400'
                  }`}
                >
                  <input
                    type="radio"
                    name="payment"
                    value={option.id}
                    checked={paymentMethod === option.id}
                    onChange={() => setPaymentMethod(option.id)}
                    className="mt-1 accent-gray-900"
                  />
                  <div>
                    <span className="block text-sm font-semibold text-gray-900">
                      {option.title}
                    </span>
                    <span className="text-xs text-gray-500">{option.desc}</span>
                  </div>
                </label>
              ))}

            <label className="block pt-2 text-sm">
              <span className="font-medium text-gray-700">Notas del pedido (opcional)</span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Instrucciones adicionales para el comercio..."
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
          </fieldset>
        </div>

        {/* Resumen lateral */}
        <aside className="h-fit space-y-4 rounded-2xl border border-gray-200 bg-gray-50 p-5">
          <h2 className="text-lg font-semibold text-gray-900">Resumen</h2>

          <ul className="divide-y divide-gray-200 text-sm">
            {cart.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900">
                    {item.quantity}× {item.name}
                  </p>
                  {item.variationAttributes && (
                    <p className="text-xs text-gray-500">
                      {Object.values(item.variationAttributes).join(' / ')}
                    </p>
                  )}
                </div>
                <span className="flex-none font-medium text-gray-900">
                  {item.formattedLineTotal}
                </span>
              </li>
            ))}
          </ul>

          <dl className="space-y-2 border-t border-gray-200 pt-3 text-sm">
            <div className="flex justify-between text-gray-600">
              <dt>Subtotal</dt>
              <dd>{cart.totals.formattedSubtotal}</dd>
            </div>
            {cart.totals.discountCents > 0 && (
              <div className="flex justify-between text-green-700">
                <dt>
                  Descuento
                  {cart.appliedCouponCodes.length > 0
                    ? ` (${cart.appliedCouponCodes.join(', ')})`
                    : ''}
                </dt>
                <dd>-{cart.totals.formattedDiscount}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-gray-200 pt-3 text-base font-bold text-gray-900">
              <dt>Total</dt>
              <dd>{cart.totals.formattedTotal}</dd>
            </div>
          </dl>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
          >
            {submitting ? 'Confirmando pedido...' : 'Confirmar pedido'}
          </button>
        </aside>
      </form>
    </section>
  );
}

export default CheckoutPage;
