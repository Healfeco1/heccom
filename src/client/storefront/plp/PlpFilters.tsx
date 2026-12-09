import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { SearchRefinement } from '@shared/types/index';

export interface PlpFiltersSharedProps {
  refinements: SearchRefinement[];
  minPrice: string;
  maxPrice: string;
  onSaleOnly: boolean;
  onSelectCategory: (slug: string, selected: boolean) => void;
  onToggleAttribute: (name: string, value: string) => void;
  onSelectBrand: (brand: string, selected: boolean) => void;
  onApplyPriceRange: (min: string, max: string) => void;
  onToggleOnSale: (checked: boolean) => void;
}

function ChevronDownIcon({ open }: { open: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function PriceFilterForm({
  minPrice,
  maxPrice,
  onApply,
}: {
  minPrice: string;
  maxPrice: string;
  onApply: (min: string, max: string) => void;
}) {
  const [minInput, setMinInput] = useState(minPrice);
  const [maxInput, setMaxInput] = useState(maxPrice);

  useEffect(() => {
    setMinInput(minPrice);
    setMaxInput(maxPrice);
  }, [minPrice, maxPrice]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onApply(minInput, maxInput);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-neutral-600 dark:text-neutral-400">
          Mínimo
          <input
            type="number"
            min={0}
            inputMode="numeric"
            value={minInput}
            onChange={(e) => setMinInput(e.target.value)}
            placeholder="$0"
            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          />
        </label>
        <label className="block text-xs text-neutral-600 dark:text-neutral-400">
          Máximo
          <input
            type="number"
            min={0}
            inputMode="numeric"
            value={maxInput}
            onChange={(e) => setMaxInput(e.target.value)}
            placeholder="$2000"
            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          />
        </label>
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          className="flex-1 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          Aplicar
        </button>
        {(minPrice || maxPrice) && (
          <button
            type="button"
            onClick={() => onApply('', '')}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            Limpiar
          </button>
        )}
      </div>
    </form>
  );
}

function RefinementOptions({
  refinement,
  onSelectCategory,
  onToggleAttribute,
  onSelectBrand,
  onAfterSelect,
}: {
  refinement: SearchRefinement;
  onSelectCategory: (slug: string, selected: boolean) => void;
  onToggleAttribute: (name: string, value: string) => void;
  onSelectBrand: (brand: string, selected: boolean) => void;
  onAfterSelect?: () => void;
}) {
  if (refinement.type === 'attribute' && refinement.id === 'color') {
    return (
      <div className="flex flex-wrap gap-2">
        {refinement.values.map((value) => (
          <button
            key={value.value}
            type="button"
            title={`${value.label} (${value.count})`}
            aria-label={`${value.label} (${value.count})`}
            aria-pressed={value.selected}
            onClick={() => onToggleAttribute(refinement.id, value.value)}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              value.selected
                ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:border-neutral-500'
            }`}
          >
            <span
              className="h-3.5 w-3.5 rounded-full border border-black/15"
              style={{ backgroundColor: value.swatchHex ?? '#d1d5db' }}
            />
            <span>{value.label}</span>
            <span className={value.selected ? 'text-white/70 dark:text-neutral-900/70' : 'text-neutral-400 dark:text-neutral-500'}>
              {value.count}
            </span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <ul className="max-h-60 space-y-1 overflow-y-auto">
      {refinement.values.map((value) => {
        const handle = () => {
          if (refinement.type === 'category') {
            onSelectCategory(value.value, value.selected);
            onAfterSelect?.();
          } else if (refinement.type === 'brand') {
            onSelectBrand(value.value, value.selected);
            onAfterSelect?.();
          } else {
            onToggleAttribute(refinement.id, value.value);
          }
        };

        return (
          <li key={value.value}>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-neutral-800">
              <input
                type={refinement.type === 'attribute' ? 'checkbox' : 'radio'}
                checked={value.selected}
                onChange={handle}
                onClick={() => {
                  if (refinement.type !== 'attribute' && value.selected) handle();
                }}
                className="h-4 w-4 accent-gray-900"
              />
              <span className="flex-1">{value.label}</span>
              <span className="text-xs text-neutral-400 dark:text-neutral-500">{value.count}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Barra horizontal de filtros para desktop (dropdowns individuales + pill "Solo en oferta").
 */
export function PlpFilterBar(props: PlpFiltersSharedProps) {
  const {
    refinements,
    minPrice,
    maxPrice,
    onSaleOnly,
    onSelectCategory,
    onToggleAttribute,
    onSelectBrand,
    onApplyPriceRange,
    onToggleOnSale,
  } = props;

  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openDropdown) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenDropdown(null);
    };

    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openDropdown]);

  const toggle = (id: string) => setOpenDropdown((prev) => (prev === id ? null : id));
  const hasPriceFilter = Boolean(minPrice || maxPrice);

  const categoryRefinement = refinements.find((r) => r.type === 'category');
  const otherRefinements = refinements.filter((r) => r.type !== 'category');

  const renderRefinementDropdown = (refinement: SearchRefinement) => {
    const selectedCount = refinement.values.filter((v) => v.selected).length;
    const isOpen = openDropdown === refinement.id;

    return (
      <div key={refinement.id} className="relative">
        <button
          type="button"
          onClick={() => toggle(refinement.id)}
          aria-expanded={isOpen}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
            selectedCount > 0 || isOpen
              ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white/30 dark:bg-white/15 dark:text-white'
              : 'border-neutral-300 bg-white text-neutral-800 hover:border-neutral-500 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white/30'
          }`}
        >
          <span>{refinement.label}</span>
          {selectedCount > 0 && (
            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-white/20 px-1 text-[10px] font-bold text-white">
              {selectedCount}
            </span>
          )}
          <ChevronDownIcon open={isOpen} />
        </button>

        {isOpen && (
          <div className="absolute left-0 top-full z-30 mt-2 w-64 rounded-2xl border border-neutral-200 bg-white p-3 shadow-xl dark:border-white/15 dark:bg-neutral-900">
            <RefinementOptions
              refinement={refinement}
              onSelectCategory={onSelectCategory}
              onToggleAttribute={onToggleAttribute}
              onSelectBrand={onSelectBrand}
              onAfterSelect={() => setOpenDropdown(null)}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div ref={barRef} className="hidden flex-wrap items-center gap-2 lg:flex">
      {categoryRefinement && renderRefinementDropdown(categoryRefinement)}

      {/* Dropdown de Precio */}
      <div className="relative">
        <button
          type="button"
          onClick={() => toggle('price')}
          aria-expanded={openDropdown === 'price'}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
            hasPriceFilter || openDropdown === 'price'
              ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white/30 dark:bg-white/15 dark:text-white'
              : 'border-neutral-300 bg-white text-neutral-800 hover:border-neutral-500 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white/30'
          }`}
        >
          <span>Precio</span>
          {hasPriceFilter && (
            <span className="h-2 w-2 rounded-full bg-white" aria-hidden="true" />
          )}
          <ChevronDownIcon open={openDropdown === 'price'} />
        </button>

        {openDropdown === 'price' && (
          <div className="absolute left-0 top-full z-30 mt-2 w-64 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-white/15 dark:bg-neutral-900">
            <p className="mb-2 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
              Rango de precio ($ MXN)
            </p>
            <PriceFilterForm
              minPrice={minPrice}
              maxPrice={maxPrice}
              onApply={(min, max) => {
                onApplyPriceRange(min, max);
                setOpenDropdown(null);
              }}
            />
          </div>
        )}
      </div>

      {otherRefinements.map(renderRefinementDropdown)}

      {/* Pill toggle directo: Solo en oferta */}
      <button
        type="button"
        aria-pressed={onSaleOnly}
        onClick={() => onToggleOnSale(!onSaleOnly)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
          onSaleOnly
            ? 'border-red-600 bg-red-50 text-red-700 dark:border-red-500 dark:bg-red-950/50 dark:text-red-300'
            : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-neutral-500'
        }`}
      >
        <span>Solo en oferta</span>
      </button>
    </div>
  );
}

/**
 * Drawer lateral/inferior de filtros para móvil (< lg).
 */
export function PlpMobileFilterDrawer(
  props: PlpFiltersSharedProps & {
    isOpen: boolean;
    onClose: () => void;
    onClearAll: () => void;
    hasFilters: boolean;
  }
) {
  const {
    isOpen,
    onClose,
    onClearAll,
    hasFilters,
    refinements,
    minPrice,
    maxPrice,
    onSaleOnly,
    onSelectCategory,
    onToggleAttribute,
    onSelectBrand,
    onApplyPriceRange,
    onToggleOnSale,
  } = props;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Filtros de catálogo"
      className="fixed inset-0 z-50 flex items-end justify-end bg-black/40 lg:hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl dark:bg-neutral-900 sm:h-full sm:max-h-none sm:max-w-sm sm:rounded-none">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4 dark:border-neutral-800">
          <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">Filtros</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2.5 py-1 text-sm text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
          >
            Cerrar
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-800/60">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-neutral-900 dark:text-neutral-100">
              <input
                type="checkbox"
                checked={onSaleOnly}
                onChange={(e) => onToggleOnSale(e.target.checked)}
                className="h-4 w-4 accent-red-600"
              />
              <span>Solo en oferta</span>
            </label>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Precio ($ MXN)
            </legend>
            <PriceFilterForm
              minPrice={minPrice}
              maxPrice={maxPrice}
              onApply={(min, max) => {
                onApplyPriceRange(min, max);
                onClose();
              }}
            />
          </fieldset>

          {refinements.map((refinement) => (
            <fieldset
              key={refinement.id}
              className="border-t border-neutral-200 pt-4 dark:border-white/10"
            >
              <legend className="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                {refinement.label}
              </legend>
              <RefinementOptions
                refinement={refinement}
                onSelectCategory={onSelectCategory}
                onToggleAttribute={onToggleAttribute}
                onSelectBrand={onSelectBrand}
              />
            </fieldset>
          ))}
        </div>

        <div className="flex gap-2 border-t border-neutral-200 px-5 py-3 dark:border-white/10">
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                onClearAll();
                onClose();
              }}
              className="rounded-full border border-neutral-300 px-4 py-2.5 text-sm font-medium text-neutral-700 dark:border-white/15 dark:text-neutral-200"
            >
              Limpiar
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-full bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-white dark:bg-white dark:text-neutral-900"
          >
            Ver resultados
          </button>
        </div>
      </div>
    </div>
  );
}
