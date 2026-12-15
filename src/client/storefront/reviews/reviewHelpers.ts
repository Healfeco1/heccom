const HELPFUL_STORAGE_KEY = 'heccom_helpful_reviews_v1';

export function loadVotedHelpfulIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(HELPFUL_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function markVotedHelpful(reviewId: string): Set<string> {
  const next = loadVotedHelpfulIds();
  next.add(reviewId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HELPFUL_STORAGE_KEY, JSON.stringify(Array.from(next)));
    } catch {
      // Ignorar errores de cuota de localStorage
    }
  }
  return next;
}

export function buildReviewInviteUrl(token: string, tenantSlug?: string): string {
  if (typeof window === 'undefined') return `/opinar/${encodeURIComponent(token)}`;
  const url = new URL(`/opinar/${encodeURIComponent(token)}`, window.location.origin);
  const host = window.location.hostname.toLowerCase();
  if (
    tenantSlug &&
    (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app'))
  ) {
    url.searchParams.set('tenant', tenantSlug);
  }
  return url.toString();
}

export function buildReviewWhatsAppUrl(params: {
  phone: string;
  customerName: string;
  orderNumber: string;
  reviewUrl: string;
}): string {
  const digits = params.phone.replace(/\D/g, '');
  const fullPhone = digits.length === 10 ? `52${digits}` : digits;
  const firstName = (params.customerName || 'Hola').trim().split(/\s+/)[0];
  const message = [
    `¡Hola ${firstName}! Gracias por tu pedido #${params.orderNumber}.`,
    `Nos encantaría conocer tu opinión sobre los productos y el servicio recibido.`,
    `Puedes calificar tu compra en menos de 1 minuto aquí:`,
    params.reviewUrl,
  ].join('\n\n');

  return `https://wa.me/${fullPhone}?text=${encodeURIComponent(message)}`;
}
