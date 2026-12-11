import { useEffect, useState, type FormEvent } from 'react';
import type { PromoBanner, Tenant, TenantSettings } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface EditableBanner {
  id: string;
  text: string;
  url: string;
  active: boolean;
}

interface SettingsResponse {
  tenant: Tenant | null;
  settings: TenantSettings | null;
}

export function AdminBannersPage() {
  const { tenantSlug } = useAdminTenant();

  const [banners, setBanners] = useState<EditableBanner[]>([]);
  const [primaryColor, setPrimaryColor] = useState('#111827');
  const [previewIdx, setPreviewIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setToast(null);

    apiFetch<SettingsResponse>('/admin/tenant/settings', {
      headers: { 'x-tenant-slug': tenantSlug },
      signal: controller.signal,
    })
      .then(({ settings }) => {
        if (settings) {
          setPrimaryColor(settings.branding?.primaryColor ?? '#111827');
          const list = (settings.promo_banners ?? []).map((b: PromoBanner, idx: number) => ({
            id: b.id ?? `banner-${idx + 1}`,
            text: b.text ?? '',
            url: b.url ?? b.link ?? '',
            active: b.active !== false,
          }));
          setBanners(list);
          setPreviewIdx(0);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los anuncios');
        setLoading(false);
      });

    return () => controller.abort();
  }, [tenantSlug]);

  const activeBanners = banners.filter((b) => b.active && b.text.trim());
  const safePreviewIdx = activeBanners.length > 0 ? previewIdx % activeBanners.length : 0;

  const addBanner = () => {
    setBanners((prev) => [
      ...prev,
      {
        id: `banner-${Date.now()}`,
        text: '',
        url: '',
        active: true,
      },
    ]);
  };

  const moveBanner = (index: number, delta: -1 | 1) => {
    setBanners((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setToast(null);

    try {
      const payloadBanners = banners
        .filter((b) => b.text.trim())
        .map((b) => ({
          id: b.id,
          text: b.text.trim(),
          url: b.url.trim() || undefined,
          link: b.url.trim() || undefined,
          active: b.active,
        }));

      await apiFetch('/admin/tenant/settings', {
        method: 'PUT',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify({ promo_banners: payloadBanners }),
      });

      setToast('Banners guardados. El Storefront ya refleja los anuncios activos.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar los anuncios');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="py-6 text-sm text-neutral-500 dark:text-neutral-400">
        Cargando Banners / Content Slots...
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Banners / Content Slots
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Administra los anuncios rotativos de la barra superior del Storefront. Solo se muestran
            los marcados como activos.
          </p>
        </div>

        <button
          type="button"
          onClick={addBanner}
          className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          + Agregar anuncio
        </button>
      </div>

      {/* Vista previa en vivo */}
      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        <div className="border-b border-neutral-200 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:text-neutral-400">
          Vista previa en vivo ({activeBanners.length} activo{activeBanners.length === 1 ? '' : 's'})
        </div>
        {activeBanners.length > 0 ? (
          <div className="px-4 py-2.5 text-white" style={{ backgroundColor: primaryColor }}>
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 text-xs font-medium sm:text-sm">
              <button
                type="button"
                disabled={activeBanners.length <= 1}
                onClick={() =>
                  setPreviewIdx((i) => (i - 1 + activeBanners.length) % activeBanners.length)
                }
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/15 disabled:opacity-30"
              >
                ‹
              </button>
              <span className="truncate text-center">
                {activeBanners[safePreviewIdx]?.text}
                {activeBanners[safePreviewIdx]?.url && (
                  <span className="ml-2 text-[11px] opacity-75">
                    ({activeBanners[safePreviewIdx].url})
                  </span>
                )}
              </span>
              <button
                type="button"
                disabled={activeBanners.length <= 1}
                onClick={() => setPreviewIdx((i) => (i + 1) % activeBanners.length)}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/15 disabled:opacity-30"
              >
                ›
              </button>
            </div>
          </div>
        ) : (
          <div className="px-4 py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
            No hay anuncios activos — la barra promocional se ocultará automáticamente en el
            Storefront.
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/60 dark:text-emerald-200"
        >
          ✓ {toast}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
          {banners.length === 0 ? (
            <p className="py-4 text-center text-sm text-neutral-500 dark:text-neutral-400">
              Aún no hay anuncios configurados. Haz clic en “+ Agregar anuncio”.
            </p>
          ) : (
            banners.map((banner, idx) => (
              <div
                key={banner.id}
                className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-white/10 dark:bg-neutral-800/40 lg:flex-row lg:items-center"
              >
                <div className="grid flex-1 gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    value={banner.text}
                    onChange={(e) =>
                      setBanners((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, text: e.target.value } : row))
                      )
                    }
                    placeholder="Ej. 🚚 Envío gratis desde $699"
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={banner.url}
                    onChange={(e) =>
                      setBanners((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, url: e.target.value } : row))
                      )
                    }
                    placeholder="URL opcional (ej. /?onSale=true)"
                    className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 lg:justify-end">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={banner.active}
                      onChange={(e) =>
                        setBanners((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, active: e.target.checked } : row
                          )
                        )
                      }
                      className="h-4 w-4 rounded border-neutral-300"
                    />
                    <span>Activo</span>
                  </label>

                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveBanner(idx, -1)}
                      title="Subir"
                      className="rounded border border-neutral-300 bg-white px-2 py-1 text-xs disabled:opacity-30 dark:border-white/15 dark:bg-neutral-800"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === banners.length - 1}
                      onClick={() => moveBanner(idx, 1)}
                      title="Bajar"
                      className="rounded border border-neutral-300 bg-white px-2 py-1 text-xs disabled:opacity-30 dark:border-white/15 dark:bg-neutral-800"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => setBanners((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded px-2 py-1 text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </section>
  );
}

export default AdminBannersPage;
