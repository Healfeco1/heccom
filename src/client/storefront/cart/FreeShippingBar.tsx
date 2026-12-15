import { computeFreeShippingProgress } from './freeShippingHelper';

interface FreeShippingBarProps {
  subtotalCents: number;
  freeShippingMinCents: number | null | undefined;
  deliveryEnabled?: boolean;
  currency?: string;
  locale?: string;
  compact?: boolean;
}

export function FreeShippingBar({
  subtotalCents,
  freeShippingMinCents,
  deliveryEnabled = true,
  currency = 'MXN',
  locale = 'es-MX',
  compact = false,
}: FreeShippingBarProps) {
  const progress = computeFreeShippingProgress({
    subtotalCents,
    freeShippingMinCents,
    deliveryEnabled,
    currency,
    locale,
  });

  if (!progress.enabled) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-xl border ${
        progress.qualified
          ? 'border-emerald-200 bg-emerald-50/80 dark:border-emerald-900/60 dark:bg-emerald-950/30'
          : 'border-neutral-200 bg-neutral-50/80 dark:border-neutral-800 dark:bg-neutral-900/60'
      } ${compact ? 'px-3 py-2' : 'px-4 py-3'}`}
    >
      <p
        className={`${compact ? 'text-[11px]' : 'text-xs'} font-medium ${
          progress.qualified
            ? 'text-emerald-800 dark:text-emerald-300'
            : 'text-neutral-700 dark:text-neutral-200'
        }`}
      >
        {progress.qualified ? (
          <>¡Felicidades! Tienes envío GRATIS en este pedido</>
        ) : (
          <>
            Te faltan <strong className="font-semibold">{progress.formattedRemaining}</strong> para
            envío GRATIS
          </>
        )}
      </p>
      <div
        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"
        aria-hidden="true"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            progress.qualified ? 'bg-emerald-500' : 'bg-neutral-900 dark:bg-white'
          }`}
          style={{
            width: `${progress.percent}%`,
            ...(!progress.qualified ? { backgroundColor: 'var(--brand-primary, #111827)' } : {}),
          }}
        />
      </div>
    </div>
  );
}

export default FreeShippingBar;
