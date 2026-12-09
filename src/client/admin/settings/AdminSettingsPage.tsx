import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_STOREFRONT_FEATURES,
  type StorefrontFeatures,
  type Tenant,
  type TenantSettings,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';

interface AdminSettingsResponse {
  tenant: Tenant | null;
  settings: TenantSettings | null;
}

const FEATURE_TOGGLES: Array<{
  key: keyof StorefrontFeatures;
  label: string;
  description: string;
}> = [
  {
    key: 'show_promo_banner',
    label: 'Banner superior (Announcement Bar)',
    description: 'Muestra el carrusel de anuncios promocionales en la parte superior del header.',
  },
  {
    key: 'show_related_products',
    label: 'Te podría interesar',
    description: 'Carrusel de productos de la misma categoría y precio similar en el PDP.',
  },
  {
    key: 'show_recently_viewed',
    label: 'Recientemente vistos',
    description: 'Carrusel con los últimos 8 productos visitados por el cliente (localStorage).',
  },
  {
    key: 'show_bought_together',
    label: 'Comprados juntos / Combos',
    description: 'Carrusel de productos complementarios o co-ocurrencia en órdenes en el PDP.',
  },
  {
    key: 'show_reviews',
    label: 'Opiniones de clientes',
    description: 'Sección de calificaciones y reseñas en el catálogo (PLP) y en el PDP.',
  },
];

export function AdminSettingsPage() {
  const [tenantName, setTenantName] = useState<string>('');
  const [features, setFeatures] = useState<StorefrontFeatures>({
    ...DEFAULT_STOREFRONT_FEATURES,
  });
  const [minOrderQty, setMinOrderQty] = useState<number>(1);
  const [maxOrderQty, setMaxOrderQty] = useState<number>(10);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    apiFetch<AdminSettingsResponse>('/admin/settings', { signal: controller.signal })
      .then(({ tenant, settings }) => {
        if (tenant) setTenantName(tenant.name);
        if (settings) {
          setFeatures({
            ...DEFAULT_STOREFRONT_FEATURES,
            ...(settings.storefront_features ?? {}),
          });
          setMinOrderQty(settings.min_order_qty ?? 1);
          setMaxOrderQty(settings.max_order_qty ?? 10);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudieron cargar las preferencias');
        setLoading(false);
      });

    return () => controller.abort();
  }, []);

  const toggleFeature = (key: keyof StorefrontFeatures) => {
    setSavedMessage(null);
    setFeatures((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSavedMessage(null);

    if (minOrderQty < 1 || maxOrderQty < minOrderQty) {
      setError('La cantidad máxima debe ser mayor o igual a la cantidad mínima (≥ 1).');
      return;
    }

    setSaving(true);
    try {
      const { settings } = await apiFetch<AdminSettingsResponse>('/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          storefront_features: features,
          min_order_qty: minOrderQty,
          max_order_qty: maxOrderQty,
        }),
      });
      if (settings) {
        setFeatures({
          ...DEFAULT_STOREFRONT_FEATURES,
          ...(settings.storefront_features ?? {}),
        });
        setMinOrderQty(settings.min_order_qty ?? 1);
        setMaxOrderQty(settings.max_order_qty ?? 10);
      }
      setSavedMessage('Preferencias guardadas. El Storefront ya refleja estos cambios.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar los cambios');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="py-8 text-sm text-slate-500">Cargando Site Preferences...</section>
    );
  }

  return (
    <section className="max-w-3xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Site Preferences → Storefront {tenantName ? `· ${tenantName}` : ''}
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Preferencias del Storefront</h1>
        <p className="mt-1 text-sm text-slate-600">
          Activa o desactiva módulos visibles en tu tienda y configura los límites de cantidad por
          producto en tiempo real.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {savedMessage && (
        <div
          role="status"
          className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm font-medium text-green-800"
        >
          {savedMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Módulos y funcionalidades visibles */}
        <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          <div className="px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Secciones y funcionalidades activas
            </h2>
          </div>

          {FEATURE_TOGGLES.map((item) => {
            const enabled = features[item.key];
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 px-5 py-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                  <p className="text-xs text-slate-500">{item.description}</p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={item.label}
                  onClick={() => toggleFeature(item.key)}
                  className={`relative inline-flex h-6 w-11 flex-none cursor-pointer items-center rounded-full transition-colors ${
                    enabled ? 'bg-slate-900' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>

        {/* Límites de cantidad por producto */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Límites de cantidad por producto
            </h2>
            <p className="text-xs text-slate-500">
              Aplican en el selector de cantidad del PDP, el carrito y la validación del backend
              (siempre respetando el stock ATS disponible).
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Cantidad mínima (`min_order_qty`)</span>
              <input
                type="number"
                min={1}
                max={99}
                required
                value={minOrderQty}
                onChange={(e) => {
                  setSavedMessage(null);
                  setMinOrderQty(Math.max(1, Number.parseInt(e.target.value, 10) || 1));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-slate-700">Cantidad máxima (`max_order_qty`)</span>
              <input
                type="number"
                min={minOrderQty}
                max={999}
                required
                value={maxOrderQty}
                onChange={(e) => {
                  setSavedMessage(null);
                  setMaxOrderQty(Math.max(minOrderQty, Number.parseInt(e.target.value, 10) || 1));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar preferencias'}
          </button>
        </div>
      </form>
    </section>
  );
}

export default AdminSettingsPage;
