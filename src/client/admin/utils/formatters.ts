export function formatCurrencyCents(
  cents: number,
  currency = 'MXN',
  locale = 'es-MX'
): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe / 100);
  } catch {
    return `$${(safe / 100).toFixed(2)} ${currency}`;
  }
}

export function formatShortDateTime(iso: string | null | undefined, locale = 'es-MX'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDayLabel(yyyyMmDd: string, locale = 'es-MX'): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  if (!y || !m || !d) return yyyyMmDd;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(locale, { day: '2-digit', month: 'short' });
}

export function parseLocalDate(yyyyMmDd: string): Date | null {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  if (!y || !m || !d) return null;
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateRangeLabel(from: string, to: string, locale = 'es-MX'): string {
  const start = parseLocalDate(from);
  const end = parseLocalDate(to);
  if (!start || !end) return `${from} – ${to}`;

  const clean = (s: string) => s.replace(/\./g, '').trim();

  if (from === to) {
    return clean(
      start.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    );
  }

  if (start.getFullYear() === end.getFullYear()) {
    const startPart = clean(start.toLocaleDateString(locale, { day: 'numeric', month: 'short' }));
    const endPart = clean(
      end.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    );
    return `${startPart} – ${endPart}`;
  }

  const startPart = clean(
    start.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  );
  const endPart = clean(
    end.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  );
  return `${startPart} – ${endPart}`;
}

export function shiftDateRange(
  from: string,
  to: string,
  direction: -1 | 1,
  mode: QuickDateRangeKey
): { from: string; to: string } {
  const start = parseLocalDate(from);
  const end = parseLocalDate(to);
  if (!start || !end) return { from, to };

  if (mode === 'thisMonth') {
    const targetStart = new Date(start.getFullYear(), start.getMonth() + direction, 1);
    const targetEnd = new Date(targetStart.getFullYear(), targetStart.getMonth() + 1, 0);
    return { from: toLocalDateInput(targetStart), to: toLocalDateInput(targetEnd) };
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  const spanDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / msPerDay) + 1);
  const nextStart = new Date(start);
  nextStart.setDate(start.getDate() + direction * spanDays);
  const nextEnd = new Date(end);
  nextEnd.setDate(end.getDate() + direction * spanDays);
  return { from: toLocalDateInput(nextStart), to: toLocalDateInput(nextEnd) };
}

export function formatCompactCurrencyCents(cents: number, currency = 'MXN'): string {
  const safe = Number.isFinite(cents) ? cents / 100 : 0;
  if (safe === 0) return '$0';
  if (safe >= 1000000) return `$${(safe / 1000000).toFixed(1)}M`;
  if (safe >= 1000) return `$${(safe / 1000).toFixed(1)}k`;
  try {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(safe);
  } catch {
    return `$${Math.round(safe)}`;
  }
}

export function toLocalDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export type QuickDateRangeKey = 'today' | 'yesterday' | 'last7' | 'thisMonth' | 'custom';

export function computeQuickDateRange(key: Exclude<QuickDateRangeKey, 'custom'>): {
  from: string;
  to: string;
} {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (key === 'today') {
    const iso = toLocalDateInput(today);
    return { from: iso, to: iso };
  }

  if (key === 'yesterday') {
    const yest = new Date(today);
    yest.setDate(today.getDate() - 1);
    const iso = toLocalDateInput(yest);
    return { from: iso, to: iso };
  }

  if (key === 'last7') {
    const start = new Date(today);
    start.setDate(today.getDate() - 6);
    return { from: toLocalDateInput(start), to: toLocalDateInput(today) };
  }

  // thisMonth
  const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  return { from: toLocalDateInput(firstOfMonth), to: toLocalDateInput(today) };
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
  other: 'Otro',
  bank_transfer: 'Transferencia',
  cash_on_delivery: 'Efectivo contra entrega',
  pay_in_store: 'Pago en sucursal',
  stripe: 'Tarjeta (Stripe)',
  mercadopago: 'Mercado Pago',
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  paid: 'Pagado',
  cancelled: 'Cancelado',
  refunded: 'Reembolsado',
  failed: 'Fallido',
};

export const FULFILLMENT_STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Pendiente pago',
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  preparing: 'Preparando',
  ready: 'Listo',
  ready_for_pickup: 'Listo para recoger',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};
