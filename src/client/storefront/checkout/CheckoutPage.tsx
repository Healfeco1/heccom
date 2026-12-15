import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type {
  CartViewModel,
  CustomerAddress,
  FulfillmentMethod,
  PaymentMethod,
  PlaceOrderResult,
  PublicCustomer,
  ShippingAddress,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { trackPurchase } from '../../core/analytics';
import { useCart, useTenant } from '../../core/store';
import { useCustomerAuth } from '../../core/store/CustomerAuthProvider';

const GUEST_PROFILE_KEY = 'heccom.guestCheckoutProfile';

type CheckoutStep = 'customer' | 'shipping' | 'payment' | 'placeOrder';

const STEPS: Array<{ id: CheckoutStep; num: number; label: string }> = [
  { id: 'customer', num: 1, label: 'Contacto' },
  { id: 'shipping', num: 2, label: 'Entrega' },
  { id: 'payment', num: 3, label: 'Pago' },
  { id: 'placeOrder', num: 4, label: 'Confirmar' },
];

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  bank_transfer: 'Transferencia bancaria (SPEI)',
  cash_on_delivery: 'Efectivo contra entrega',
  pay_in_store: 'Pago en sucursal',
  stripe: 'Tarjeta (Stripe)',
  mercadopago: 'Mercado Pago',
};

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
  const { syncCartCount, resetCartAfterOrder } = useCart();
  const { customer, isAuthenticated, setSession, refreshCustomer } = useCustomerAuth();

  const [cart, setCart] = useState<CartViewModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<PlaceOrderResult | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);

  // Estado del stepper progresivo SFRA
  const [activeStep, setActiveStep] = useState<CheckoutStep>('customer');
  const [completedSteps, setCompletedSteps] = useState<Record<CheckoutStep, boolean>>({
    customer: false,
    shipping: false,
    payment: false,
    placeOrder: false,
  });

  const initial = loadGuestProfile();
  const [customerName, setCustomerName] = useState(initial.customerName);
  const [customerPhone, setCustomerPhone] = useState(initial.customerPhone);
  const [customerEmail, setCustomerEmail] = useState(initial.customerEmail);
  const [address, setAddress] = useState<ShippingAddress>(initial.shippingAddress);
  const [fulfillmentMethod, setFulfillmentMethod] = useState<FulfillmentMethod>('pickup');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer');
  const [notes, setNotes] = useState('');

  // Direcciones guardadas y facturación (SFRA)
  const [selectedShippingAddrId, setSelectedShippingAddrId] = useState<string>('new');
  const [saveShippingAddress, setSaveShippingAddress] = useState(true);
  const [billingSameAsShipping, setBillingSameAsShipping] = useState(true);
  const [selectedBillingAddrId, setSelectedBillingAddrId] = useState<string>('new');
  const [billingAddress, setBillingAddress] = useState<ShippingAddress>({ ...EMPTY_ADDRESS });
  const [saveBillingAddress, setSaveBillingAddress] = useState(true);

  // Registro rápido post-checkout para invitados
  const [guestPassword, setGuestPassword] = useState('');
  const [showGuestPassword, setShowGuestPassword] = useState(false);
  const [guestRegLoading, setGuestRegLoading] = useState(false);
  const [guestRegError, setGuestRegError] = useState<string | null>(null);
  const [guestAccountCreated, setGuestAccountCreated] = useState(false);

  const toShippingFromSaved = (addr: CustomerAddress): ShippingAddress => ({
    street: [addr.street, addr.extNumber, addr.intNumber].filter(Boolean).join(' '),
    neighborhood: addr.neighborhood ?? '',
    city: addr.city,
    state: addr.state,
    postalCode: addr.postalCode,
    reference: addr.references ?? '',
  });

  // Prellenar perfil y direcciones predeterminadas cuando el cliente está autenticado
  useEffect(() => {
    if (!customer) return;
    if (customer.name) setCustomerName(customer.name);
    if (customer.phone) setCustomerPhone(customer.phone);
    if (customer.email) setCustomerEmail(customer.email);

    if (customer.addresses.length > 0) {
      const defShip =
        customer.addresses.find((a) => a.isDefaultShipping) ?? customer.addresses[0];
      if (defShip) {
        setSelectedShippingAddrId(defShip.id);
        setAddress(toShippingFromSaved(defShip));
      }
      const defBill =
        customer.addresses.find((a) => a.isDefaultBilling) ?? customer.addresses[0];
      if (defBill) {
        setSelectedBillingAddrId(defBill.id);
        setBillingAddress(toShippingFromSaved(defBill));
      }
    }
  }, [customer]);

  useEffect(() => {
    if (!tenant) return;
    if (!tenant.pickupEnabled && tenant.deliveryEnabled) {
      setFulfillmentMethod('delivery');
    }
  }, [tenant]);

  // Ajustar método de pago si el método de entrega hace incompatible el actual
  useEffect(() => {
    if (fulfillmentMethod === 'pickup' && paymentMethod === 'cash_on_delivery') {
      setPaymentMethod('bank_transfer');
    } else if (fulfillmentMethod === 'delivery' && paymentMethod === 'pay_in_store') {
      setPaymentMethod('bank_transfer');
    }
  }, [fulfillmentMethod, paymentMethod]);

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

  // Validaciones por paso
  const isCustomerValid =
    customerName.trim().length >= 2 && customerPhone.replace(/[^\d]/g, '').length >= 8;

  const isShippingValid =
    fulfillmentMethod === 'pickup' ||
    Boolean(
      address.street.trim() &&
        address.city.trim() &&
        address.state.trim() &&
        address.postalCode.trim()
    );

  const handleContinueFromCustomer = (event: FormEvent) => {
    event.preventDefault();
    setStepError(null);
    if (!isCustomerValid) {
      setStepError('Ingresa tu nombre completo y un teléfono válido (al menos 8 dígitos).');
      return;
    }
    saveGuestProfile({
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim(),
      shippingAddress: address,
    });
    setCompletedSteps((prev) => ({ ...prev, customer: true }));
    setActiveStep('shipping');
  };

  const handleContinueFromShipping = (event: FormEvent) => {
    event.preventDefault();
    setStepError(null);
    if (!isShippingValid) {
      setStepError('Completa calle, código postal, ciudad y estado para el envío a domicilio.');
      return;
    }
    saveGuestProfile({
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim(),
      shippingAddress: address,
    });
    setCompletedSteps((prev) => ({ ...prev, shipping: true }));
    setActiveStep('payment');
  };

  const handleContinueFromPayment = (event: FormEvent) => {
    event.preventDefault();
    setStepError(null);
    setCompletedSteps((prev) => ({ ...prev, payment: true }));
    setActiveStep('placeOrder');
  };

  const handleEditStep = (step: CheckoutStep) => {
    setStepError(null);
    setError(null);
    setActiveStep(step);
  };

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback silencioso si el navegador bloquea el portapapeles
    }
  };

  const handlePlaceOrder = async () => {
    if (activeStep !== 'placeOrder' || submitting || submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setSubmitting(true);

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
          billingAddress: billingSameAsShipping
            ? fulfillmentMethod === 'delivery'
              ? address
              : null
            : billingAddress,
          saveShippingAddress:
            isAuthenticated && fulfillmentMethod === 'delivery' && selectedShippingAddrId === 'new'
              ? saveShippingAddress
              : false,
          saveBillingAddress:
            isAuthenticated && !billingSameAsShipping && selectedBillingAddrId === 'new'
              ? saveBillingAddress
              : false,
          notes: notes.trim() || undefined,
        }),
      });

      setConfirmation(result);
      trackPurchase({
        orderNumber: result.order.order_number,
        totalCents: result.order.total_cents,
        currency: tenant?.currency,
        items: cart?.items.map((it) => ({
          id: it.productId,
          sku: it.sku,
          name: it.name,
          priceCents: it.unitPriceCents,
          quantity: it.quantity,
        })),
      });
      setCart(null);
      resetCartAfterOrder();
      if (isAuthenticated && (saveShippingAddress || saveBillingAddress)) {
        void refreshCustomer();
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo confirmar tu pedido');
    } finally {
      submittingRef.current = false;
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
        <div className="rounded-2xl border border-green-200 bg-green-50 p-6 text-center dark:border-green-900 dark:bg-green-950/40">
          <p className="text-xs font-semibold uppercase tracking-wide text-green-700 dark:text-green-400">
            Pedido registrado
          </p>
          <h1 className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            ¡Gracias por tu pedido, {order.customer_name}!
          </h1>
          <p className="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
            Número de orden:{' '}
            <strong className="font-mono text-base text-neutral-900 dark:text-white">
              {order.order_number}
            </strong>
          </p>
          <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
            Estado: Pendiente de pago · Total: <strong>{formattedTotals.total}</strong>
          </p>
        </div>

        {whatsappUrl && (
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
            <p className="text-sm text-neutral-700 dark:text-neutral-300">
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

        {/* Registro post-checkout para invitados */}
        {!isAuthenticated && !confirmation.emailHasAccount && order.customer_email && !guestAccountCreated && (
          <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-5 dark:border-blue-500/30 dark:bg-blue-950/20">
            <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
              ¿Quieres guardar tus datos y rastrear tu pedido?
            </h2>
            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
              Solo crea una contraseña y vincularemos tu orden{' '}
              <strong className="font-mono">{order.order_number}</strong> automáticamente a tu
              cuenta.
            </p>

            <div className="mt-3 grid gap-2 rounded-xl border border-neutral-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-neutral-900 sm:grid-cols-3">
              <div>
                <span className="text-neutral-400">Nombre</span>
                <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                  {order.customer_name}
                </p>
              </div>
              <div>
                <span className="text-neutral-400">Correo</span>
                <p className="truncate font-semibold text-neutral-900 dark:text-neutral-100">
                  {order.customer_email}
                </p>
              </div>
              <div>
                <span className="text-neutral-400">Teléfono</span>
                <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                  {order.customer_phone}
                </p>
              </div>
            </div>

            {guestRegError && (
              <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{guestRegError}</p>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setGuestRegError(null);
                setGuestRegLoading(true);
                try {
                  const res = await apiFetch<{ token: string; customer: PublicCustomer }>(
                    '/storefront/auth/register',
                    {
                      method: 'POST',
                      body: JSON.stringify({
                        name: order.customer_name,
                        email: order.customer_email,
                        phone: order.customer_phone,
                        password: guestPassword,
                      }),
                    }
                  );
                  setSession(res.token, res.customer);
                  setGuestAccountCreated(true);
                } catch (err) {
                  setGuestRegError(
                    err instanceof Error ? err.message : 'No se pudo crear la cuenta'
                  );
                } finally {
                  setGuestRegLoading(false);
                }
              }}
              className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-end"
            >
              <div className="flex-1">
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Crea una contraseña *
                  <div className="relative mt-1">
                    <input
                      type={showGuestPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={guestPassword}
                      onChange={(e) => setGuestPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 pr-14 text-sm text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowGuestPassword((v) => !v)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[11px] font-semibold text-neutral-500 hover:text-neutral-800 dark:text-neutral-400"
                    >
                      {showGuestPassword ? 'Ocultar' : 'Ver'}
                    </button>
                  </div>
                </label>
              </div>
              <button
                type="submit"
                disabled={guestRegLoading || guestPassword.length < 6}
                style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
                className="rounded-full px-5 py-2.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {guestRegLoading ? 'Creando...' : 'Crear mi cuenta'}
              </button>
            </form>
          </div>
        )}

        {guestAccountCreated && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm dark:border-emerald-500/30 dark:bg-emerald-950/30">
            <p className="font-medium text-emerald-800 dark:text-emerald-200">
              ✓ ¡Cuenta creada! Tu pedido <strong>{order.order_number}</strong> ya está vinculado a
              tu historial.
            </p>
            <Link
              to="/account/orders"
              className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              Ver mis pedidos →
            </Link>
          </div>
        )}

        {bankDetails && (bankDetails.bankName || bankDetails.clabe || bankDetails.accountHolder) && (
          <div className="space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-5 dark:border-white/10 dark:bg-neutral-900">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              Datos para transferencia bancaria
            </h2>
            <dl className="space-y-2 text-sm">
              {bankDetails.bankName && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-neutral-500 dark:text-neutral-400">Banco</dt>
                  <dd className="font-medium text-neutral-900 dark:text-neutral-100">
                    {bankDetails.bankName}
                  </dd>
                </div>
              )}
              {bankDetails.accountHolder && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-neutral-500 dark:text-neutral-400">Titular</dt>
                  <dd className="font-medium text-neutral-900 dark:text-neutral-100">
                    {bankDetails.accountHolder}
                  </dd>
                </div>
              )}
              {bankDetails.clabe && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-neutral-500 dark:text-neutral-400">CLABE</dt>
                  <dd className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100">
                      {bankDetails.clabe}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('clabe', bankDetails.clabe!)}
                      className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                    >
                      {copiedField === 'clabe' ? '¡Copiada!' : 'Copiar'}
                    </button>
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <dt className="text-neutral-500 dark:text-neutral-400">Concepto / Referencia</dt>
                <dd className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100">
                    {order.order_number}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('order', order.order_number)}
                    className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                  >
                    {copiedField === 'order' ? '¡Copiado!' : 'Copiar'}
                  </button>
                </dd>
              </div>
            </dl>
            {bankDetails.instructions && (
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                {bankDetails.instructions}
              </p>
            )}
          </div>
        )}

        {storeAddress && storeAddress.street && (
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Dirección para recoger tu pedido
            </h2>
            <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
              {[storeAddress.street, storeAddress.city, storeAddress.state, storeAddress.postalCode]
                .filter(Boolean)
                .join(', ')}
            </p>
            {storeAddress.reference && (
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                {storeAddress.reference}
              </p>
            )}
          </div>
        )}

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
          <h2 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Resumen de productos
          </h2>
          <ul className="divide-y divide-neutral-100 text-sm dark:divide-white/10">
            {(order.items ?? []).map((item) => (
              <li key={item.id} className="flex justify-between py-2">
                <span className="text-neutral-700 dark:text-neutral-300">
                  {item.quantity}× {item.product_name}
                </span>
                <span className="font-medium text-neutral-900 dark:text-neutral-100">
                  {(item.line_total_cents / 100).toLocaleString(tenant?.locale ?? 'es-MX', {
                    style: 'currency',
                    currency: order.currency,
                  })}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t border-neutral-100 pt-3 text-sm dark:border-white/10">
            <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
              <dt>Subtotal</dt>
              <dd>{formattedTotals.subtotal}</dd>
            </div>
            {order.discount_cents > 0 && (
              <div className="flex justify-between text-green-700 dark:text-green-400">
                <dt>Descuento</dt>
                <dd>-{formattedTotals.discount}</dd>
              </div>
            )}
            <div className="flex justify-between font-bold text-neutral-900 dark:text-neutral-100">
              <dt>Total</dt>
              <dd>{formattedTotals.total}</dd>
            </div>
          </dl>
        </div>

        <div className="text-center">
          <Link
            to="/"
            className="text-sm font-medium text-neutral-900 underline dark:text-neutral-100"
          >
            Volver al catálogo
          </Link>
        </div>
      </section>
    );
  }

  if (loading && !cart) {
    return (
      <div className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
        Preparando checkout...
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <section className="mx-auto max-w-md space-y-4 py-12 text-center">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Finalizar pedido
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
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

  const formattedDeliveryAddress = [
    address.street,
    address.neighborhood,
    address.city,
    address.state,
    address.postalCode ? `CP ${address.postalCode}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const paymentOptions: Array<{ id: PaymentMethod; title: string; desc: string }> = [
    {
      id: 'bank_transfer' as PaymentMethod,
      title: 'Transferencia bancaria (SPEI)',
      desc: 'Te mostraremos la CLABE al confirmar para enviar tu comprobante por WhatsApp.',
      enabled: tenant?.paymentMethods.bank_transfer !== false,
    },
    {
      id: 'cash_on_delivery' as PaymentMethod,
      title: 'Efectivo contra entrega',
      desc: 'Paga en efectivo al recibir tu pedido en tu domicilio.',
      enabled:
        fulfillmentMethod === 'delivery' && tenant?.paymentMethods.cash_on_delivery !== false,
    },
    {
      id: 'pay_in_store' as PaymentMethod,
      title: 'Pago en sucursal',
      desc: 'Paga directamente al recoger tu pedido en tienda.',
      enabled: fulfillmentMethod === 'pickup' && tenant?.paymentMethods.pay_in_store !== false,
    },
  ].filter((opt) => opt.enabled);

  const canPlaceOrder = activeStep === 'placeOrder' && !submitting;

  const summaryContent = (
    <div className="space-y-4">
      <ul className="divide-y divide-gray-200 text-sm">
        {cart.items.map((item) => (
          <li key={item.id} className="flex justify-between gap-2 py-2.5">
            <div className="min-w-0">
              <p className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                {item.quantity}× {item.name}
              </p>
              {item.variationAttributes && (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {Object.values(item.variationAttributes).join(' / ')}
                </p>
              )}
            </div>
            <span className="flex-none font-medium text-neutral-900 dark:text-neutral-100">
              {item.formattedLineTotal}
            </span>
          </li>
        ))}
      </ul>

      <dl className="space-y-2 border-t border-neutral-200 pt-3 text-sm dark:border-white/10">
        <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
          <dt>Subtotal</dt>
          <dd>{cart.totals.formattedSubtotal}</dd>
        </div>
        {cart.totals.discountCents > 0 && (
          <div className="flex justify-between text-green-700">
            <dt>
              Descuento
              {cart.appliedCouponCodes.length > 0 ? ` (${cart.appliedCouponCodes.join(', ')})` : ''}
            </dt>
            <dd>-{cart.totals.formattedDiscount}</dd>
          </div>
        )}
        <div className="flex justify-between border-t border-neutral-200 pt-3 text-base font-bold text-neutral-900 dark:border-neutral-800 dark:text-neutral-100">
          <dt>Total</dt>
          <dd>{cart.totals.formattedTotal}</dd>
        </div>
      </dl>

      <button
        type="button"
        disabled={!canPlaceOrder}
        onClick={handlePlaceOrder}
        className="w-full rounded-full px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
      >
        {submitting
          ? 'Confirmando pedido...'
          : activeStep === 'placeOrder'
            ? 'Confirmar pedido'
            : 'Completa los pasos para confirmar'}
      </button>
    </div>
  );

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Finalizar pedido
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Compra rápida sin registro · Guardamos tus datos en este dispositivo para futuras
            compras.
          </p>
        </div>
        <Link
          to="/cart"
          className="text-sm text-neutral-600 underline hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
        >
          Editar carrito
        </Link>
      </div>

      {/* Stepper superior de progreso estilo SFRA */}
      <nav
        aria-label="Progreso del checkout"
        className="rounded-2xl border border-neutral-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-neutral-900"
      >
        <ol className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 sm:text-sm">
          {STEPS.map((step) => {
            const isActive = activeStep === step.id;
            const isDone = completedSteps[step.id] && !isActive;
            return (
              <li
                key={step.id}
                className={`flex items-center justify-center gap-1.5 font-medium ${
                  isActive
                    ? 'font-semibold text-neutral-900 dark:text-white'
                    : isDone
                      ? 'text-green-700 dark:text-green-400'
                      : 'text-neutral-400 dark:text-neutral-500'
                }`}
              >
                <span
                  className={`flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px] font-bold ${
                    isActive
                      ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                      : isDone
                        ? 'bg-green-600 text-white'
                        : 'bg-neutral-200 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                  }`}
                >
                  {isDone ? '✓' : step.num}
                </span>
                <span className="truncate">{step.label}</span>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Resumen colapsable arriba en móvil */}
      <div className="rounded-2xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileSummaryOpen((o) => !o)}
          aria-expanded={mobileSummaryOpen}
          className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100"
        >
          <span>
            Resumen ({cart.itemCount} {cart.itemCount === 1 ? 'artículo' : 'artículos'})
          </span>
          <span>
            {cart.totals.formattedTotal} {mobileSummaryOpen ? '▴' : '▾'}
          </span>
        </button>
        {mobileSummaryOpen && (
          <div className="border-t border-neutral-200 p-4 dark:border-neutral-800">
            {summaryContent}
          </div>
        )}
      </div>

      {(error || stepError) && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error ?? stepError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Columna izquierda: 4 pasos progresivos */}
        <div className="min-w-0 space-y-4 lg:col-span-8">
          {/* ===============================================================
              PASO 1: DATOS DE CONTACTO
             =============================================================== */}
          {activeStep === 'customer' ? (
            <form
              onSubmit={handleContinueFromCustomer}
              className="space-y-4 rounded-2xl border-2 border-neutral-900 bg-white p-5 shadow-sm dark:border-white dark:bg-neutral-900"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-900 text-xs font-bold text-white dark:bg-white dark:text-neutral-900">
                  1
                </span>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">Datos de contacto</h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">Nombre completo *</span>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => {
                      setStepError(null);
                      setCustomerName(e.target.value);
                    }}
                    placeholder="Ej. María López"
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">Teléfono / WhatsApp *</span>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => {
                      setStepError(null);
                      setCustomerPhone(e.target.value);
                    }}
                    placeholder="Ej. 55 1234 5678"
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                  />
                </label>
              </div>

              <label className="block text-sm">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">Correo electrónico (opcional)</span>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                />
              </label>

              <button
                type="submit"
                disabled={!isCustomerValid}
                className="w-full rounded-full px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
                style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
              >
                Continuar a entrega
              </button>
            </form>
          ) : (
            <div className="flex items-start justify-between gap-4 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-green-600 text-xs font-bold text-white">
                  ✓
                </span>
                <div className="text-sm">
                  <p className="font-semibold text-neutral-900 dark:text-neutral-100">1. Datos de contacto</p>
                  <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                    {customerName} · {customerPhone}
                  </p>
                  {customerEmail && <p className="text-xs text-neutral-500 dark:text-neutral-400">{customerEmail}</p>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleEditStep('customer')}
                className="text-xs font-semibold text-neutral-900 underline hover:opacity-75 dark:text-neutral-100"
              >
                Editar
              </button>
            </div>
          )}

          {/* ===============================================================
              PASO 2: ENTREGA (SHIPPING / PICKUP)
             =============================================================== */}
          {activeStep === 'shipping' ? (
            <form
              onSubmit={handleContinueFromShipping}
              className="space-y-4 rounded-2xl border-2 border-neutral-900 bg-white p-5 shadow-sm dark:border-white dark:bg-neutral-900"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-900 text-xs font-bold text-white dark:bg-white dark:text-neutral-900">
                  2
                </span>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">Método de entrega</h2>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {tenant?.pickupEnabled !== false && (
                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                      fulfillmentMethod === 'pickup'
                        ? 'border-neutral-900 bg-neutral-100 dark:border-white dark:bg-neutral-800'
                        : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-white/15 dark:bg-neutral-900 dark:hover:border-white/30'
                    }`}
                  >
                    <input
                      type="radio"
                      name="fulfillment"
                      value="pickup"
                      checked={fulfillmentMethod === 'pickup'}
                      onChange={() => {
                        setStepError(null);
                        setFulfillmentMethod('pickup');
                      }}
                      className="mt-1 accent-gray-900"
                    />
                    <div>
                      <span className="block text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        Recoger en tienda
                      </span>
                      <span className="text-xs text-neutral-500 dark:text-neutral-400">Sin costo de envío</span>
                    </div>
                  </label>
                )}

                {tenant?.deliveryEnabled !== false && (
                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                      fulfillmentMethod === 'delivery'
                        ? 'border-neutral-900 bg-neutral-100 dark:border-white dark:bg-neutral-800'
                        : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-white/15 dark:bg-neutral-900 dark:hover:border-white/30'
                    }`}
                  >
                    <input
                      type="radio"
                      name="fulfillment"
                      value="delivery"
                      checked={fulfillmentMethod === 'delivery'}
                      onChange={() => {
                        setStepError(null);
                        setFulfillmentMethod('delivery');
                      }}
                      className="mt-1 accent-gray-900"
                    />
                    <div>
                      <span className="block text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        Envío a domicilio
                      </span>
                      <span className="text-xs text-neutral-500 dark:text-neutral-400">Entrega en tu dirección</span>
                    </div>
                  </label>
                )}
              </div>

              {fulfillmentMethod === 'pickup' && formattedStoreAddress && (
                <div className="rounded-xl bg-neutral-50 p-3.5 text-sm text-neutral-700 dark:bg-neutral-800/70 dark:text-neutral-300">
                  <p className="font-medium text-neutral-900 dark:text-neutral-100">
                    Punto de entrega:
                  </p>
                  <p className="mt-0.5">{formattedStoreAddress}</p>
                  {storeAddr?.reference && (
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      {storeAddr.reference}
                    </p>
                  )}
                </div>
              )}

              {fulfillmentMethod === 'delivery' && (
                <div className="space-y-3">
                  {/* Selector de direcciones guardadas si está logueado */}
                  {isAuthenticated && customer && customer.addresses.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Tus direcciones guardadas
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {customer.addresses.map((saved) => {
                          const active = selectedShippingAddrId === saved.id;
                          return (
                            <button
                              key={saved.id}
                              type="button"
                              onClick={() => {
                                setSelectedShippingAddrId(saved.id);
                                setAddress(toShippingFromSaved(saved));
                              }}
                              className={`rounded-xl border p-3 text-left text-xs transition ${
                                active
                                  ? 'border-neutral-900 bg-neutral-100 dark:border-white dark:bg-neutral-800'
                                  : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-white/15 dark:bg-neutral-900'
                              }`}
                            >
                              <p className="font-bold text-neutral-900 dark:text-neutral-100">
                                {saved.label || saved.id}
                                {saved.isDefaultShipping ? ' (Predeterminada)' : ''}
                              </p>
                              <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                                {[saved.street, saved.city, saved.postalCode]
                                  .filter(Boolean)
                                  .join(', ')}
                              </p>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedShippingAddrId('new');
                            setAddress({ ...EMPTY_ADDRESS });
                          }}
                          className={`rounded-xl border border-dashed p-3 text-left text-xs font-semibold transition ${
                            selectedShippingAddrId === 'new'
                              ? 'border-neutral-900 bg-neutral-100 text-neutral-900 dark:border-white dark:bg-neutral-800 dark:text-white'
                              : 'border-neutral-300 text-neutral-600 hover:border-neutral-500 dark:border-white/20 dark:text-neutral-300'
                          }`}
                        >
                          + Usar una dirección nueva
                        </button>
                      </div>
                    </div>
                  )}

                  {(!isAuthenticated ||
                    !customer ||
                    customer.addresses.length === 0 ||
                    selectedShippingAddrId === 'new') && (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-sm sm:col-span-2">
                          <span className="font-medium text-neutral-700 dark:text-neutral-300">
                            Calle y número *
                          </span>
                          <input
                            type="text"
                            required
                            value={address.street}
                            onChange={(e) => setAddress({ ...address, street: e.target.value })}
                            placeholder="Calle, número exterior e interior"
                            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                          />
                        </label>

                        <label className="block text-sm">
                          <span className="font-medium text-neutral-700 dark:text-neutral-300">
                            Colonia
                          </span>
                          <input
                            type="text"
                            value={address.neighborhood ?? ''}
                            onChange={(e) =>
                              setAddress({ ...address, neighborhood: e.target.value })
                            }
                            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                          />
                        </label>

                        <label className="block text-sm">
                          <span className="font-medium text-neutral-700 dark:text-neutral-300">
                            Código postal *
                          </span>
                          <input
                            type="text"
                            required
                            value={address.postalCode}
                            onChange={(e) => setAddress({ ...address, postalCode: e.target.value })}
                            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                          />
                        </label>

                        <label className="block text-sm">
                          <span className="font-medium text-neutral-700 dark:text-neutral-300">
                            Ciudad *
                          </span>
                          <input
                            type="text"
                            required
                            value={address.city}
                            onChange={(e) => setAddress({ ...address, city: e.target.value })}
                            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                          />
                        </label>

                        <label className="block text-sm">
                          <span className="font-medium text-neutral-700 dark:text-neutral-300">
                            Estado *
                          </span>
                          <input
                            type="text"
                            required
                            value={address.state}
                            onChange={(e) => setAddress({ ...address, state: e.target.value })}
                            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                          />
                        </label>

                        <label className="block text-sm sm:col-span-2">
                          <span className="font-medium text-neutral-700 dark:text-neutral-300">
                            Referencias (opcional)
                          </span>
                          <input
                            type="text"
                            value={address.reference ?? ''}
                            onChange={(e) => setAddress({ ...address, reference: e.target.value })}
                            placeholder="Entre calles, color de fachada, horario..."
                            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                          />
                        </label>
                      </div>

                      {isAuthenticated && (
                        <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                          <input
                            type="checkbox"
                            checked={saveShippingAddress}
                            onChange={(e) => setSaveShippingAddress(e.target.checked)}
                          />
                          Guardar esta dirección en mi cuenta
                        </label>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Sección de Dirección de Facturación (SFRA) */}
              <div className="space-y-3 border-t border-neutral-200 pt-3 dark:border-white/10">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  <input
                    type="checkbox"
                    checked={billingSameAsShipping}
                    onChange={(e) => setBillingSameAsShipping(e.target.checked)}
                  />
                  La dirección de facturación es igual a la de envío
                </label>

                {!billingSameAsShipping && (
                  <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-white/10 dark:bg-neutral-800/30">
                    {isAuthenticated && customer && customer.addresses.length > 0 && (
                      <select
                        value={selectedBillingAddrId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSelectedBillingAddrId(val);
                          if (val === 'new') {
                            setBillingAddress({ ...EMPTY_ADDRESS });
                          } else {
                            const found = customer.addresses.find((a) => a.id === val);
                            if (found) setBillingAddress(toShippingFromSaved(found));
                          }
                        }}
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                      >
                        {customer.addresses.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label} — {a.street}, {a.city}
                            {a.isDefaultBilling ? ' (Facturación predeterminada)' : ''}
                          </option>
                        ))}
                        <option value="new">+ Capturar dirección de facturación nueva</option>
                      </select>
                    )}

                    {(!isAuthenticated ||
                      !customer ||
                      customer.addresses.length === 0 ||
                      selectedBillingAddrId === 'new') && (
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <input
                          type="text"
                          placeholder="Calle y número (Facturación) *"
                          value={billingAddress.street}
                          onChange={(e) =>
                            setBillingAddress({ ...billingAddress, street: e.target.value })
                          }
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 sm:col-span-2"
                        />
                        <input
                          type="text"
                          placeholder="Ciudad *"
                          value={billingAddress.city}
                          onChange={(e) =>
                            setBillingAddress({ ...billingAddress, city: e.target.value })
                          }
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                        />
                        <input
                          type="text"
                          placeholder="Estado *"
                          value={billingAddress.state}
                          onChange={(e) =>
                            setBillingAddress({ ...billingAddress, state: e.target.value })
                          }
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                        />
                        <input
                          type="text"
                          placeholder="Código postal *"
                          value={billingAddress.postalCode}
                          onChange={(e) =>
                            setBillingAddress({ ...billingAddress, postalCode: e.target.value })
                          }
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                        />
                        {isAuthenticated && (
                          <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 sm:col-span-2">
                            <input
                              type="checkbox"
                              checked={saveBillingAddress}
                              onChange={(e) => setSaveBillingAddress(e.target.checked)}
                            />
                            Guardar dirección de facturación en mi cuenta
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={!isShippingValid}
                className="w-full rounded-full px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
                style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
              >
                Continuar a pago
              </button>
            </form>
          ) : completedSteps.shipping ? (
            <div className="flex items-start justify-between gap-4 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-green-600 text-xs font-bold text-white">
                  ✓
                </span>
                <div className="text-sm">
                  <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                    2. Entrega:{' '}
                    {fulfillmentMethod === 'pickup' ? 'Recoger en tienda' : 'Envío a domicilio'}
                  </p>
                  <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                    {fulfillmentMethod === 'pickup'
                      ? formattedStoreAddress || 'Sucursal principal'
                      : formattedDeliveryAddress}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleEditStep('shipping')}
                className="text-xs font-semibold text-neutral-900 underline hover:opacity-75 dark:text-neutral-100"
              >
                Editar
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 opacity-55 dark:border-neutral-800 dark:bg-neutral-900/60">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-200 text-xs font-bold text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                2
              </span>
              <span className="text-sm font-semibold text-neutral-500 dark:text-neutral-400">Método de entrega</span>
            </div>
          )}

          {/* ===============================================================
              PASO 3: PAGO (PAYMENT)
             =============================================================== */}
          {activeStep === 'payment' ? (
            <form
              onSubmit={handleContinueFromPayment}
              className="space-y-4 rounded-2xl border-2 border-neutral-900 bg-white p-5 shadow-sm dark:border-white dark:bg-neutral-900"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-900 text-xs font-bold text-white dark:bg-white dark:text-neutral-900">
                  3
                </span>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">Método de pago</h2>
              </div>

              <div className="space-y-2.5">
                {paymentOptions.map((option) => (
                  <label
                    key={option.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                      paymentMethod === option.id
                        ? 'border-neutral-900 bg-neutral-100 dark:border-white dark:bg-neutral-800'
                        : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-white/15 dark:bg-neutral-900 dark:hover:border-white/30'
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
                      <span className="block text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        {option.title}
                      </span>
                      <span className="text-xs text-neutral-500 dark:text-neutral-400">{option.desc}</span>
                    </div>
                  </label>
                ))}
              </div>

              <label className="block text-sm">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">Notas del pedido (opcional)</span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Instrucciones adicionales para el comercio..."
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                />
              </label>

              <button
                type="submit"
                className="w-full rounded-full px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90 sm:w-auto"
                style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
              >
                Continuar a revisión
              </button>
            </form>
          ) : completedSteps.payment ? (
            <div className="flex items-start justify-between gap-4 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-green-600 text-xs font-bold text-white">
                  ✓
                </span>
                <div className="text-sm">
                  <p className="font-semibold text-neutral-900 dark:text-neutral-100">3. Método de pago</p>
                  <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">{PAYMENT_LABELS[paymentMethod]}</p>
                  {notes && <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">Notas: {notes}</p>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleEditStep('payment')}
                className="text-xs font-semibold text-neutral-900 underline hover:opacity-75 dark:text-neutral-100"
              >
                Editar
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 opacity-55 dark:border-neutral-800 dark:bg-neutral-900/60">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-200 text-xs font-bold text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                3
              </span>
              <span className="text-sm font-semibold text-neutral-500 dark:text-neutral-400">Método de pago</span>
            </div>
          )}

          {/* ===============================================================
              PASO 4: CONFIRMAR PEDIDO (PLACE ORDER)
             =============================================================== */}
          {activeStep === 'placeOrder' ? (
            <div className="space-y-4 rounded-2xl border-2 border-neutral-900 bg-white p-5 shadow-sm dark:border-white dark:bg-neutral-900">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-900 text-xs font-bold text-white dark:bg-white dark:text-neutral-900">
                  4
                </span>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">Revisar y confirmar pedido</h2>
              </div>

              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Verifica que tu contacto, entrega y método de pago sean correctos. Al confirmar,
                reservaremos tu inventario y generaremos tu enlace de WhatsApp listo para enviar al
                comercio.
              </p>

              <button
                type="button"
                disabled={submitting}
                onClick={handlePlaceOrder}
                className="w-full rounded-full px-6 py-3.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
              >
                {submitting
                  ? 'Confirmando pedido...'
                  : `Confirmar pedido · ${cart.totals.formattedTotal}`}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 opacity-55 dark:border-neutral-800 dark:bg-neutral-900/60">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-200 text-xs font-bold text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                4
              </span>
              <span className="text-sm font-semibold text-neutral-500 dark:text-neutral-400">Confirmar pedido</span>
            </div>
          )}
        </div>

        {/* Columna derecha fija (sticky) en desktop */}
        <aside
          style={{ top: 'calc(var(--storefront-header-height, 104px) + 1rem)' }}
          className="hidden h-fit min-w-0 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900 lg:sticky lg:col-span-4 lg:block"
        >
          <h2 className="mb-3 text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            Resumen
          </h2>
          {summaryContent}
        </aside>
      </div>
    </section>
  );
}

export default CheckoutPage;
