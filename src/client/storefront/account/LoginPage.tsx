import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  evaluatePasswordPolicy,
  normalizeEmail,
  POPULAR_EMAIL_DOMAINS,
  sanitizePhoneInput,
  validateEmailAddress,
  validateFullName,
  validatePhoneNumber,
} from '@shared/helpers/authValidation';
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

const INPUT_ERROR_CLASS =
  'mt-1 w-full rounded-xl border border-rose-500 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-rose-500 focus:outline-none dark:border-rose-500/70 dark:bg-neutral-800 dark:text-neutral-100';

type RegisterField = 'name' | 'phone' | 'email' | 'password';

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
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Validación por campo (registro)
  const [touched, setTouched] = useState<Partial<Record<RegisterField, boolean>>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);

  // Autocompletado de dominio de correo después de '@'
  const [emailDropdownOpen, setEmailDropdownOpen] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(0);
  const emailBoxRef = useRef<HTMLDivElement | null>(null);

  const emailDomainSuggestions = useMemo(() => {
    const trimmed = email.trim();
    const atIdx = trimmed.indexOf('@');
    if (atIdx <= 0) return [];
    const localPart = trimmed.slice(0, atIdx);
    if (!localPart || /\s/.test(localPart)) return [];
    const domainTyped = trimmed.slice(atIdx + 1).toLowerCase();
    const filtered = POPULAR_EMAIL_DOMAINS.filter(
      (d) => d.startsWith(domainTyped) && d !== domainTyped
    );
    return filtered.map((d) => `${localPart}@${d}`);
  }, [email]);

  const nameValidation = useMemo(() => validateFullName(name), [name]);
  const phoneValidation = useMemo(
    () => validatePhoneNumber(phone, { required: false }),
    [phone]
  );
  const emailValidation = useMemo(() => validateEmailAddress(email), [email]);
  const passwordValidation = useMemo(() => evaluatePasswordPolicy(password), [password]);

  const fieldErrors = useMemo(() => {
    if (tab !== 'register') return {} as Partial<Record<RegisterField, string>>;
    return {
      name:
        (touched.name || submitAttempted) && !nameValidation.ok
          ? nameValidation.error
          : undefined,
      phone:
        (touched.phone || submitAttempted) && !phoneValidation.ok
          ? phoneValidation.error
          : undefined,
      email:
        (touched.email || submitAttempted) && !emailValidation.ok
          ? emailValidation.error
          : undefined,
      password:
        (touched.password || submitAttempted) && !passwordValidation.ok
          ? passwordValidation.error
          : undefined,
    };
  }, [
    tab,
    touched,
    submitAttempted,
    nameValidation,
    phoneValidation,
    emailValidation,
    passwordValidation,
  ]);

  const registerHasErrors =
    tab === 'register' &&
    (!nameValidation.ok || !phoneValidation.ok || !emailValidation.ok || !passwordValidation.ok);

  const applyEmailSuggestion = (suggested: string) => {
    setEmail(suggested);
    setEmailDropdownOpen(false);
    setActiveSuggestionIdx(0);
    setTouched((prev) => ({ ...prev, email: true }));
  };

  const handleEmailKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!emailDropdownOpen || emailDomainSuggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestionIdx((idx) => (idx + 1) % emailDomainSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestionIdx(
        (idx) => (idx - 1 + emailDomainSuggestions.length) % emailDomainSuggestions.length
      );
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      const selected = emailDomainSuggestions[activeSuggestionIdx];
      if (selected) {
        if (e.key === 'Enter') e.preventDefault();
        applyEmailSuggestion(selected);
      }
    } else if (e.key === 'Escape') {
      setEmailDropdownOpen(false);
    }
  };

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

    if (tab === 'register') {
      setSubmitAttempted(true);
      setTouched({ name: true, phone: true, email: true, password: true });
      if (registerHasErrors) {
        return;
      }
    }

    const cleanEmail = normalizeEmail(email);
    setAuthLoading(true);
    try {
      if (tab === 'login') {
        const res = await apiFetch<{ token: string; customer: PublicCustomer }>(
          '/storefront/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email: cleanEmail, password }),
          }
        );
        setSession(res.token, res.customer);
        navigate(redirectTo, { replace: true });
      } else {
        const res = await apiFetch<{ token: string; customer: PublicCustomer }>(
          '/storefront/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({
              name: nameValidation.normalized ?? name.trim(),
              phone: phoneValidation.normalized ?? '',
              email: cleanEmail,
              password,
            }),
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

          <form onSubmit={handleAuthSubmit} noValidate={tab === 'register'} className="space-y-4">
            {tab === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="reg-name"
                    className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                  >
                    Nombre completo *
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
                    placeholder="Ej. Sofía Ramírez"
                    aria-invalid={Boolean(fieldErrors.name)}
                    className={fieldErrors.name ? INPUT_ERROR_CLASS : INPUT_CLASS}
                  />
                  {fieldErrors.name && (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reg-phone"
                    className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                  >
                    Teléfono / WhatsApp <span className="font-normal text-neutral-400">(10 dígitos)</span>
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    autoComplete="tel-national"
                    value={phone}
                    onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                    onPaste={(e) => {
                      e.preventDefault();
                      const pasted = e.clipboardData.getData('text');
                      setPhone(sanitizePhoneInput(pasted));
                    }}
                    onBlur={() => setTouched((prev) => ({ ...prev, phone: true }))}
                    placeholder="3312345678"
                    aria-invalid={Boolean(fieldErrors.phone)}
                    className={fieldErrors.phone ? INPUT_ERROR_CLASS : INPUT_CLASS}
                  />
                  {fieldErrors.phone && (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>
              </>
            )}

            <div ref={emailBoxRef} className="relative">
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Correo electrónico *
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  const next = e.target.value;
                  setEmail(next);
                  setActiveSuggestionIdx(0);
                  setEmailDropdownOpen(next.includes('@'));
                }}
                onFocus={() => {
                  if (email.includes('@')) setEmailDropdownOpen(true);
                }}
                onBlur={() => {
                  // Delay breve para permitir clic en una sugerencia del dropdown
                  window.setTimeout(() => setEmailDropdownOpen(false), 120);
                  setTouched((prev) => ({ ...prev, email: true }));
                }}
                onKeyDown={handleEmailKeyDown}
                placeholder="tu@correo.com"
                aria-invalid={Boolean(fieldErrors.email)}
                className={fieldErrors.email ? INPUT_ERROR_CLASS : INPUT_CLASS}
              />

              {/* Menú desplegable de autocompletado de dominio después de '@' */}
              {emailDropdownOpen && emailDomainSuggestions.length > 0 && (
                <ul
                  role="listbox"
                  aria-label="Sugerencias de dominio de correo"
                  className="absolute right-0 left-0 z-30 mt-1 overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 text-xs shadow-lg dark:border-white/15 dark:bg-neutral-900"
                >
                  {emailDomainSuggestions.map((suggestion, idx) => (
                    <li key={suggestion}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={idx === activeSuggestionIdx}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applyEmailSuggestion(suggestion);
                        }}
                        onMouseEnter={() => setActiveSuggestionIdx(idx)}
                        className={`flex w-full items-center px-3.5 py-2 text-left transition ${
                          idx === activeSuggestionIdx
                            ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                            : 'text-neutral-700 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-white/10'
                        }`}
                      >
                        {suggestion}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {fieldErrors.email && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{fieldErrors.email}</p>
              )}

              {tab === 'register' && emailValidation.ok && emailValidation.suggestion && (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                  ¿Quisiste decir{' '}
                  <button
                    type="button"
                    onClick={() => applyEmailSuggestion(emailValidation.suggestion!)}
                    className="font-semibold underline hover:opacity-80"
                  >
                    {emailValidation.suggestion}
                  </button>
                  ?
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Contraseña *
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={tab === 'register' ? 8 : undefined}
                  autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                  placeholder={
                    tab === 'register'
                      ? 'Mín. 8 caracteres, mayúscula, número y símbolo'
                      : 'Ingresa tu contraseña'
                  }
                  aria-invalid={Boolean(fieldErrors.password)}
                  className={`${fieldErrors.password ? INPUT_ERROR_CLASS : INPUT_CLASS} pr-16`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-xs font-medium text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                >
                  {showPassword ? 'Ocultar' : 'Ver'}
                </button>
              </div>

              {fieldErrors.password && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {fieldErrors.password}
                </p>
              )}

              {tab === 'register' && (
                <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  {[
                    { ok: passwordValidation.checks.minLength, label: 'Mínimo 8 caracteres' },
                    { ok: passwordValidation.checks.hasUppercase, label: 'Una mayúscula (A-Z)' },
                    { ok: passwordValidation.checks.hasLowercase, label: 'Una minúscula (a-z)' },
                    { ok: passwordValidation.checks.hasNumber, label: 'Un número (0-9)' },
                    { ok: passwordValidation.checks.hasSpecial, label: 'Un símbolo (!@#$%)' },
                  ].map((req) => (
                    <li
                      key={req.label}
                      className={`flex items-center gap-1.5 ${
                        req.ok
                          ? 'font-medium text-emerald-600 dark:text-emerald-400'
                          : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      <span aria-hidden="true">{req.ok ? '✓' : '○'}</span>
                      <span>{req.label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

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
              disabled={authLoading || (tab === 'register' && submitAttempted && registerHasErrors)}
              style={{ backgroundColor: primary }}
              className="w-full rounded-full py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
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
