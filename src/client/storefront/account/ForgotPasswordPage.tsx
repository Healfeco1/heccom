import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../core/apiClient';
import { useTenant } from '../../core/store';

export function ForgotPasswordPage() {
  const { tenant } = useTenant();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);

  const primary = tenant?.branding.primaryColor ?? '#111827';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setDevResetUrl(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; devResetUrl?: string }>(
        '/storefront/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email }),
        }
      );
      setMessage(res.message);
      if (res.devResetUrl) setDevResetUrl(res.devResetUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo procesar la solicitud');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-md py-6">
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-neutral-900">
        <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
          Restablecer contraseña
        </h1>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          Ingresa tu correo registrado y te enviaremos un enlace temporal para crear una nueva
          contraseña.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        {message && (
          <div
            role="status"
            className="mt-4 space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <p>{message}</p>
            {devResetUrl && (
              <p className="border-t border-emerald-200/80 pt-2 dark:border-emerald-500/20">
                <strong>Modo desarrollo:</strong>{' '}
                <a href={devResetUrl} className="font-semibold text-blue-600 underline dark:text-blue-400">
                  Abrir enlace de restablecimiento →
                </a>
              </p>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Correo electrónico *
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com"
              className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            style={{ backgroundColor: primary }}
            className="w-full rounded-full py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
          >
            {loading ? 'Enviando...' : 'Enviar enlace de restablecimiento'}
          </button>
        </form>

        <div className="mt-4 text-center">
          <Link to="/login" className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
            ← Volver a Iniciar sesión
          </Link>
        </div>
      </div>
    </section>
  );
}

export default ForgotPasswordPage;
