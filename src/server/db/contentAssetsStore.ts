import type { ContentAsset, Tenant, TenantSettings } from '../../shared/types/index.js';

const store = new Map<string, ContentAsset[]>();

export function isContentAssetEffectivelyOnline(
  asset: Pick<ContentAsset, 'isOnline' | 'onlineFrom' | 'onlineTo'>,
  nowMs: number = Date.now()
): boolean {
  if (!asset.isOnline) return false;
  if (asset.onlineFrom) {
    const fromMs = Date.parse(asset.onlineFrom);
    if (Number.isFinite(fromMs) && nowMs < fromMs) return false;
  }
  if (asset.onlineTo) {
    const toMs = Date.parse(asset.onlineTo);
    if (Number.isFinite(toMs) && nowMs > toMs) return false;
  }
  return true;
}

export function resolveContentAssetStatus(
  asset: Pick<ContentAsset, 'isOnline' | 'onlineFrom' | 'onlineTo'>
): 'online' | 'offline' | 'scheduled' {
  if (!asset.isOnline) return 'offline';
  const now = Date.now();
  if (asset.onlineFrom) {
    const fromMs = Date.parse(asset.onlineFrom);
    if (Number.isFinite(fromMs) && now < fromMs) return 'scheduled';
  }
  if (asset.onlineTo) {
    const toMs = Date.parse(asset.onlineTo);
    if (Number.isFinite(toMs) && now > toMs) return 'offline';
  }
  return 'online';
}

function buildInitialAssets(tenant?: Tenant, settings?: TenantSettings): ContentAsset[] {
  const now = new Date().toISOString();
  const storeName = tenant?.name ?? 'Tu Tienda';
  const firstBanner = settings?.promo_banners?.[0]?.text ?? '⚡ 10% OFF con código BIENVENIDO10';

  return [
    {
      id: 'top-promo-bar',
      name: 'Barra Promocional Superior',
      description: 'Slot principal de anuncios rotativos en el header del Storefront.',
      slotType: 'Header Slot',
      isOnline: true,
      onlineFrom: null,
      onlineTo: null,
      customFields: [
        {
          key: 'headline',
          label: 'Mensaje destacado',
          type: 'text',
          value: firstBanner,
        },
      ],
      customAttributes: {},
      body: `<p><strong>${firstBanner}</strong></p>`,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'home-hero',
      name: 'Hero Principal de Tienda',
      description: 'Banner principal de bienvenida en la portada del Storefront.',
      slotType: 'Home Slot',
      isOnline: true,
      onlineFrom: null,
      onlineTo: null,
      customFields: [
        {
          key: 'title',
          label: 'Título Hero',
          type: 'text',
          value: `Bienvenido a ${storeName}`,
        },
        {
          key: 'cta_label',
          label: 'Texto del botón',
          type: 'text',
          value: 'Ver ofertas',
        },
        {
          key: 'hero_image',
          label: 'Imagen Hero',
          type: 'image',
          value: settings?.branding?.logoPath ?? '',
        },
      ],
      customAttributes: {},
      body: `<section><h2>${storeName}</h2><p>Descubre nuestra nueva colección con envío rápido.</p></section>`,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'footer-info',
      name: 'Información de Footer',
      description: 'Bloque institucional y aviso de atención al cliente en el pie de página.',
      slotType: 'Footer Slot',
      isOnline: true,
      onlineFrom: null,
      onlineTo: null,
      customFields: [
        {
          key: 'support_note',
          label: 'Nota de soporte',
          type: 'textarea',
          value: 'Atención personalizada por WhatsApp y envíos a todo México.',
        },
      ],
      customAttributes: {},
      body: `<p>© ${new Date().getFullYear()} ${storeName}. Compras seguras con atención directa por WhatsApp.</p>`,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function ensureStore(tenantId: string, tenant?: Tenant, settings?: TenantSettings): ContentAsset[] {
  let list = store.get(tenantId);
  if (!list) {
    list = buildInitialAssets(tenant, settings);
    store.set(tenantId, list);
  }
  return list;
}

export function listContentAssets(
  tenantId: string,
  tenant?: Tenant,
  settings?: TenantSettings
): ContentAsset[] {
  return [...ensureStore(tenantId, tenant, settings)];
}

export function getContentAssetById(
  tenantId: string,
  id: string,
  tenant?: Tenant,
  settings?: TenantSettings
): ContentAsset | null {
  return ensureStore(tenantId, tenant, settings).find((a) => a.id === id) ?? null;
}

export function upsertContentAsset(
  tenantId: string,
  asset: ContentAsset,
  tenant?: Tenant,
  settings?: TenantSettings
): ContentAsset {
  const list = ensureStore(tenantId, tenant, settings);
  const idx = list.findIndex((a) => a.id === asset.id);
  if (idx >= 0) {
    list[idx] = asset;
  } else {
    list.unshift(asset);
  }
  return asset;
}

export function deleteContentAsset(
  tenantId: string,
  id: string,
  tenant?: Tenant,
  settings?: TenantSettings
): boolean {
  const list = ensureStore(tenantId, tenant, settings);
  const before = list.length;
  const filtered = list.filter((a) => a.id !== id);
  if (filtered.length === before) return false;
  store.set(tenantId, filtered);
  return true;
}
