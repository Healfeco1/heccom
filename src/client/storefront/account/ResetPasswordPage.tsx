import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../../core/apiClient';
import { useTenant } from '../../core/store';

export function ResetPasswordPage() {
  const { tenant } = useTenant();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') ?? '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const primary = tenant?.branding.primaryColor ?? '#111827';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('El enlace no contiene un token válido.');
      return;
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setLoading(true);
    try {
      await apiFetch('/storefront/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
      window.setTimeout(() => navigate('/login', { replace: true }), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la contraseña');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-md py-6">
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-neutral-900">
        <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
          Crear nueva contraseña
        </h1>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          Elige una nueva contraseña segura para tu cuenta.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        {done ? (
          <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
            ✓ Contraseña actualizada correctamente. Redirigiendo a Iniciar sesión...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Nueva contraseña *
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
              />
            </label>

            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Confirmar contraseña *
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repite tu contraseña"
                className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              style={{ backgroundColor: primary }}
              className="w-full rounded-full py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {loading ? 'Guardando...' : 'Guardar nueva contraseña'}
            </button>
          </form>
        )}

        <div className="mt-4 text-center">
          <Link to="/login" className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
            Ir a Iniciar sesión
          </Link>
        </div>
      </div>
    </section>
  );
}

export default ResetPasswordPage;
