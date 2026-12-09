interface QuantityStepperProps {
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  size?: 'sm' | 'md';
  label?: string;
  onChange: (nextQuantity: number) => void;
}

/**
 * Stepper compacto en píldora (`− | <select> | +`).
 * El número central es un `<select>` nativo estilizado para saltar directo a cualquier cantidad
 * dentro del rango `[min, max]` respetando `min_order_qty`, `max_order_qty` y stock ATS.
 */
export function QuantityStepper({
  value,
  min,
  max,
  disabled = false,
  size = 'md',
  label = 'Cantidad',
  onChange,
}: QuantityStepperProps) {
  const safeMin = Math.max(1, min);
  const safeMax = Math.max(0, max);
  const isOutOfRange = disabled || safeMax < safeMin;
  const clampedValue = isOutOfRange ? 0 : Math.min(Math.max(value, safeMin), safeMax);

  const options: number[] = [];
  if (!isOutOfRange) {
    for (let qty = safeMin; qty <= safeMax; qty += 1) {
      options.push(qty);
    }
  }

  const heightClass = size === 'sm' ? 'h-10' : 'h-12';
  const btnWidthClass = size === 'sm' ? 'w-9' : 'w-10';
  const selectWidthClass = size === 'sm' ? 'w-11' : 'w-12';

  return (
    <div
      className={`inline-flex ${heightClass} items-center rounded-full border border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900`}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        disabled={isOutOfRange || clampedValue <= safeMin}
        onClick={() => onChange(Math.max(safeMin, clampedValue - 1))}
        aria-label={`Disminuir ${label.toLowerCase()}`}
        className={`flex h-full ${btnWidthClass} items-center justify-center rounded-l-full text-base font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-neutral-200 dark:hover:bg-neutral-800`}
      >
        −
      </button>

      <select
        aria-label={label}
        disabled={isOutOfRange}
        value={clampedValue}
        onChange={(e) => {
          const parsed = Number.parseInt(e.target.value, 10);
          if (Number.isFinite(parsed)) {
            onChange(Math.min(safeMax, Math.max(safeMin, parsed)));
          }
        }}
        className={`h-full ${selectWidthClass} cursor-pointer appearance-none bg-transparent text-center text-sm font-semibold text-neutral-900 focus:outline-none disabled:cursor-not-allowed disabled:text-neutral-400 dark:text-neutral-100`}
      >
        {isOutOfRange ? (
          <option value={0}>0</option>
        ) : (
          options.map((qty) => (
            <option key={qty} value={qty} className="bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
              {qty}
            </option>
          ))
        )}
      </select>

      <button
        type="button"
        disabled={isOutOfRange || clampedValue >= safeMax}
        onClick={() => onChange(Math.min(safeMax, clampedValue + 1))}
        aria-label={`Aumentar ${label.toLowerCase()}`}
        className={`flex h-full ${btnWidthClass} items-center justify-center rounded-r-full text-base font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-neutral-200 dark:hover:bg-neutral-800`}
      >
        +
      </button>
    </div>
  );
}
