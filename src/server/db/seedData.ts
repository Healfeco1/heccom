import { createHash } from 'node:crypto';
import {
  COLOR_HEX,
  formatAttributeValue,
} from '../../shared/helpers/attributeDisplay.js';
import {
  DEFAULT_STOREFRONT_FEATURES,
  type Campaign,
  type Coupon,
  type PromoBanner,
  type Promotion,
  type Review,
  type Tenant,
  type TenantBankDetails,
  type TenantFooterConfig,
  type TenantSettings,
  type TenantStoreAddress,
} from '../../shared/types/index.js';
import type {
  CatalogCategory,
  CatalogInventory,
  CatalogMedia,
  CatalogPrice,
  CatalogProduct,
  CatalogSnapshot,
  SeedTenantData,
} from './catalogTypes.js';

/** UUID determinista (v5-like) para que el seed en memoria y supabase/seed.sql coincidan. */
export function seedUuid(key: string): string {
  const h = createHash('sha1').update(`heccom:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const SAMPLE_VIDEO_URL =
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';

const FLAVOR_HEX: Record<string, string> = {
  chocolate: '5b3a29',
  vainilla: 'f3e5ab',
  fresa: 'f9a8d4',
  sandia: 'fb7185',
  limon: 'fde047',
  'frutos-rojos': 'be123c',
  neutro: 'e5e7eb',
  'chocolate-cacahuate': '7c4a2d',
  'cookies-crema': 'e7d7b8',
  cremosa: 'd9b382',
  crujiente: 'c08a4a',
  'chocolate-oscuro': '3f2a20',
  'chocolate-blanco': 'f5efe0',
  'canela-miel': 'c28a3b',
  'coco-tostado': 'e8d8b5',
  'coco-chocolate': '6b4a3a',
  natural: 'd9b382',
  'sal-de-mar': 'ddd0b8',
  'chile-limon': 'b45309',
  chipotle: '9a3412',
};

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function abbrev(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hashNumber(key: string): number {
  return parseInt(createHash('sha1').update(key).digest('hex').slice(0, 6), 16);
}

/** Stock ATS determinista: ~12% agotado, ~18% bajo (1-3), resto 5-40. */
function defaultStock(key: string): number {
  const n = hashNumber(key) % 100;
  if (n < 12) return 0;
  if (n < 30) return 1 + (n % 3);
  return 5 + (hashNumber(`${key}:q`) % 36);
}

function cartesian(attrs: Record<string, string[]>): Record<string, string>[] {
  return Object.entries(attrs).reduce<Record<string, string>[]>(
    (acc, [name, values]) => acc.flatMap((a) => values.map((v) => ({ ...a, [name]: v }))),
    [{}]
  );
}

function roundSale(listCents: number, percent: number): number {
  return Math.round((listCents * (100 - percent)) / 100 / 100) * 100;
}

interface StandardSpec {
  sku: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  categories: string[];
  hex: string;
  listCents: number;
  saleCents?: number;
  atsQuantity: number;
  perpetual?: boolean;
  galleryPaths?: string[];
}

interface MasterSpec {
  sku: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  categories: string[];
  attributes: Record<string, string[]>;
  listCents: number | ((attrs: Record<string, string>) => number);
  salePercent?: number;
  hex: string;
  mediaAttribute?: string;
  imagesPerValue?: number;
  mediaByValue?: Record<string, string>;
  secondaryImagePath?: string;
  videoPath?: string;
}

class TenantSeedBuilder {
  public readonly categories: CatalogCategory[] = [];
  public readonly products: CatalogProduct[] = [];
  public readonly productCategories: Record<string, string[]> = {};
  public readonly media: CatalogMedia[] = [];
  public readonly inventory: Record<string, CatalogInventory> = {};
  public readonly prices: Record<string, CatalogPrice> = {};

  private counter = 0;
  private readonly categoryIds = new Map<string, string>();

  constructor(
    private readonly tenantSlug: string,
    private readonly brand: string
  ) {}

  addCategory(slug: string, name: string, description: string): void {
    const id = seedUuid(`${this.tenantSlug}:category:${slug}`);
    this.categoryIds.set(slug, id);
    this.categories.push({
      id,
      parentId: null,
      slug,
      name,
      description,
      imagePath: null,
      sortOrder: this.categories.length,
    });
  }

  private nextCreatedAt(): string {
    const base = Date.UTC(2026, 0, 1, 12, 0, 0);
    return new Date(base + this.counter++ * 3_600_000).toISOString();
  }

  private linkCategories(productId: string, slugs: string[]): void {
    this.productCategories[productId] = slugs.map((slug) => {
      const id = this.categoryIds.get(slug);
      if (!id) throw new Error(`Categoría no definida en seed: ${slug}`);
      return id;
    });
  }

  private pushMedia(
    productId: string,
    path: string,
    alt: string,
    sortOrder: number,
    filter: Record<string, string>,
    swatchValue: string | null
  ): void {
    this.media.push({
      id: seedUuid(`${this.tenantSlug}:media:${productId}:${sortOrder}:${path}`),
      productId,
      type: 'image',
      path,
      alt,
      swatchValue,
      variationFilter: filter,
      sortOrder,
    });
  }

  addStandard(spec: StandardSpec): void {
    const id = seedUuid(`${this.tenantSlug}:product:${spec.slug}`);
    const hex = spec.hex.replace('#', '');
    const mediaPaths =
      spec.galleryPaths && spec.galleryPaths.length > 0
        ? spec.galleryPaths
        : [`mock:${hex}|${spec.name} 1`, `mock:${hex}|${spec.name} 2`];

    this.products.push({
      id,
      type: 'standard',
      masterId: null,
      sku: spec.sku,
      slug: spec.slug,
      name: spec.name,
      shortDescription: spec.shortDescription,
      description: spec.description,
      brand: this.brand,
      primaryImagePath: mediaPaths[0],
      videoPath: null,
      variationAttributes: {},
      isOnline: true,
      isSearchable: true,
      createdAt: this.nextCreatedAt(),
    });
    this.linkCategories(id, spec.categories);
    mediaPaths.forEach((path, idx) => {
      this.pushMedia(id, path, `${spec.name}${idx > 0 ? ` — vista ${idx + 1}` : ''}`, idx, {}, null);
    });
    this.inventory[id] = {
      productId: id,
      atsQuantity: spec.atsQuantity,
      perpetual: spec.perpetual ?? false,
    };
    this.prices[id] = { productId: id, listCents: spec.listCents, saleCents: spec.saleCents ?? null };
  }

  addMaster(spec: MasterSpec): void {
    const masterId = seedUuid(`${this.tenantSlug}:product:${spec.slug}`);
    const mediaAttr = spec.mediaAttribute;
    const mediaValues: Array<string | null> = mediaAttr ? spec.attributes[mediaAttr] : [null];
    const imagesPerValue = spec.imagesPerValue ?? 2;

    const hexFor = (value: string | null): string => {
      if (!value || !mediaAttr) return spec.hex.replace('#', '');
      const source = mediaAttr === 'color' ? COLOR_HEX[value] : FLAVOR_HEX[value];
      return (source ?? spec.hex).replace('#', '');
    };

    const mediaPathsByValue = new Map<string, string>();
    let firstPath: string | null = null;
    let sort = 0;

    if (spec.mediaByValue && mediaAttr) {
      mediaValues.forEach((value, idx) => {
        if (!value) return;
        const customPath = spec.mediaByValue![value];
        if (!customPath) return;
        const valueLabel = ` ${formatAttributeValue(mediaAttr, value)}`;
        if (!firstPath) firstPath = customPath;
        mediaPathsByValue.set(value, customPath);
        this.pushMedia(
          masterId,
          customPath,
          `${spec.name}${valueLabel}`,
          sort,
          { [mediaAttr]: value },
          value
        );
        sort += 1;

        // Colocar secondaryImagePath justo después de la foto principal para el hover del PLP
        if (idx === 0 && spec.secondaryImagePath) {
          this.pushMedia(
            masterId,
            spec.secondaryImagePath,
            `${spec.name} — todos los colores`,
            sort,
            {},
            null
          );
          sort += 1;
        }
      });
    } else {
      for (const value of mediaValues) {
        for (let i = 1; i <= imagesPerValue; i += 1) {
          const valueLabel = value && mediaAttr ? ` ${formatAttributeValue(mediaAttr, value)}` : '';
          const path = `mock:${hexFor(value)}|${spec.name}${valueLabel} ${i}`;
          if (!firstPath) firstPath = path;
          if (value && !mediaPathsByValue.has(value)) mediaPathsByValue.set(value, path);
          this.pushMedia(
            masterId,
            path,
            `${spec.name}${valueLabel}`,
            sort,
            value && mediaAttr ? { [mediaAttr]: value } : {},
            value
          );
          sort += 1;
        }
      }
    }

    this.products.push({
      id: masterId,
      type: 'master',
      masterId: null,
      sku: spec.sku,
      slug: spec.slug,
      name: spec.name,
      shortDescription: spec.shortDescription,
      description: spec.description,
      brand: this.brand,
      primaryImagePath: firstPath,
      videoPath: spec.videoPath ?? null,
      variationAttributes: {},
      isOnline: true,
      isSearchable: true,
      createdAt: this.nextCreatedAt(),
    });
    this.linkCategories(masterId, spec.categories);

    for (const attrs of cartesian(spec.attributes)) {
      const values = Object.values(attrs);
      const variantSlug = slugify(`${spec.slug}-${values.join('-')}`);
      const variantId = seedUuid(`${this.tenantSlug}:product:${variantSlug}`);
      const labels = Object.entries(attrs).map(([n, v]) => formatAttributeValue(n, v));
      const listCents =
        typeof spec.listCents === 'function' ? spec.listCents(attrs) : spec.listCents;

      this.products.push({
        id: variantId,
        type: 'variation',
        masterId,
        sku: `${spec.sku}-${values.map(abbrev).join('-')}`,
        slug: variantSlug,
        name: `${spec.name} - ${labels.join(' / ')}`,
        shortDescription: null,
        description: null,
        brand: this.brand,
        primaryImagePath:
          (mediaAttr && mediaPathsByValue.get(attrs[mediaAttr])) || firstPath,
        videoPath: null,
        variationAttributes: attrs,
        isOnline: true,
        isSearchable: false,
        createdAt: this.nextCreatedAt(),
      });
      this.inventory[variantId] = {
        productId: variantId,
        atsQuantity: defaultStock(`${this.tenantSlug}:${variantSlug}`),
        perpetual: false,
      };
      this.prices[variantId] = {
        productId: variantId,
        listCents,
        saleCents: spec.salePercent ? roundSale(listCents, spec.salePercent) : null,
      };
    }
  }

  snapshot(tenantId: string): CatalogSnapshot {
    return {
      tenantId,
      categories: this.categories,
      products: this.products,
      productCategories: this.productCategories,
      media: this.media,
      inventory: this.inventory,
      prices: this.prices,
    };
  }
}

interface TenantConfig {
  slug: string;
  name: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  plpPageSize: number;
  logoUrl?: string;
  faviconUrl?: string;
  whatsappPhone: string;
  notificationEmail: string;
  bankDetails: TenantBankDetails;
  storeAddress: TenantStoreAddress;
  promoBanners: PromoBanner[];
  footerConfig: TenantFooterConfig;
}

function buildTenantFaviconDataUri(initial: string, bgColor: string): string {
  const safeColor = bgColor.replace('#', '%23');
  const letter = initial.slice(0, 1).toUpperCase();
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='${safeColor}'/%3E%3Ctext x='50%25' y='54%25' dominant-baseline='middle' text-anchor='middle' fill='%23ffffff' font-family='sans-serif' font-weight='bold' font-size='34'%3E${letter}%3C/text%3E%3C/svg%3E`;
}

function buildSeedReviews(
  tenantSlug: string,
  tenantId: string,
  tenantName: string,
  catalog: CatalogSnapshot
): Review[] {
  const listable = catalog.products.filter((p) => p.type !== 'variation');
  const firstProduct = listable[0];
  const secondProduct = listable[1];

  const templates: Array<{
    key: string;
    productId: string | null;
    author: string;
    rating: number;
    title: string;
    comment: string;
    yes: number;
    no: number;
    daysAgo: number;
  }> = [
    {
      key: 'store-1',
      productId: null,
      author: 'Sofía Martínez',
      rating: 5,
      title: 'Excelente atención y entrega rápida',
      comment: `Compré en ${tenantName} por WhatsApp y el pedido llegó perfecto el mismo día. Muy buena comunicación.`,
      yes: 14,
      no: 1,
      daysAgo: 3,
    },
    {
      key: 'store-2',
      productId: null,
      author: 'Carlos Hernández',
      rating: 5,
      title: 'Calidad superior',
      comment: 'Todo llegó súper bien empacado y tal cual las fotos. Definitivamente volveré a pedir.',
      yes: 9,
      no: 0,
      daysAgo: 7,
    },
    {
      key: 'store-3',
      productId: null,
      author: 'Valeria Gómez',
      rating: 4,
      title: 'Muy recomendable',
      comment: 'Me encantó la variedad y el cupón BIENVENIDO10 funcionó al instante en el carrito.',
      yes: 6,
      no: 1,
      daysAgo: 12,
    },
    {
      key: 'store-4',
      productId: null,
      author: 'Diego Ramírez',
      rating: 5,
      title: 'Recoger en tienda súper práctico',
      comment: 'Hice el pedido desde mi celular y en menos de una hora ya estaba listo para recoger.',
      yes: 5,
      no: 0,
      daysAgo: 18,
    },
    {
      key: 'store-5',
      productId: null,
      author: 'Andrea Torres',
      rating: 4,
      title: 'Buena relación calidad-precio',
      comment: 'Precios justos y muy buena atención por WhatsApp para resolver dudas antes de comprar.',
      yes: 3,
      no: 0,
      daysAgo: 25,
    },
  ];

  if (firstProduct) {
    templates.push(
      {
        key: 'prod-1a',
        productId: firstProduct.id,
        author: 'Fernanda Ruiz',
        rating: 5,
        title: `Amé ${firstProduct.name}`,
        comment: 'Superó mis expectativas. La calidad es increíble y se nota el cuidado en cada detalle.',
        yes: 11,
        no: 0,
        daysAgo: 2,
      },
      {
        key: 'prod-1b',
        productId: firstProduct.id,
        author: 'Mariana Castro',
        rating: 5,
        title: 'Mi favorito de la tienda',
        comment: 'Ya es la segunda vez que lo pido. Muy recomendado.',
        yes: 7,
        no: 1,
        daysAgo: 9,
      },
      {
        key: 'prod-1c',
        productId: firstProduct.id,
        author: 'Luis Ortega',
        rating: 4,
        title: 'Muy buena compra',
        comment: 'Cumple totalmente con la descripción y llegó en tiempo.',
        yes: 4,
        no: 0,
        daysAgo: 15,
      }
    );
  }

  if (secondProduct) {
    templates.push({
      key: 'prod-2a',
      productId: secondProduct.id,
      author: 'Paola Mendoza',
      rating: 5,
      title: 'Excelente producto',
      comment: `${secondProduct.name} llegó impecable, sin duda lo volvería a comprar.`,
      yes: 8,
      no: 0,
      daysAgo: 5,
    });
  }

  const now = Date.UTC(2026, 2, 1, 18, 0, 0);
  return templates.map((t) => ({
    id: seedUuid(`${tenantSlug}:review:${t.key}`),
    tenant_id: tenantId,
    product_id: t.productId,
    author_name: t.author,
    rating: t.rating,
    title: t.title,
    comment: t.comment,
    helpful_count: t.yes,
    helpful_yes: t.yes,
    helpful_no: t.no,
    is_verified_purchase: true,
    status: 'published' as const,
    created_at: new Date(now - t.daysAgo * 86_400_000).toISOString(),
  }));
}

function buildTenantShell(cfg: TenantConfig): {
  tenant: Tenant;
  settings: TenantSettings;
  campaigns: Campaign[];
  promotions: Promotion[];
  coupons: Coupon[];
} {
  const tenantId = seedUuid(`tenant:${cfg.slug}`);
  const created = '2026-01-01T00:00:00.000Z';
  const campaignId = seedUuid(`${cfg.slug}:campaign:bienvenida`);
  const promotionId = seedUuid(`${cfg.slug}:promotion:bienvenido10`);
  const couponId = seedUuid(`${cfg.slug}:coupon:BIENVENIDO10`);
  const faviconUrl = cfg.faviconUrl ?? buildTenantFaviconDataUri(cfg.name, cfg.primaryColor);
  const logoPath = cfg.logoUrl ?? null;

  return {
    tenant: {
      id: tenantId,
      slug: cfg.slug,
      name: cfg.name,
      custom_domain: null,
      status: 'active',
      created_at: created,
      updated_at: created,
    },
    settings: {
      id: seedUuid(`tenant-settings:${cfg.slug}`),
      tenant_id: tenantId,
      plp_page_size: cfg.plpPageSize,
      currency: 'MXN',
      locale: 'es-MX',
      branding: {
        primaryColor: cfg.primaryColor,
        accentColor: cfg.accentColor,
        tagline: cfg.tagline,
        logoPath,
        faviconPath: faviconUrl,
      },
      favicon_url: faviconUrl,
      promo_banners: cfg.promoBanners,
      storefront_features: { ...DEFAULT_STOREFRONT_FEATURES },
      min_order_qty: 1,
      max_order_qty: 10,
      footer_config: cfg.footerConfig,
      whatsapp_phone: cfg.whatsappPhone,
      notification_email: cfg.notificationEmail,
      bank_details: cfg.bankDetails,
      store_address: cfg.storeAddress,
      delivery_enabled: true,
      pickup_enabled: true,
      payment_methods: {
        bank_transfer: true,
        cash_on_delivery: true,
        pay_in_store: true,
        stripe: false,
        mercadopago: false,
      },
      created_at: created,
      updated_at: created,
    },
    campaigns: [
      {
        id: campaignId,
        tenant_id: tenantId,
        name: 'Campaña de Bienvenida',
        description: '10% de descuento en tu pedido con el cupón BIENVENIDO10',
        is_active: true,
        starts_at: '2026-01-01T00:00:00.000Z',
        ends_at: '2028-12-31T23:59:59.000Z',
      },
    ],
    promotions: [
      {
        id: promotionId,
        tenant_id: tenantId,
        campaign_id: campaignId,
        name: '10% de descuento de bienvenida',
        scope: 'order',
        discount_type: 'percentage',
        discount_value: 10,
        min_order_cents: null,
        exclusivity: 'none',
        priority: 10,
        is_active: true,
      },
    ],
    coupons: [
      {
        id: couponId,
        tenant_id: tenantId,
        promotion_id: promotionId,
        code: 'BIENVENIDO10',
        max_redemptions: 1000,
        redemptions_count: 0,
        is_active: true,
        starts_at: '2026-01-01T00:00:00.000Z',
        ends_at: '2028-12-31T23:59:59.000Z',
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// a) probiosaludable — alimentos veganos (standard + perpetual)
// ---------------------------------------------------------------------------
function buildProbiosaludable(): SeedTenantData {
  const cfg: TenantConfig = {
    slug: 'probiosaludable',
    name: 'Probio-Saludable',
    tagline: 'Productos probióticos y panadería artesanal, vegana y sin gluten',
    primaryColor: '#166534',
    accentColor: '#9ec63b',
    plpPageSize: 12,
    logoUrl: '/demo/probiosaludable/logo.png',
    faviconUrl: '/demo/probiosaludable/logo.png',
    whatsappPhone: '523111143040',
    notificationEmail: 'pedidos@probiosaludable.heccom.mx',
    bankDetails: {
      bankName: 'BBVA México',
      accountHolder: 'Probio-Saludable',
      clabe: '012180015432109876',
      instructions: 'Envía tu comprobante por WhatsApp indicando tu número de orden.',
    },
    storeAddress: {
      street: 'Av. Insurgentes Pte. 240, Centro',
      city: 'Tepic',
      state: 'Nayarit',
      postalCode: '63000',
      country: 'México',
      reference: 'Tienda Probio-Saludable, horario 10:00 a 19:00',
    },
    promoBanners: [
      { text: '🥛 Kéfir artesanal con 12 cepas probióticas · Sin lactosa', link: '/?category=probioticos' },
      { text: '🌱 Panadería artesanal vegana y sin gluten recién horneada', link: '/?category=panes' },
      { text: '⚡ 10% OFF en tu primera compra con el código BIENVENIDO10', link: '/?onSale=true' },
    ],
    footerConfig: {
      contact_email: 'hola@probiosaludable.mx',
      business_hours: ['Lunes a viernes: 10:00 a 19:00', 'Sábados: 10:00 a 16:00'],
      social_links: {
        facebook: 'https://www.facebook.com/probiosaludable/',
        instagram: 'https://instagram.com/probiosaludable',
      },
    },
  };
  const shell = buildTenantShell(cfg);
  const b = new TenantSeedBuilder(cfg.slug, 'Probio-Saludable');

  b.addCategory('probioticos', 'Probióticos', 'Kéfir y fermentos artesanales con cepas vivas.');
  b.addCategory('panes', 'Panes', 'Panadería artesanal vegana y sin gluten.');
  b.addCategory('galletas', 'Galletas', 'Galletas artesanales sin lácteos ni huevo.');
  b.addCategory('quesos-veganos', 'Quesos veganos', 'Quesos a base de nueces y semillas.');

  // Productos reales destacados de Probio-Saludable
  b.addStandard({
    sku: 'PRO-KEF-001',
    slug: 'kefir-artesanal-sin-lactosa-1l',
    name: 'Kéfir Artesanal Sin Lactosa 1 L',
    shortDescription: 'Kéfir artesanal elaborado con 12 cepas probióticas que cuidan tu digestión.',
    description:
      'Kéfir artesanal sin lactosa (Cont. Net. 1 L) elaborado con 12 cepas probióticas naturales que mejoran tu digestión y fortalecen tu bienestar. Mantener en refrigeración de 2 °C a 6 °C.',
    categories: ['probioticos'],
    hex: '166534',
    listCents: 14500,
    saleCents: 12900,
    atsQuantity: 35,
    perpetual: true,
    galleryPaths: ['/demo/probiosaludable/kefir-1l.jpg'],
  });

  b.addStandard({
    sku: 'PRO-PAN-000',
    slug: 'bisquets-sin-gluten',
    name: 'Bisquets Sin Gluten',
    shortDescription: 'Bisquets artesanales recién horneados, esponjosos y 100% libres de gluten.',
    description:
      'Bisquets sin gluten de textura dorada por fuera y suave por dentro. Ideales para acompañar con mermelada artesanal o mantequilla vegetal en el desayuno o la merienda.',
    categories: ['panes'],
    hex: 'b98b55',
    listCents: 11000,
    atsQuantity: 40,
    perpetual: true,
    galleryPaths: ['/demo/probiosaludable/bisquets-sin-gluten.jpg'],
  });

  b.addStandard({
    sku: 'PRO-GAL-000',
    slug: 'galletas-matcha-chocolate',
    name: 'Galletas de Matcha y Chispas de Chocolate',
    shortDescription: 'Galletas artesanales de matcha con trozos de chocolate amargo recién horneadas.',
    description:
      'Galletas artesanales veganas elaboradas con té verde matcha ceremonial y generosas chispas de chocolate amargo. Horneadas en lotes pequeños sin conservadores artificiales.',
    categories: ['galletas'],
    hex: '84cc16',
    listCents: 9500,
    saleCents: 8500,
    atsQuantity: 50,
    perpetual: true,
    galleryPaths: ['/demo/probiosaludable/galletas-matcha.jpg'],
  });

  const std = (
    sku: string,
    slug: string,
    name: string,
    cat: string,
    hex: string,
    listCents: number,
    ats: number,
    short: string,
    saleCents?: number
  ) =>
    b.addStandard({
      sku,
      slug,
      name,
      shortDescription: short,
      description: `${name}. ${short} Elaborado en lotes pequeños, 100% vegetal y sin conservadores artificiales.`,
      categories: [cat],
      hex,
      listCents,
      saleCents,
      atsQuantity: ats,
      perpetual: true,
    });

  std('PRO-GAL-001', 'galletas-avena-datil', 'Galletas de avena y dátil', 'galletas', 'c9a66b', 6500, 60, 'Endulzadas solo con dátil.');
  std('PRO-GAL-002', 'galletas-doble-chocolate', 'Galletas de doble chocolate', 'galletas', '5b3a29', 7500, 45, 'Cacao puro y chispas de chocolate amargo.', 6500);
  std('PRO-GAL-003', 'galletas-coco-limon', 'Galletas de coco y limón', 'galletas', 'e8e1a0', 6900, 50, 'Frescas, con ralladura de limón.');
  std('PRO-GAL-004', 'galletas-almendra', 'Galletas de almendra', 'galletas', 'd8b98a', 7900, 40, 'Harina de almendra, sin gluten añadido.');
  std('PRO-PAN-001', 'pan-masa-madre', 'Pan de masa madre', 'panes', 'b98b55', 8500, 30, 'Fermentación de 24 horas.');
  std('PRO-PAN-002', 'pan-semillas', 'Pan de semillas', 'panes', '8a6a3d', 9500, 28, 'Linaza, girasol, chía y ajonjolí.');
  std('PRO-PAN-003', 'pan-nuez-arandano', 'Pan de nuez y arándano', 'panes', '7c4f5a', 9900, 24, 'Dulce natural y textura crujiente.', 8900);
  std('PRO-PAN-004', 'pan-integral-centeno', 'Pan integral de centeno', 'panes', '6b5a43', 8900, 26, 'Alto en fibra, miga densa.');
  std('PRO-QUE-001', 'queso-almendra', 'Queso de almendra', 'quesos-veganos', 'efe6cf', 12900, 20, 'Cremoso, madurado con cultivos vegetales.');
  std('PRO-QUE-002', 'queso-anacardo-ahumado', 'Queso de anacardo ahumado', 'quesos-veganos', 'd9a066', 13900, 18, 'Sabor ahumado intenso.');
  std('PRO-QUE-003', 'parmesano-nuez', 'Parmesano vegano de nuez', 'quesos-veganos', 'f1e3b0', 11900, 35, 'Ideal para pastas y ensaladas.');
  std('PRO-QUE-004', 'queso-crema-coco', 'Queso crema de coco', 'quesos-veganos', 'f7f3e8', 10900, 22, 'Untable, suave y ligero.');
  std('PRO-QUE-005', 'mozzarella-anacardo', 'Mozzarella de anacardo', 'quesos-veganos', 'f4efe0', 12500, 16, 'Se derrite y gratina.');

  const catalog = b.snapshot(shell.tenant.id);
  return {
    ...shell,
    catalog,
    reviews: buildSeedReviews(cfg.slug, shell.tenant.id, cfg.name, catalog),
  };
}

// ---------------------------------------------------------------------------
// b) fitnessqueenmx — ropa deportiva (master/variation color x talla)
// ---------------------------------------------------------------------------
function buildFitnessQueen(): SeedTenantData {
  const cfg: TenantConfig = {
    slug: 'fitnessqueenmx',
    name: 'Fitness Queen MX',
    tagline: 'Ropa deportiva que te acompaña en cada rutina',
    primaryColor: '#EC4899',
    accentColor: '#7FE5DE',
    plpPageSize: 12,
    logoUrl: '/demo/fitnessqueenmx/logo.png',
    faviconUrl: '/demo/fitnessqueenmx/logo.png',
    whatsappPhone: '523191004119',
    notificationEmail: 'ventas@fitnessqueenmx.heccom.mx',
    bankDetails: {
      bankName: 'Santander México',
      accountHolder: 'Fitness Queen MX',
      clabe: '014320605544332211',
      instructions: 'Coloca tu número de orden en el concepto de transferencia.',
    },
    storeAddress: {
      street: 'Av. Chapultepec Sur 220, Col. Americana',
      city: 'Guadalajara',
      state: 'Jalisco',
      postalCode: '44160',
      country: 'México',
      reference: 'Showroom planta alta, lunes a sábado 11:00 a 20:00',
    },
    promoBanners: [
      { text: '🚚 Envío gratis en todo México desde $699', link: '/?category=sets' },
      { text: '⚡ 10% OFF adicional con el código BIENVENIDO10', link: '/?onSale=true' },
      { text: '🔥 Hasta 30% OFF en Sets seleccionados', link: '/?category=sets&onSale=true' },
    ],
    footerConfig: {
      contact_email: 'contacto@fitnessqueenmx.com',
      business_hours: ['Lunes a viernes: 10:00 a 20:00', 'Sábados: 11:00 a 18:00'],
      social_links: {
        instagram: 'https://instagram.com/fitnessqueenmx',
        facebook: 'https://facebook.com/fitnessqueenmx',
        tiktok: 'https://tiktok.com/@fitnessqueenmx',
      },
    },
  };
  const shell = buildTenantShell(cfg);
  const b = new TenantSeedBuilder(cfg.slug, 'Fitness Queen MX');

  b.addCategory('leggings', 'Leggings', 'Leggings de compresión y soporte.');
  b.addCategory('tops', 'Tops', 'Tops deportivos de soporte bajo, medio y alto.');
  b.addCategory('sets', 'Sets', 'Conjuntos de dos piezas coordinados.');

  const tallas = ['s', 'm', 'l'];
  const master = (
    code: string,
    slug: string,
    name: string,
    cat: string,
    listCents: number,
    colors: string[],
    short: string,
    salePercent?: number,
    videoPath?: string
  ) =>
    b.addMaster({
      sku: `FQ-${code}`,
      slug,
      name,
      shortDescription: short,
      description: `${name}. ${short} Tela suave de secado rápido, costuras planas y ajuste que no se transparenta. Ideal para gimnasio, yoga y uso diario.`,
      categories: [cat],
      attributes: { color: colors, talla: tallas },
      listCents,
      salePercent,
      hex: '9ca3af',
      mediaAttribute: 'color',
      imagesPerValue: 2,
      videoPath,
    });

  // Producto destacado con fotos reales y variantes de color (Negro, Amarillo, Blanco)
  b.addMaster({
    sku: 'FQ-SET-TENIS',
    slug: 'set-deportivo-falda-plisada-top',
    name: 'Set Deportivo Falda Plisada + Top',
    shortDescription: 'Falda plisada con short interior y top espalda abierta con soporte medio.',
    description:
      'Set Deportivo Falda Plisada + Top de dos piezas. Tela ultra suave de secado rápido y compresión cómoda, ideal para tenis, pádel, gym o look athleisure. Disponible en Negro, Amarillo y Blanco.',
    categories: ['sets'],
    attributes: { color: ['negro', 'amarillo', 'blanco'], talla: tallas },
    listCents: 129900,
    salePercent: 15,
    hex: '111827',
    mediaAttribute: 'color',
    mediaByValue: {
      negro: '/demo/fitnessqueenmx/set-tenis-negro.jpg',
      amarillo: '/demo/fitnessqueenmx/set-tenis-amarillo.jpg',
      blanco: '/demo/fitnessqueenmx/set-tenis-blanco.jpg',
    },
    secondaryImagePath: '/demo/fitnessqueenmx/set-tenis-todos.jpg',
    videoPath: SAMPLE_VIDEO_URL,
  });

  master('LEG01', 'leggings-seamless-push-up', 'Leggings Seamless Push-Up', 'leggings', 89900, ['negro', 'vino', 'azul-marino'], 'Sin costuras con efecto realce.', 20, SAMPLE_VIDEO_URL);
  master('LEG02', 'leggings-cintura-alta', 'Leggings Cintura Alta', 'leggings', 79900, ['negro', 'gris', 'morado'], 'Cintura alta con control de abdomen.');
  master('LEG03', 'leggings-scrunch', 'Leggings Scrunch', 'leggings', 84900, ['rosa', 'negro', 'verde-salvia'], 'Detalle fruncido en la parte trasera.', 15);
  master('LEG04', 'leggings-capri', 'Leggings Capri', 'leggings', 69900, ['negro', 'arena'], 'Largo capri, perfecto para clima cálido.');
  master('LEG05', 'leggings-texturizado', 'Leggings Texturizado', 'leggings', 92900, ['lila', 'negro', 'gris'], 'Textura acanalada de alta elasticidad.');
  master('LEG06', 'biker-short', 'Biker Short', 'leggings', 59900, ['negro', 'coral', 'blanco'], 'Short ciclista de compresión media.', 25);
  master('TOP01', 'top-soporte-medio', 'Top Deportivo Soporte Medio', 'tops', 54900, ['negro', 'rosa', 'blanco'], 'Soporte medio con copas removibles.');
  master('TOP02', 'top-crop-cruzado', 'Top Crop Cruzado', 'tops', 49900, ['vino', 'negro'], 'Espalda cruzada y corte crop.', 10);
  master('TOP03', 'top-halter', 'Top Halter', 'tops', 52900, ['coral', 'morado', 'negro'], 'Cuello halter ajustable.');
  master('TOP04', 'top-racerback', 'Top Racerback', 'tops', 47900, ['gris', 'negro', 'lila'], 'Tirantes racerback para libertad de movimiento.');
  master('TOP05', 'top-manga-larga', 'Top Manga Larga', 'tops', 64900, ['negro', 'arena'], 'Manga larga con pulgar integrado.');
  master('TOP06', 'tank-dry-fit', 'Tank Dry-Fit', 'tops', 42900, ['blanco', 'azul-marino', 'rosa'], 'Camiseta sin mangas de secado rápido.', 20);
  master('SET01', 'set-seamless-2-piezas', 'Set Seamless 2 Piezas', 'sets', 149900, ['negro', 'vino', 'verde-salvia'], 'Top y leggings sin costuras.', 15);
  master('SET02', 'set-ribbed', 'Set Ribbed', 'sets', 139900, ['lila', 'gris'], 'Conjunto acanalado coordinado.');
  master('SET03', 'set-biker', 'Set Biker', 'sets', 119900, ['negro', 'coral', 'azul-marino'], 'Top y biker short a juego.', 30);
  master('SET04', 'set-cruzado', 'Set Cruzado', 'sets', 129900, ['morado', 'negro'], 'Top cruzado con leggings cintura alta.');

  const catalog = b.snapshot(shell.tenant.id);
  return {
    ...shell,
    catalog,
    reviews: buildSeedReviews(cfg.slug, shell.tenant.id, cfg.name, catalog),
  };
}

// ---------------------------------------------------------------------------
// c) partnerco — suplementos (standard + master sabor/presentacion)
// ---------------------------------------------------------------------------
function buildPartnerCo(): SeedTenantData {
  const cfg: TenantConfig = {
    slug: 'partnerco',
    name: 'Partner.Co',
    tagline: 'Bienestar y suplementación respaldados por la ciencia',
    primaryColor: '#2B504A',
    accentColor: '#52A394',
    plpPageSize: 12,
    logoUrl: '/demo/partnerco/logo.png',
    faviconUrl: '/demo/partnerco/favicon.png',
    whatsappPhone: '5218112345603',
    notificationEmail: 'pedidos@partnerco.heccom.mx',
    bankDetails: {
      bankName: 'Banorte',
      accountHolder: 'PartnerCo Suplementos',
      clabe: '072580009988776655',
      instructions: 'Tu pedido se prepara al recibir el comprobante por WhatsApp.',
    },
    storeAddress: {
      street: 'Calz. del Valle 405, Del Valle',
      city: 'San Pedro Garza García',
      state: 'Nuevo León',
      postalCode: '66220',
      country: 'México',
      reference: 'Plaza Central Local 8, horario 9:00 a 19:00',
    },
    promoBanners: [
      { text: '💪 Suplementos originales con envío el mismo día', link: '/?category=proteinas' },
      { text: '⚡ Usa el cupón BIENVENIDO10 para 10% OFF en tu pedido', link: '/?onSale=true' },
    ],
    footerConfig: {
      contact_email: 'soporte@partnerco.mx',
      business_hours: ['Lunes a viernes: 9:00 a 19:00', 'Sábados: 9:00 a 14:00'],
      social_links: {
        instagram: 'https://instagram.com/partnercomx',
        facebook: 'https://facebook.com/partnercomx',
      },
    },
  };
  const shell = buildTenantShell(cfg);
  const b = new TenantSeedBuilder(cfg.slug, 'PartnerCo');

  b.addCategory('control-de-peso', 'Control de peso', 'Gotas y suplementos para el equilibrio corporal.');
  b.addCategory('proteinas', 'Proteínas', 'Whey, vegana y colágeno.');
  b.addCategory('creatina-aminoacidos', 'Creatina y aminoácidos', 'Rendimiento y recuperación.');
  b.addCategory('vitaminas', 'Vitaminas y salud', 'Probióticos, multivitamínicos y omega.');
  b.addCategory('preentrenos', 'Pre-entrenos', 'Energía y enfoque.');
  b.addCategory('barras', 'Barras', 'Barras de proteína.');

  // Productos destacados reales de Partner.Co
  b.addStandard({
    sku: '258.050502',
    slug: 'pre-meal-niite',
    name: 'Pre-Meal™ & Niite™',
    shortDescription: 'Gotas para el equilibrio corporal (Pre-Meal 59 ml + Niite 56 ml).',
    description:
      'Usa las gotas antes de cada comida para apoyar tu control de peso junto con dieta y ejercicio. Este enfoque clínicamente probado para el equilibrio corporal ayuda a controlar el apetito, apoyar la salud digestiva, estimular el metabolismo, aumentar la energía y mejorar el estado de ánimo. Incluye frasco Pre-Meal (59 ml) y frasco Niite (56 ml).',
    categories: ['control-de-peso'],
    hex: 'f59e0b',
    listCents: 281500,
    saleCents: 239300,
    atsQuantity: 25,
    galleryPaths: [
      '/demo/partnerco/pre-meal-niite-1.jpg',
      '/demo/partnerco/pre-meal-niite-2.jpg',
      '/demo/partnerco/pre-meal-niite-3.jpg',
      '/demo/partnerco/pre-meal-niite-4.jpg',
      '/demo/partnerco/pre-meal-niite-5.jpg',
    ],
  });

  b.addStandard({
    sku: '111.050002',
    slug: 'probiotics',
    name: 'Probiotics™',
    shortDescription: 'Suplemento alimenticio con Inulina y 15 cepas robustas de probióticos.',
    description:
      'Nutrifii Probiotics™ es un suplemento alimenticio con inulina y 15 cepas robustas de probióticos. Frasco con 28 cápsulas vegetales de liberación prolongada de 556 mg cada una para apoyar el equilibrio de la microbiota y la salud digestiva.',
    categories: ['vitaminas'],
    hex: 'd6d3d1',
    listCents: 118500,
    saleCents: 100700,
    atsQuantity: 30,
    galleryPaths: ['/demo/partnerco/probiotics.jpg'],
  });

  b.addStandard({
    sku: '310.050003',
    slug: 'glitrol-pack-3',
    name: 'Glitrol™ (Pack x3)',
    shortDescription: 'Suplemento en polvo con fibra, beta caroteno, zanahoria y fruto noni · Sabor Mango.',
    description:
      'Co.Lab Glitrol™ en presentación Pack de 3 frascos (Cont. Neto 232.2 g cada uno). Suplemento alimenticio en polvo sabor mango formulado con fibra, beta caroteno, zanahoria y fruto noni para apoyar el bienestar metabólico y digestivo diario.',
    categories: ['control-de-peso'],
    hex: 'c4b5fd',
    listCents: 249000,
    saleCents: 211500,
    atsQuantity: 18,
    galleryPaths: ['/demo/partnerco/glitrol.jpg'],
  });

  const std = (
    sku: string,
    slug: string,
    name: string,
    cat: string,
    hex: string,
    listCents: number,
    ats: number,
    short: string,
    saleCents?: number
  ) =>
    b.addStandard({
      sku,
      slug,
      name,
      shortDescription: short,
      description: `${name}. ${short} Consulta a tu médico o nutriólogo antes de iniciar cualquier suplementación.`,
      categories: [cat],
      hex,
      listCents,
      saleCents,
      atsQuantity: ats,
    });

  std('PC-CRE-300', 'creatina-monohidratada-300g', 'Creatina Monohidratada 300g', 'creatina-aminoacidos', 'e5e7eb', 54900, 40, 'Micronizada, 60 porciones.');
  std('PC-BCA-001', 'bcaa-2-1-1', 'BCAA 2:1:1', 'creatina-aminoacidos', '38bdf8', 42900, 15, 'Aminoácidos ramificados para recuperación.');
  std('PC-MUL-001', 'multivitaminico-daily', 'Multivitamínico Daily', 'vitaminas', 'fbbf24', 31900, 25, '90 cápsulas, fórmula diaria completa.');
  std('PC-OME-001', 'omega-3', 'Omega 3', 'vitaminas', 'facc15', 28900, 4, '120 cápsulas de aceite de pescado.', 24900);

  b.addMaster({
    sku: 'PC-WHE',
    slug: 'proteina-whey',
    name: 'Proteína Whey',
    shortDescription: 'Concentrado de suero con 24 g de proteína por porción.',
    description: 'Proteína Whey. Concentrado de suero de leche con 24 g de proteína por porción, bajo en azúcar y de fácil disolución. Disponible en varios sabores y presentaciones.',
    categories: ['proteinas'],
    attributes: { sabor: ['chocolate', 'vainilla', 'fresa'], presentacion: ['1kg', '2kg'] },
    listCents: (a) => (a.presentacion === '2kg' ? 119900 : 69900),
    salePercent: 15,
    hex: 'e5e7eb',
    mediaAttribute: 'sabor',
  });
  b.addMaster({
    sku: 'PC-VEG',
    slug: 'proteina-vegana',
    name: 'Proteína Vegana',
    shortDescription: 'Mezcla de chícharo y arroz, 22 g de proteína.',
    description: 'Proteína Vegana. Mezcla de proteína de chícharo y arroz con perfil completo de aminoácidos, sin lácteos ni soya.',
    categories: ['proteinas'],
    attributes: { sabor: ['chocolate', 'vainilla'], presentacion: ['900g', '1.8kg'] },
    listCents: (a) => (a.presentacion === '1.8kg' ? 109900 : 62900),
    hex: 'e5e7eb',
    mediaAttribute: 'sabor',
  });
  b.addMaster({
    sku: 'PC-PRE',
    slug: 'pre-entreno',
    name: 'Pre-Entreno',
    shortDescription: 'Energía y enfoque con cafeína y beta-alanina.',
    description: 'Pre-Entreno. Fórmula con cafeína, beta-alanina y citrulina para energía, enfoque y bombeo muscular.',
    categories: ['preentrenos'],
    attributes: { sabor: ['sandia', 'limon', 'frutos-rojos'], presentacion: ['30-porciones', '60-porciones'] },
    listCents: (a) => (a.presentacion === '60-porciones' ? 89900 : 49900),
    salePercent: 10,
    hex: 'e5e7eb',
    mediaAttribute: 'sabor',
  });
  b.addMaster({
    sku: 'PC-COL',
    slug: 'colageno-hidrolizado',
    name: 'Colágeno Hidrolizado',
    shortDescription: 'Apoyo para articulaciones, piel y cabello.',
    description: 'Colágeno Hidrolizado. Péptidos de colágeno de alta absorción para articulaciones, piel y cabello.',
    categories: ['proteinas'],
    attributes: { sabor: ['neutro', 'limon'], presentacion: ['300g', '500g'] },
    listCents: (a) => (a.presentacion === '500g' ? 74900 : 49900),
    hex: 'e5e7eb',
    mediaAttribute: 'sabor',
  });
  b.addMaster({
    sku: 'PC-BAR',
    slug: 'barras-de-proteina',
    name: 'Barras de Proteína',
    shortDescription: '20 g de proteína y bajo azúcar.',
    description: 'Barras de Proteína. 20 g de proteína por barra, bajas en azúcar y listas para llevar.',
    categories: ['barras'],
    attributes: { sabor: ['chocolate-cacahuate', 'cookies-crema'], presentacion: ['caja-12', 'caja-24'] },
    listCents: (a) => (a.presentacion === 'caja-24' ? 79900 : 44900),
    salePercent: 20,
    hex: 'e5e7eb',
    mediaAttribute: 'sabor',
  });

  const catalog = b.snapshot(shell.tenant.id);
  return {
    ...shell,
    catalog,
    reviews: buildSeedReviews(cfg.slug, shell.tenant.id, cfg.name, catalog),
  };
}

// ---------------------------------------------------------------------------
// d) luna — cremas de cacahuate artesanales (master sabor x tamano)
// ---------------------------------------------------------------------------
function buildLuna(): SeedTenantData {
  const cfg: TenantConfig = {
    slug: 'luna',
    name: 'Luna Cremas de Cacahuate',
    tagline: 'Cremas de cacahuate artesanales',
    primaryColor: '#92400e',
    accentColor: '#fbbf24',
    plpPageSize: 12,
    whatsappPhone: '5215512345604',
    notificationEmail: 'hola@luna.heccom.mx',
    bankDetails: {
      bankName: 'STP / Mercado Pago CLABE',
      accountHolder: 'Luna Artesanal',
      clabe: '646180112233445566',
      instructions: 'Comparte tu comprobante por WhatsApp para coordinar la entrega.',
    },
    storeAddress: {
      street: 'Calle Hidalgo 88, Centro',
      city: 'Querétaro',
      state: 'Querétaro',
      postalCode: '76000',
      country: 'México',
      reference: 'Taller Luna, martes a domingo 10:00 a 18:00',
    },
    promoBanners: [
      { text: '🥜 Cremas de cacahuate artesanales sin conservadores', link: '/?category=clasicas' },
      { text: '⚡ 10% OFF con código BIENVENIDO10 en todos los tamaños', link: '/?category=sabores' },
    ],
    footerConfig: {
      contact_email: 'hola@lunacremas.mx',
      business_hours: ['Martes a sábado: 10:00 a 18:00', 'Domingos: 10:00 a 15:00'],
      social_links: {
        instagram: 'https://instagram.com/lunacremas',
        tiktok: 'https://tiktok.com/@lunacremas',
      },
    },
  };
  const shell = buildTenantShell(cfg);
  const b = new TenantSeedBuilder(cfg.slug, 'Luna');

  b.addCategory('clasicas', 'Clásicas', 'Nuestras cremas de siempre.');
  b.addCategory('sabores', 'Sabores', 'Combinaciones dulces con ingredientes naturales.');
  b.addCategory('especiales', 'Especiales', 'Ediciones con un toque diferente.');

  const sizes = ['250g', '500g'];
  const master = (
    code: string,
    slug: string,
    name: string,
    cat: string,
    price250: number,
    flavors: string[],
    short: string,
    videoPath?: string
  ) =>
    b.addMaster({
      sku: `LUN-${code}`,
      slug,
      name,
      shortDescription: short,
      description: `${name}. ${short} Tostamos y molemos el cacahuate en lotes pequeños, sin aceites hidrogenados ni conservadores.`,
      categories: [cat],
      attributes: { sabor: flavors, tamano: sizes },
      listCents: (a) => (a.tamano === '500g' ? Math.round((price250 * 1.75) / 100) * 100 : price250),
      hex: 'd9b382',
      mediaAttribute: 'sabor',
      videoPath,
    });

  master('CLA', 'crema-cacahuate-clasica', 'Crema de Cacahuate Clásica', 'clasicas', 8900, ['cremosa', 'crujiente'], 'Solo cacahuate y una pizca de sal.', SAMPLE_VIDEO_URL);
  master('CHO', 'crema-cacahuate-chocolate', 'Crema de Cacahuate con Chocolate', 'sabores', 10900, ['chocolate-oscuro', 'chocolate-blanco'], 'Cacao real mezclado con cacahuate.');
  master('CAN', 'crema-cacahuate-canela-miel', 'Crema de Cacahuate Canela y Miel', 'sabores', 10500, ['canela-miel', 'vainilla'], 'Dulzor natural con aroma a canela.');
  master('COC', 'crema-cacahuate-coco', 'Crema de Cacahuate y Coco', 'sabores', 11500, ['coco-tostado', 'coco-chocolate'], 'Coco tostado para una textura única.');
  master('NAT', 'crema-cacahuate-sin-azucar', 'Crema de Cacahuate Sin Azúcar', 'clasicas', 9500, ['natural', 'sal-de-mar'], 'Sin azúcar añadida.');
  master('CHI', 'crema-cacahuate-chile', 'Crema de Cacahuate con Chile', 'especiales', 11900, ['chile-limon', 'chipotle'], 'Picosita, para untar o cocinar.');

  const catalog = b.snapshot(shell.tenant.id);
  return {
    ...shell,
    catalog,
    reviews: buildSeedReviews(cfg.slug, shell.tenant.id, cfg.name, catalog),
  };
}

let cache: SeedTenantData[] | null = null;

export function getSeedTenants(): SeedTenantData[] {
  if (!cache) {
    cache = [buildProbiosaludable(), buildFitnessQueen(), buildPartnerCo(), buildLuna()];
  }
  return cache;
}

export function getSeedTenantBySlug(slug: string): SeedTenantData | undefined {
  return getSeedTenants().find((t) => t.tenant.slug === slug);
}

export function getSeedTenantById(id: string): SeedTenantData | undefined {
  return getSeedTenants().find((t) => t.tenant.id === id);
}
