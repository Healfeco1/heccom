import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  DEFAULT_STOREFRONT_FEATURES,
  type StorefrontFeatures,
  type Tenant,
  type TenantBrandMode,
  type TenantSettings,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminAuth } from '../auth/AdminAuthContext';
import { CustomAttributesSection } from '../components/CustomAttributesSection';
import { MediaBrowserPanel } from '../content/MediaBrowserPanel';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface AdminSettingsResponse {
  tenant: Tenant | null;
  settings: TenantSettings | null;
}

type PreferencesTab = 'branding' | 'footer' | 'checkout' | 'analytics' | 'security';

const TABS: Array<{ id: PreferencesTab; label: string; subtitle: string; adminOnly?: boolean }> = [
  { id: 'branding', label: 'Identidad y Branding', subtitle: 'Logo, color y banners' },
  { id: 'footer', label: 'Footer y Contacto', subtitle: 'Horarios, WhatsApp y redes' },
  { id: 'checkout', label: 'Compra y Checkout', subtitle: 'Límites, envíos y pagos' },
  { id: 'analytics', label: 'Analítica y Píxeles', subtitle: 'Meta Pixel y GA4', adminOnly: true },
  { id: 'security', label: 'Seguridad', subtitle: 'Sesión e inactividad BM', adminOnly: true },
];

const SESSION_TIMEOUT_PRESETS: Array<{ label: string; minutes: number }> = [
  { label: '30 min', minutes: 30 },
  { label: '1 hora', minutes: 60 },
  { label: '4 horas (recomendado)', minutes: 240 },
  { label: '8 horas', minutes: 480 },
  { label: '24 horas', minutes: 1440 },
];

const FEATURE_TOGGLES: Array<{
  key: keyof StorefrontFeatures;
  label: string;
  description: string;
}> = [
  {
    key: 'show_promo_banner',
    label: 'Banner superior (Announcement Bar)',
    description: 'Carrusel de anuncios promocionales arriba del header.',
  },
  {
    key: 'show_related_products',
    label: 'Te podría interesar',
    description: 'Recomendaciones de la misma categoría y rango de precio en el PDP.',
  },
  {
    key: 'show_recently_viewed',
    label: 'Recientemente vistos',
    description: 'Historial local de los últimos 8 productos visitados en el PDP.',
  },
  {
    key: 'show_bought_together',
    label: 'Comprados juntos / Combos',
    description: 'Productos complementarios o co-ocurrencia en órdenes en el PDP.',
  },
  {
    key: 'show_reviews',
    label: 'Opiniones de clientes',
    description: 'Calificaciones y reseñas visibles en el catálogo y en el PDP.',
  },
];

const INPUT_CLASS =
  'mt-1.5 w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500';

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 flex-none cursor-pointer items-center rounded-full transition-colors ${
        checked ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-neutral-300 dark:bg-neutral-700'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function AdminSettingsPage() {
  const { tenantSlug } = useAdminTenant();
  const { adminUser } = useAdminAuth();
  const canManageSecurity =
    adminUser?.role === 'super_admin' || adminUser?.role === 'store_admin';
  const [activeTab, setActiveTab] = useState<PreferencesTab>('branding');
  const [bmSessionTimeoutMinutes, setBmSessionTimeoutMinutes] = useState<number>(240);
  const [metaPixelId, setMetaPixelId] = useState('');
  const [ga4MeasurementId, setGa4MeasurementId] = useState('');

  // 1. Identidad y Branding
  const [tenantName, setTenantName] = useState('');
  const [brandMode, setBrandMode] = useState<TenantBrandMode>('logo');
  const [logoUrl, setLogoUrl] = useState('');
  const [faviconUrl, setFaviconUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#111827');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [tagline, setTagline] = useState('');
  const [advisorBio, setAdvisorBio] = useState('');
  const [distributorDisclaimer, setDistributorDisclaimer] = useState('');
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [features, setFeatures] = useState<StorefrontFeatures>({
    ...DEFAULT_STOREFRONT_FEATURES,
  });
  const [customAttributes, setCustomAttributes] = useState<Record<string, unknown>>({});

  // 2. Footer y Contacto
  const [businessHoursText, setBusinessHoursText] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [tiktokUrl, setTiktokUrl] = useState('');

  // 3. Reglas de Compra y Checkout
  const [minOrderQty, setMinOrderQty] = useState(1);
  const [maxOrderQty, setMaxOrderQty] = useState(10);
  const [freeShippingMinMxn, setFreeShippingMinMxn] = useState('');
  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [pickupEnabled, setPickupEnabled] = useState(true);
  const [bankTransferEnabled, setBankTransferEnabled] = useState(true);
  const [cashOnDeliveryEnabled, setCashOnDeliveryEnabled] = useState(true);
  const [payInStoreEnabled, setPayInStoreEnabled] = useState(true);
  const [bankName, setBankName] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [clabe, setClabe] = useState('');
  const [bankInstructions, setBankInstructions] = useState('');

  // Estado UI
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const hydrateFromResponse = ({ tenant, settings }: AdminSettingsResponse) => {
    if (tenant) {
      setTenantName(tenant.name ?? '');
      if (
        typeof tenant.bm_session_timeout_minutes === 'number' &&
        Number.isFinite(tenant.bm_session_timeout_minutes)
      ) {
        setBmSessionTimeoutMinutes(tenant.bm_session_timeout_minutes);
      } else {
        setBmSessionTimeoutMinutes(240);
      }
    }
    if (!settings) return;

    setBrandMode(settings.branding?.brandMode === 'personal' ? 'personal' : 'logo');
    setLogoUrl(settings.branding?.logoPath ?? '');
    setFaviconUrl(settings.favicon_url ?? settings.branding?.faviconPath ?? '');
    setPrimaryColor(settings.branding?.primaryColor ?? '#111827');
    setAvatarUrl(settings.branding?.avatarUrl ?? '');
    setDisplayName(settings.branding?.displayName ?? '');
    setTagline(settings.branding?.tagline ?? '');
    setAdvisorBio(settings.branding?.advisorBio ?? '');
    setDistributorDisclaimer(settings.branding?.distributorDisclaimer ?? '');
    setCustomAttributes(settings.custom_attributes ?? {});

    setFeatures({
      ...DEFAULT_STOREFRONT_FEATURES,
      ...(settings.storefront_features ?? {}),
    });

    setBusinessHoursText((settings.footer_config?.business_hours ?? []).join('\n'));
    setContactEmail(settings.footer_config?.contact_email ?? '');
    setWhatsappPhone(settings.whatsapp_phone ?? '');
    setFacebookUrl(settings.footer_config?.social_links?.facebook ?? '');
    setInstagramUrl(settings.footer_config?.social_links?.instagram ?? '');
    setTiktokUrl(settings.footer_config?.social_links?.tiktok ?? '');

    setMinOrderQty(settings.min_order_qty ?? 1);
    setMaxOrderQty(settings.max_order_qty ?? 10);
    setFreeShippingMinMxn(
      settings.free_shipping_min_cents !== null && settings.free_shipping_min_cents !== undefined
        ? String(Math.round(settings.free_shipping_min_cents / 100))
        : ''
    );

    setDeliveryEnabled(settings.delivery_enabled ?? true);
    setPickupEnabled(settings.pickup_enabled ?? true);
    setBankTransferEnabled(settings.payment_methods?.bank_transfer ?? true);
    setCashOnDeliveryEnabled(settings.payment_methods?.cash_on_delivery ?? true);
    setPayInStoreEnabled(settings.payment_methods?.pay_in_store ?? true);

    setBankName(settings.bank_details?.bankName ?? '');
    setAccountHolder(settings.bank_details?.accountHolder ?? '');
    setClabe(settings.bank_details?.clabe ?? '');
    setBankInstructions(settings.bank_details?.instructions ?? '');

    const rawAnalytics = (settings.custom_attributes as Record<string, unknown> | undefined)
      ?.analytics as { meta_pixel_id?: string | null; ga4_measurement_id?: string | null } | undefined;
    setMetaPixelId(rawAnalytics?.meta_pixel_id ?? '');
    setGa4MeasurementId(rawAnalytics?.ga4_measurement_id ?? '');
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setToastMessage(null);

    apiFetch<AdminSettingsResponse>('/admin/tenant/settings', {
      signal: controller.signal,
      headers: { 'x-tenant-slug': tenantSlug },
    })
      .then((data) => {
        hydrateFromResponse(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudieron cargar las preferencias');
        setLoading(false);
      });

    return () => controller.abort();
  }, [tenantSlug]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setToastMessage(null);

    if (minOrderQty < 1 || maxOrderQty < minOrderQty) {
      setError('La cantidad máxima debe ser mayor o igual a la cantidad mínima (≥ 1).');
      setActiveTab('checkout');
      return;
    }

    if (!deliveryEnabled && !pickupEnabled) {
      setError('Debes dejar activo al menos un método de entrega (Envío o Recoger en tienda).');
      setActiveTab('checkout');
      return;
    }

    const parsedFreeShipping =
      freeShippingMinMxn.trim() === ''
        ? null
        : Math.max(0, Math.round(Number(freeShippingMinMxn) * 100));

    if (parsedFreeShipping !== null && Number.isNaN(parsedFreeShipping)) {
      setError('El monto mínimo para envío gratis debe ser un número válido.');
      setActiveTab('checkout');
      return;
    }

    const businessHours = businessHoursText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      const updated = await apiFetch<AdminSettingsResponse>('/admin/tenant/settings', {
        method: 'PUT',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify({
          tenant_name: tenantName.trim(),
          ...(canManageSecurity
            ? {
                bm_session_timeout_minutes: bmSessionTimeoutMinutes,
                analytics: {
                  meta_pixel_id: metaPixelId.trim() || null,
                  ga4_measurement_id: ga4MeasurementId.trim().toUpperCase() || null,
                },
              }
            : {}),
          branding: {
            brandMode,
            logoPath: logoUrl.trim() || null,
            faviconPath: faviconUrl.trim() || null,
            primaryColor: primaryColor.trim(),
            avatarUrl: avatarUrl.trim() || null,
            displayName: displayName.trim() || null,
            tagline: tagline.trim() || null,
            advisorBio: advisorBio.trim() || null,
            distributorDisclaimer: distributorDisclaimer.trim() || null,
          },
          favicon_url: faviconUrl.trim() || null,
          storefront_features: features,
          custom_attributes: customAttributes,
          footer_config: {
            contact_email: contactEmail.trim() || null,
            business_hours: businessHours,
            social_links: {
              facebook: facebookUrl.trim() || undefined,
              instagram: instagramUrl.trim() || undefined,
              tiktok: tiktokUrl.trim() || undefined,
            },
          },
          whatsapp_phone: whatsappPhone.trim() || null,
          min_order_qty: minOrderQty,
          max_order_qty: maxOrderQty,
          free_shipping_min_cents: parsedFreeShipping,
          delivery_enabled: deliveryEnabled,
          pickup_enabled: pickupEnabled,
          payment_methods: {
            bank_transfer: bankTransferEnabled,
            cash_on_delivery: cashOnDeliveryEnabled,
            pay_in_store: payInStoreEnabled,
          },
          bank_details: {
            bankName: bankName.trim(),
            accountHolder: accountHolder.trim(),
            clabe: clabe.trim(),
            instructions: bankInstructions.trim(),
          },
        }),
      });

      hydrateFromResponse(updated);
      setToastMessage('Cambios guardados. Tu Storefront ya refleja la nueva configuración.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar los cambios');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="space-y-4 py-4">
        <div className="h-7 w-64 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
        <div className="h-12 w-full animate-pulse rounded-xl bg-neutral-200 dark:bg-neutral-800" />
        <div className="h-72 w-full animate-pulse rounded-2xl bg-neutral-200 dark:bg-neutral-800" />
      </section>
    );
  }

  return (
    <section className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            Site Preferences
          </p>
          <h1 className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Preferencias del Sitio
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Personaliza la identidad visual, contacto, reglas de compra y métodos de pago en tiempo
            real.
          </p>
        </div>

        <button
          type="submit"
          form="site-preferences-form"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {saving ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              <span>Guardando...</span>
            </>
          ) : (
            <span>Guardar cambios</span>
          )}
        </button>
      </div>

      {/* Alertas / Toast */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {toastMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/60 dark:text-emerald-200"
        >
          <span>✓ {toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-xs underline opacity-80 hover:opacity-100"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Tabs de navegación */}
      <div
        role="tablist"
        aria-label="Secciones de Site Preferences"
        className={`grid grid-cols-1 gap-2 rounded-2xl border border-neutral-200 bg-white p-1.5 dark:border-white/10 dark:bg-neutral-900 ${
          canManageSecurity ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
        }`}
      >
        {TABS.filter((tab) => !tab.adminOnly || canManageSecurity).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl px-4 py-2.5 text-left transition-colors ${
                isActive
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                  : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-white/10'
              }`}
            >
              <p className="text-sm font-semibold">{tab.label}</p>
              <p
                className={`text-xs ${
                  isActive
                    ? 'text-neutral-300 dark:text-neutral-600'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                {tab.subtitle}
              </p>
            </button>
          );
        })}
      </div>

      <form id="site-preferences-form" onSubmit={handleSubmit} className="space-y-6">
        {/* TAB 1: IDENTIDAD Y BRANDING */}
        {activeTab === 'branding' && (
          <div className="space-y-6">
            <div className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900 sm:p-6">
              <div>
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                  Identidad y Branding
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Estos valores se reflejan en el header, título de pestaña, botones y barra
                  promocional del Storefront.
                </p>
              </div>

              {/* Selector de Modo de Identidad */}
              <div className="space-y-2">
                <span className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Modo de identidad en el Storefront
                </span>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setBrandMode('logo')}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      brandMode === 'logo'
                        ? 'border-blue-600 bg-blue-50/60 dark:border-blue-400 dark:bg-blue-950/30'
                        : 'border-neutral-200 bg-white hover:border-neutral-300 dark:border-white/10 dark:bg-neutral-800/40'
                    }`}
                  >
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Logo tradicional
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Muestra el logotipo de tu marca en el encabezado de la tienda.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBrandMode('personal')}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      brandMode === 'personal'
                        ? 'border-blue-600 bg-blue-50/60 dark:border-blue-400 dark:bg-blue-950/30'
                        : 'border-neutral-200 bg-white hover:border-neutral-300 dark:border-white/10 dark:bg-neutral-800/40'
                    }`}
                  >
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Marca Personal / Distribuidor Independiente
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Ideal si vendes productos de terceros: muestra tu foto, nombre y asesoría
                      directa.
                    </p>
                  </button>
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    Nombre de la tienda
                  </span>
                  <input
                    type="text"
                    required
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    placeholder="Ej. Fitness Queen MX"
                    className={INPUT_CLASS}
                  />
                </label>

                <div className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    Color primario (Hex)
                  </span>
                  <div className="mt-1.5 flex items-center gap-2.5">
                    <input
                      type="color"
                      aria-label="Selector visual de color primario"
                      value={/^#[0-9a-fA-F]{6}$/.test(primaryColor) ? primaryColor : '#111827'}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="h-10 w-12 cursor-pointer rounded-lg border border-neutral-300 bg-transparent p-1 dark:border-white/15"
                    />
                    <input
                      type="text"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      placeholder="#EC4899"
                      className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2 font-mono text-sm text-neutral-900 focus:border-neutral-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                  </div>
                </div>

                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    URL de Logo
                  </span>
                  <input
                    type="text"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="/demo/fitnessqueenmx/logo.png o https://..."
                    className={INPUT_CLASS}
                  />
                  {logoUrl && (
                    <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 dark:border-white/10 dark:bg-neutral-800/70">
                      <img
                        src={logoUrl}
                        alt="Vista previa logo"
                        className="h-7 w-auto max-w-[140px] object-contain"
                      />
                    </div>
                  )}
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    URL de Favicon
                  </span>
                  <input
                    type="text"
                    value={faviconUrl}
                    onChange={(e) => setFaviconUrl(e.target.value)}
                    placeholder="/demo/fitnessqueenmx/logo.png o https://..."
                    className={INPUT_CLASS}
                  />
                  {faviconUrl && (
                    <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 dark:border-white/10 dark:bg-neutral-800/70">
                      <img
                        src={faviconUrl}
                        alt="Vista previa favicon"
                        className="h-6 w-6 rounded object-contain"
                      />
                      <span className="text-xs text-neutral-500 dark:text-neutral-400">
                        Vista previa 24×24
                      </span>
                    </div>
                  )}
                </label>
              </div>

              {/* Configuración de Marca Personal / Distribuidor Independiente */}
              <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-white/10 dark:bg-neutral-800/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Marca Personal / Distribuidor Independiente
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {brandMode === 'personal'
                        ? 'Activo: el header mostrará tu foto circular, nombre y subtítulo; el PDP mostrará tu tarjeta de asesoría.'
                        : 'Opcional: activa el modo "Marca Personal" arriba para mostrar tu perfil en el header y PDP.'}
                    </p>
                  </div>

                  {/* Vista previa compacta del header */}
                  {brandMode === 'personal' && (
                    <div className="inline-flex items-center gap-2.5 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 dark:border-white/10 dark:bg-neutral-900">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={displayName || tenantName}
                          className="h-9 w-9 rounded-full object-cover ring-1 ring-neutral-200 dark:ring-white/15"
                        />
                      ) : (
                        <span
                          className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: primaryColor }}
                        >
                          {(displayName || tenantName || 'M').slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div className="leading-tight">
                        <p className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
                          {displayName || tenantName || 'Tu Nombre'}
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {tagline || 'Distribuidor Independiente'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="block text-sm">
                    <span className="font-medium text-neutral-700 dark:text-neutral-300">
                      Foto de perfil (Avatar)
                    </span>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        type="text"
                        value={avatarUrl}
                        onChange={(e) => setAvatarUrl(e.target.value)}
                        placeholder="/uploads/.../avatar.jpg"
                        className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                      />
                      <button
                        type="button"
                        onClick={() => setAvatarPickerOpen(true)}
                        className="flex-none rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                      >
                        Media Library
                      </button>
                    </div>
                  </div>

                  <label className="block text-sm">
                    <span className="font-medium text-neutral-700 dark:text-neutral-300">
                      Nombre de marca personal
                    </span>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ej. Lucero Bautista"
                      className={INPUT_CLASS}
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-neutral-700 dark:text-neutral-300">
                      Subtítulo / Tagline
                    </span>
                    <input
                      type="text"
                      value={tagline}
                      onChange={(e) => setTagline(e.target.value)}
                      placeholder="Ej. Fitness y suplementación"
                      className={INPUT_CLASS}
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-neutral-700 dark:text-neutral-300">
                      Aviso legal para el Footer (opcional)
                    </span>
                    <input
                      type="text"
                      value={distributorDisclaimer}
                      onChange={(e) => setDistributorDisclaimer(e.target.value)}
                      placeholder="Ej. Distribuidora Independiente autorizada"
                      className={INPUT_CLASS}
                    />
                  </label>

                  <label className="block text-sm sm:col-span-2">
                    <span className="font-medium text-neutral-700 dark:text-neutral-300">
                      Bio breve de asesoría / confianza (PDP)
                    </span>
                    <textarea
                      rows={2}
                      value={advisorBio}
                      onChange={(e) => setAdvisorBio(e.target.value)}
                      placeholder="Ej. Te asesoro personalmente para elegir el producto ideal según tus metas."
                      className={INPUT_CLASS}
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-600 dark:border-white/10 dark:bg-neutral-800/50 dark:text-neutral-400">
                ¿Buscas los anuncios de la barra superior? Adminístralos en{' '}
                <Link
                  to="/admin/marketing/banners"
                  className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Marketing Online › Banners / Content Slots
                </Link>
                .
              </div>
            </div>

            {/* Atributos personalizados de SitePreferences */}
            <CustomAttributesSection
              objectType="SitePreferences"
              values={customAttributes}
              onChange={setCustomAttributes}
              title="Custom Attributes (SitePreferences)"
            />

            {/* Módulos visibles en Storefront */}
            <div className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-neutral-900">
              <div className="px-5 py-4 sm:px-6">
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                  Módulos visibles en el Storefront
                </h2>
              </div>
              {FEATURE_TOGGLES.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {item.label}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {item.description}
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={features[item.key]}
                    label={item.label}
                    onChange={() =>
                      setFeatures((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 2: FOOTER Y CONTACTO */}
        {activeTab === 'footer' && (
          <div className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900 sm:p-6">
            <div>
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Footer y Contacto
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Información mostrada en el pie de página y en el botón flotante de WhatsApp.
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Correo de soporte
                </span>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="hola@tutienda.mx"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Número de WhatsApp (con lada, sin +)
                </span>
                <input
                  type="tel"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="523191004119"
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            <label className="block text-sm">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">
                Horario laboral (una línea por horario)
              </span>
              <textarea
                rows={3}
                value={businessHoursText}
                onChange={(e) => setBusinessHoursText(e.target.value)}
                placeholder={'Lunes a viernes: 9:00 a 19:00\nSábados: 10:00 a 15:00'}
                className={INPUT_CLASS}
              />
            </label>

            <div className="border-t border-neutral-200 pt-5 dark:border-white/10">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Redes sociales
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Deja vacío cualquier campo que no quieras mostrar en el footer.
              </p>

              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    Facebook
                  </span>
                  <input
                    type="url"
                    value={facebookUrl}
                    onChange={(e) => setFacebookUrl(e.target.value)}
                    placeholder="https://facebook.com/..."
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    Instagram
                  </span>
                  <input
                    type="url"
                    value={instagramUrl}
                    onChange={(e) => setInstagramUrl(e.target.value)}
                    placeholder="https://instagram.com/..."
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">TikTok</span>
                  <input
                    type="url"
                    value={tiktokUrl}
                    onChange={(e) => setTiktokUrl(e.target.value)}
                    placeholder="https://tiktok.com/@..."
                    className={INPUT_CLASS}
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: REGLAS DE COMPRA Y CHECKOUT */}
        {activeTab === 'checkout' && (
          <div className="space-y-6">
            {/* Límites de compra */}
            <div className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900 sm:p-6">
              <div>
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                  Límites de compra y envío gratis
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Aplican en el selector de cantidad del PDP, carrito y validación del servidor.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    Cantidad mínima (`min_order_qty`)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    required
                    value={minOrderQty}
                    onChange={(e) =>
                      setMinOrderQty(Math.max(1, Number.parseInt(e.target.value, 10) || 1))
                    }
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    Cantidad máxima (`max_order_qty`)
                  </span>
                  <input
                    type="number"
                    min={minOrderQty}
                    max={999}
                    required
                    value={maxOrderQty}
                    onChange={(e) =>
                      setMaxOrderQty(
                        Math.max(minOrderQty, Number.parseInt(e.target.value, 10) || 1)
                      )
                    }
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    Envío gratis desde ($ MXN)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={freeShippingMinMxn}
                    onChange={(e) => setFreeShippingMinMxn(e.target.value)}
                    placeholder="Ej. 699 (opcional)"
                    className={INPUT_CLASS}
                  />
                </label>
              </div>
            </div>

            {/* Métodos de entrega */}
            <div className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-neutral-900">
              <div className="px-5 py-4 sm:px-6">
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                  Métodos de entrega
                </h2>
              </div>

              <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
                <div>
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Envío a domicilio
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Solicita dirección de entrega al cliente en el paso 2 del checkout.
                  </p>
                </div>
                <ToggleSwitch
                  checked={deliveryEnabled}
                  label="Envío a domicilio"
                  onChange={() => setDeliveryEnabled((v) => !v)}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
                <div>
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Recoger en tienda (Pickup)
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Permite recoger sin costo en la dirección de tu sucursal.
                  </p>
                </div>
                <ToggleSwitch
                  checked={pickupEnabled}
                  label="Recoger en tienda"
                  onChange={() => setPickupEnabled((v) => !v)}
                />
              </div>
            </div>

            {/* Métodos de pago y datos SPEI */}
            <div className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-neutral-900">
              <div className="px-5 py-4 sm:px-6">
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                  Métodos de pago
                </h2>
              </div>

              <div className="space-y-4 px-5 py-4 sm:px-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      Transferencia bancaria (SPEI)
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Muestra tu CLABE, banco y titular al confirmar el pedido y en el mensaje de
                      WhatsApp.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={bankTransferEnabled}
                    label="Transferencia bancaria SPEI"
                    onChange={() => setBankTransferEnabled((v) => !v)}
                  />
                </div>

                {bankTransferEnabled && (
                  <div className="grid gap-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-neutral-800/50 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="font-medium text-neutral-700 dark:text-neutral-300">
                        Banco
                      </span>
                      <input
                        type="text"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="Ej. BBVA México"
                        className={INPUT_CLASS}
                      />
                    </label>

                    <label className="block text-sm">
                      <span className="font-medium text-neutral-700 dark:text-neutral-300">
                        Titular de la cuenta
                      </span>
                      <input
                        type="text"
                        value={accountHolder}
                        onChange={(e) => setAccountHolder(e.target.value)}
                        placeholder="Ej. Fitness Queen MX"
                        className={INPUT_CLASS}
                      />
                    </label>

                    <label className="block text-sm sm:col-span-2">
                      <span className="font-medium text-neutral-700 dark:text-neutral-300">
                        CLABE interbancaria (18 dígitos)
                      </span>
                      <input
                        type="text"
                        value={clabe}
                        onChange={(e) => setClabe(e.target.value)}
                        placeholder="012180015432109876"
                        className={`${INPUT_CLASS} font-mono`}
                      />
                    </label>

                    <label className="block text-sm sm:col-span-2">
                      <span className="font-medium text-neutral-700 dark:text-neutral-300">
                        Instrucciones adicionales
                      </span>
                      <input
                        type="text"
                        value={bankInstructions}
                        onChange={(e) => setBankInstructions(e.target.value)}
                        placeholder="Envía tu comprobante por WhatsApp indicando tu número de orden."
                        className={INPUT_CLASS}
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
                <div>
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Efectivo contra entrega
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    El cliente paga en efectivo al recibir su pedido a domicilio.
                  </p>
                </div>
                <ToggleSwitch
                  checked={cashOnDeliveryEnabled}
                  label="Efectivo contra entrega"
                  onChange={() => setCashOnDeliveryEnabled((v) => !v)}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
                <div>
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Pago en sucursal
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Disponible cuando el cliente elige recoger en tienda.
                  </p>
                </div>
                <ToggleSwitch
                  checked={payInStoreEnabled}
                  label="Pago en sucursal"
                  onChange={() => setPayInStoreEnabled((v) => !v)}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: ANALÍTICA Y PÍXELES (solo super_admin y store_admin) */}
        {activeTab === 'analytics' && canManageSecurity && (
          <div className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Analítica y Píxeles (opt-in)
              </h2>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Conecta tu propio Meta Pixel y/o Google Analytics 4. Si dejas los campos vacíos, el
                Storefront no cargará ningún script externo (cero impacto en rendimiento).
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Meta Pixel ID (Facebook / Instagram)
                  <input
                    type="text"
                    inputMode="numeric"
                    value={metaPixelId}
                    onChange={(e) => setMetaPixelId(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="Ej. 123456789012345"
                    maxLength={20}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <p className="mt-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  Solo dígitos (5 a 20). Registra automáticamente <code>PageView</code>,{' '}
                  <code>ViewContent</code>, <code>AddToCart</code> y <code>Purchase</code>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Google Analytics 4 (Measurement ID)
                  <input
                    type="text"
                    value={ga4MeasurementId}
                    onChange={(e) => setGa4MeasurementId(e.target.value.toUpperCase().trim())}
                    placeholder="Ej. G-XXXXXXXXXX"
                    maxLength={18}
                    className={`${INPUT_CLASS} font-mono uppercase`}
                  />
                </label>
                <p className="mt-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  Formato <code>G-XXXXXXXXXX</code>. Registra <code>view_item</code>,{' '}
                  <code>add_to_cart</code> y <code>purchase</code>.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: SEGURIDAD (solo super_admin y store_admin) */}
        {activeTab === 'security' && canManageSecurity && (
          <div className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Seguridad de sesión del Business Manager
              </h2>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Define cuánto tiempo permanece abierta una sesión administrativa tras la última
                actividad (ventana deslizante). Rango permitido: 15 a 1440 minutos.
              </p>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Tiempo de inactividad de sesión BM
              </p>

              <div className="flex flex-wrap gap-2">
                {SESSION_TIMEOUT_PRESETS.map((preset) => {
                  const active = bmSessionTimeoutMinutes === preset.minutes;
                  return (
                    <button
                      key={preset.minutes}
                      type="button"
                      onClick={() => setBmSessionTimeoutMinutes(preset.minutes)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="max-w-xs pt-1">
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Valor personalizado (minutos)
                  <input
                    type="number"
                    min={15}
                    max={1440}
                    step={5}
                    value={bmSessionTimeoutMinutes}
                    onChange={(e) => {
                      const v = Number.parseInt(e.target.value, 10);
                      setBmSessionTimeoutMinutes(Number.isFinite(v) ? v : 15);
                    }}
                    className={INPUT_CLASS}
                  />
                </label>
                <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  Equivale a{' '}
                  {bmSessionTimeoutMinutes >= 60 && bmSessionTimeoutMinutes % 60 === 0
                    ? `${bmSessionTimeoutMinutes / 60} hora(s)`
                    : `${bmSessionTimeoutMinutes} minutos`}
                  . Se aplica a nuevos inicios de sesión y al renovar actividad.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Botón inferior para pantallas largas */}
        <div className="flex items-center justify-end border-t border-neutral-200 pt-5 dark:border-white/10">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-900 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>

      {/* Modal selector de foto de perfil desde Media Library */}
      {avatarPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setAvatarPickerOpen(false)}
        >
          <div
            className="flex h-[75vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5 dark:border-white/10">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Elegir foto de perfil (Media Library)
              </h3>
              <button
                type="button"
                onClick={() => setAvatarPickerOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-white/10"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <MediaBrowserPanel
                mode="picker"
                onPickFile={(file) => {
                  setAvatarUrl(file.publicUrl);
                  setAvatarPickerOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminSettingsPage;
