export interface StorefrontAnalyticsConfig {
  metaPixelId?: string | null;
  ga4MeasurementId?: string | null;
}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: unknown;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let activeMetaPixelId: string | null = null;
let activeGa4Id: string | null = null;

function scheduleDeferred(fn: () => void): void {
  if (typeof window === 'undefined') return;
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
    .requestIdleCallback;
  if (typeof ric === 'function') {
    ric(fn, { timeout: 2500 });
  } else {
    window.setTimeout(fn, 600);
  }
}

function loadMetaPixel(pixelId: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (activeMetaPixelId === pixelId) return;
  activeMetaPixelId = pixelId;

  if (!window.fbq) {
    const queue: unknown[][] = [];
    const fbqFn = (...args: unknown[]) => {
      queue.push(args);
    };
    (fbqFn as unknown as { queue: unknown[][]; push: typeof fbqFn; loaded: boolean; version: string }).queue = queue;
    (fbqFn as unknown as { push: typeof fbqFn }).push = fbqFn;
    (fbqFn as unknown as { loaded: boolean }).loaded = true;
    (fbqFn as unknown as { version: string }).version = '2.0';
    window.fbq = fbqFn;
    window._fbq = fbqFn;

    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    script.dataset.heccomAnalytics = 'meta-pixel';
    document.head.appendChild(script);
  }

  window.fbq('init', pixelId);
  window.fbq('track', 'PageView');
}

function loadGa4(measurementId: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (activeGa4Id === measurementId) return;
  activeGa4Id = measurementId;

  window.dataLayer = window.dataLayer || [];
  if (!window.gtag) {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
  }

  const existing = document.querySelector<HTMLScriptElement>(
    `script[data-heccom-analytics="ga4"][data-ga4-id="${measurementId}"]`
  );
  if (!existing) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    script.dataset.heccomAnalytics = 'ga4';
    script.dataset.ga4Id = measurementId;
    document.head.appendChild(script);
  }

  window.gtag('js', new Date());
  window.gtag('config', measurementId);
}

/**
 * Inicializa Meta Pixel y/o GA4 de forma diferida y estrictamente opt-in.
 * Si el tenant no tiene IDs configurados, no inyecta ningún script externo.
 */
export function initTenantAnalytics(config?: StorefrontAnalyticsConfig | null): void {
  if (typeof window === 'undefined' || !config) return;
  const pixelId = config.metaPixelId?.trim() || null;
  const ga4Id = config.ga4MeasurementId?.trim().toUpperCase() || null;
  if (!pixelId && !ga4Id) return;

  scheduleDeferred(() => {
    if (pixelId) loadMetaPixel(pixelId);
    if (ga4Id) loadGa4(ga4Id);
  });
}

export interface AnalyticsProductPayload {
  id: string;
  sku?: string;
  name: string;
  priceCents: number;
  currency?: string;
  quantity?: number;
}

export function trackViewContent(product: AnalyticsProductPayload): void {
  if (typeof window === 'undefined') return;
  const value = Number((product.priceCents / 100).toFixed(2));
  const currency = product.currency || 'MXN';
  const itemId = product.sku || product.id;

  if (activeMetaPixelId && typeof window.fbq === 'function') {
    window.fbq('track', 'ViewContent', {
      content_ids: [itemId],
      content_name: product.name,
      content_type: 'product',
      value,
      currency,
    });
  }

  if (activeGa4Id && typeof window.gtag === 'function') {
    window.gtag('event', 'view_item', {
      currency,
      value,
      items: [{ item_id: itemId, item_name: product.name, price: value, quantity: 1 }],
    });
  }
}

export function trackAddToCart(product: AnalyticsProductPayload): void {
  if (typeof window === 'undefined') return;
  const quantity = Math.max(1, product.quantity ?? 1);
  const unitPrice = Number((product.priceCents / 100).toFixed(2));
  const value = Number((unitPrice * quantity).toFixed(2));
  const currency = product.currency || 'MXN';
  const itemId = product.sku || product.id;

  if (activeMetaPixelId && typeof window.fbq === 'function') {
    window.fbq('track', 'AddToCart', {
      content_ids: [itemId],
      content_name: product.name,
      content_type: 'product',
      value,
      currency,
    });
  }

  if (activeGa4Id && typeof window.gtag === 'function') {
    window.gtag('event', 'add_to_cart', {
      currency,
      value,
      items: [{ item_id: itemId, item_name: product.name, price: unitPrice, quantity }],
    });
  }
}

export function trackPurchase(params: {
  orderNumber: string;
  totalCents: number;
  currency?: string;
  items?: Array<{ id: string; sku?: string; name: string; priceCents: number; quantity: number }>;
}): void {
  if (typeof window === 'undefined') return;
  const value = Number((params.totalCents / 100).toFixed(2));
  const currency = params.currency || 'MXN';
  const items = (params.items ?? []).map((it) => ({
    item_id: it.sku || it.id,
    item_name: it.name,
    price: Number((it.priceCents / 100).toFixed(2)),
    quantity: it.quantity,
  }));

  if (activeMetaPixelId && typeof window.fbq === 'function') {
    window.fbq('track', 'Purchase', {
      value,
      currency,
      content_type: 'product',
      content_ids: items.map((i) => i.item_id),
      num_items: items.reduce((sum, i) => sum + i.quantity, 0),
    });
  }

  if (activeGa4Id && typeof window.gtag === 'function') {
    window.gtag('event', 'purchase', {
      transaction_id: params.orderNumber,
      value,
      currency,
      items,
    });
  }
}
