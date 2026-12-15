export interface FreeShippingProgress {
  enabled: boolean;
  qualified: boolean;
  remainingCents: number;
  percent: number;
  formattedRemaining: string;
  formattedThreshold: string;
}

function formatCents(cents: number, currency = 'MXN', locale = 'es-MX'): string {
  const safe = Math.max(0, Math.round(cents)) / 100;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `$${safe.toFixed(2)}`;
  }
}

/**
 * Calcula el progreso hacia el monto mínimo de envío gratis.
 * Retorna `enabled: false` si el tenant no configuró `freeShippingMinCents > 0`
 * o si el envío a domicilio (`deliveryEnabled`) está desactivado.
 */
export function computeFreeShippingProgress(params: {
  subtotalCents: number;
  freeShippingMinCents: number | null | undefined;
  deliveryEnabled?: boolean;
  currency?: string;
  locale?: string;
}): FreeShippingProgress {
  const minCents =
    typeof params.freeShippingMinCents === 'number' && Number.isFinite(params.freeShippingMinCents)
      ? Math.round(params.freeShippingMinCents)
      : 0;
  const deliveryEnabled = params.deliveryEnabled !== false;

  if (!deliveryEnabled || minCents <= 0) {
    return {
      enabled: false,
      qualified: false,
      remainingCents: 0,
      percent: 0,
      formattedRemaining: '',
      formattedThreshold: '',
    };
  }

  const subtotal = Math.max(0, Math.round(params.subtotalCents || 0));
  const remainingCents = Math.max(0, minCents - subtotal);
  const qualified = remainingCents === 0 && subtotal >= minCents;
  const percent = qualified ? 100 : Math.min(99, Math.max(0, Math.round((subtotal / minCents) * 100)));

  return {
    enabled: true,
    qualified,
    remainingCents,
    percent,
    formattedRemaining: formatCents(remainingCents, params.currency, params.locale),
    formattedThreshold: formatCents(minCents, params.currency, params.locale),
  };
}
