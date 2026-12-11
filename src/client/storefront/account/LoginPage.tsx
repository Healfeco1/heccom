import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { Order, PublicCustomer } from '@shared/types/index';
import { apiFetch } from '../../core/apiClient';
import { useTenant } from '../../core/store';
import { useCustomerAuth } from '../../core/store/CustomerAuthProvider';

const ORDER_STATUS_LABELS: Record<string, string> = {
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
  'mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100';

export function LoginPage() {
  const { tenant } = useTenant();
  const { setSession } = useCustomerAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/account/orders';

  const [tab, setTab] = useState<'login' | 'register'>(
    searchParams.get('mode') === 'register' ? 'register' : 'login'
  );

  // Login / Registro
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Rastreo de pedido guest (SFRA)
  const [trackOrderNumber, setTrackOrderNumber] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);

  const primary = tenant?.branding.primaryColor ?? '#111827';

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      if (tab === 'login') {
        const res = await apiFetch<{ token: string; customer: PublicCustomer }>(
          '/storefront/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email, password }),
          }
        );
        setSession(res.token, res.customer);
        navigate(redirectTo, { replace: true });
      } else {
        const res = await apiFetch<{ token: string; customer: PublicCustomer }>(
          '/storefront/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({ name, phone, email, password }),
          }
        );
        setSession(res.token, res.customer);
        navigate(redirectTo, { replace: true });
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'No se pudo completar la operación');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleTrackSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    setTrackedOrder(null);
    setTrackLoading(true);
    try {
      const res = await apiFetch<{ order: Order }>('/storefront/orders/track', {
        method: 'POST',
        body: JSON.stringify({
          orderNumber: trackOrderNumber.trim(),
          email: trackEmail.trim(),
        }),
      });
      setTrackedOrder(res.order);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'No encontramos ese pedido');
    } finally {
      setTrackLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-4xl py-4">
      <div className="grid gap-6 md:grid-cols-2">
        {/* Tarjeta 1: Iniciar sesión / Crear cuenta */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-neutral-900">
          <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setAuthError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'login'
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-900 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setAuthError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'register'
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-900 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Crear cuenta
            </button>
          </div>

          {authError && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {tab === 'register' && (
              <>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Nombre completo *
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Sofía Ramírez"
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Teléfono / WhatsApp
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="33 1234 5678"
                    className={INPUT_CLASS}
                  />
                </label>
              </>
            )}

            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Correo electrónico *
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                className={INPUT_CLASS}
              />
            </label>

            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Contraseña *
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className={INPUT_CLASS}
              />
            </label>

            {tab === 'login' && (
              <div className="flex justify-end">
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  ¿Olvidaste tu contraseña?
                </Link>
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              style={{ backgroundColor: primary }}
              className="w-full rounded-full py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {authLoading
                ? 'Procesando...'
                : tab === 'login'
                  ? 'Iniciar sesión'
                  : 'Crear mi cuenta'}
            </button>
          </form>

          {tab === 'login' && (
            <p className="mt-4 text-center text-[11px] text-neutral-500 dark:text-neutral-400">
              Cuenta demo: <code>sofia.demo@correo.mx</code> / <code>Demo1234!</code>
            </p>
          )}
        </div>

        {/* Tarjeta 2: Consultar pedido sin cuenta (estilo SFRA) */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-neutral-900">
          <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
            Consultar pedido sin cuenta
          </h2>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            ¿Compraste como invitado? Ingresa tu número de orden y correo para ver el estado de tu
            pedido.
          </p>

          {trackError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {trackError}
            </div>
          )}

          <form onSubmit={handleTrackSubmit} className="mt-4 space-y-3.5">
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Número de orden *
              <input
                type="text"
                required
                value={trackOrderNumber}
                onChange={(e) => setTrackOrderNumber(e.target.value)}
                placeholder="Ej. ORD-2026-4293"
                className={INPUT_CLASS}
              />
            </label>

            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Correo electrónico *
              <input
                type="email"
                required
                value={trackEmail}
                onChange={(e) => setTrackEmail(e.target.value)}
                placeholder="correo@ejemplo.com"
                className={INPUT_CLASS}
              />
            </label>

            <button
              type="submit"
              disabled={trackLoading}
              className="w-full rounded-full border border-neutral-300 bg-neutral-50 py-2.5 text-xs font-semibold text-neutral-900 transition hover:bg-neutral-100 disabled:opacity-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
            >
              {trackLoading ? 'Buscando...' : 'Consultar estado del pedido'}
            </button>
          </form>

          {trackedOrder && (
            <div className="mt-5 space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs dark:border-emerald-500/30 dark:bg-emerald-950/30">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-neutral-900 dark:text-neutral-100">
                  {trackedOrder.order_number}
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  {ORDER_STATUS_LABELS[trackedOrder.status] ?? trackedOrder.status}
                </span>
              </div>
              <p className="text-neutral-600 dark:text-neutral-300">
                Cliente: <strong>{trackedOrder.customer_name}</strong>
              </p>
              <ul className="space-y-1 border-t border-emerald-200/70 pt-2 dark:border-emerald-500/20">
                {(trackedOrder.items ?? []).map((item) => (
                  <li key={item.id} className="flex justify-between text-neutral-700 dark:text-neutral-200">
                    <span>
                      {item.quantity}× {item.product_name}
                    </span>
                    <span className="font-semibold">
                      {(item.line_total_cents / 100).toLocaleString('es-MX', {
                        style: 'currency',
                        currency: trackedOrder.currency || 'MXN',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-emerald-200/70 pt-2 font-bold text-neutral-900 dark:border-emerald-500/20 dark:text-white">
                <span>Total</span>
                <span>
                  {(trackedOrder.total_cents / 100).toLocaleString('es-MX', {
                    style: 'currency',
                    currency: trackedOrder.currency || 'MXN',
                  })}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default LoginPage;
