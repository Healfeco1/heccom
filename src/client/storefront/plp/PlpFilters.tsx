import { useEffect, useState, type FormEvent } from 'react';
import type { SearchRefinement } from '@shared/types/index';

interface PlpFiltersProps {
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

export function PlpFilters({
  refinements,
  minPrice,
  maxPrice,
  onSaleOnly,
  onSelectCategory,
  onToggleAttribute,
  onSelectBrand,
  onApplyPriceRange,
  onToggleOnSale,
}: PlpFiltersProps) {
  const [minInput, setMinInput] = useState(minPrice);
  const [maxInput, setMaxInput] = useState(maxPrice);

  useEffect(() => {
    setMinInput(minPrice);
    setMaxInput(maxPrice);
  }, [minPrice, maxPrice]);

  const handlePriceSubmit = (event: FormEvent) => {
    event.preventDefault();
    onApplyPriceRange(minInput, maxInput);
  };

  return (
    <div className="space-y-6">
      {/* Solo en oferta */}
      <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-900">
          <input
            type="checkbox"
            checked={onSaleOnly}
            onChange={(e) => onToggleOnSale(e.target.checked)}
            className="h-4 w-4 accent-red-600"
          />
          <span>Solo en oferta</span>
        </label>
      </div>

      {/* Rango de precio */}
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-gray-900">Precio ($ MXN)</legend>
        <form onSubmit={handlePriceSubmit} className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={minInput}
              onChange={(e) => setMinInput(e.target.value)}
              placeholder="Mín"
              aria-label="Precio mínimo"
              className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm"
            />
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={maxInput}
              onChange={(e) => setMaxInput(e.target.value)}
              placeholder="Máx"
              aria-label="Precio máximo"
              className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50"
          >
            Aplicar precio
          </button>
        </form>
      </fieldset>

      {refinements.map((refinement) => (
        <fieldset key={refinement.id}>
          <legend className="mb-2 text-sm font-semibold text-gray-900">{refinement.label}</legend>

          {refinement.type === 'attribute' && refinement.id === 'color' ? (
            <div className="flex flex-wrap gap-2">
              {refinement.values.map((value) => (
                <button
                  key={value.value}
                  type="button"
                  title={`${value.label} (${value.count})`}
                  aria-label={`${value.label} (${value.count})`}
                  aria-pressed={value.selected}
                  onClick={() => onToggleAttribute(refinement.id, value.value)}
                  className={`h-8 w-8 rounded-full border transition ${
                    value.selected
                      ? 'ring-2 ring-gray-900 ring-offset-2'
                      : 'border-gray-300 hover:border-gray-500'
                  }`}
                  style={{ backgroundColor: value.swatchHex ?? '#d1d5db' }}
                />
              ))}
            </div>
          ) : (
            <ul className="space-y-1.5">
              {refinement.values.map((value) => {
                const handle = () => {
                  if (refinement.type === 'category') onSelectCategory(value.value, value.selected);
                  else if (refinement.type === 'brand') onSelectBrand(value.value, value.selected);
                  else onToggleAttribute(refinement.id, value.value);
                };
                return (
                  <li key={value.value}>
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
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
                      <span className="text-xs text-gray-400">{value.count}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>
      ))}
    </div>
  );
}
