import type { SearchRefinement } from '@shared/types/index';

interface PlpFiltersProps {
  refinements: SearchRefinement[];
  onSelectCategory: (slug: string, selected: boolean) => void;
  onToggleAttribute: (name: string, value: string) => void;
  onSelectBrand: (brand: string, selected: boolean) => void;
}

export function PlpFilters({ refinements, onSelectCategory, onToggleAttribute, onSelectBrand }: PlpFiltersProps) {
  return (
    <div className="space-y-6">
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
                    value.selected ? 'ring-2 ring-gray-900 ring-offset-2' : 'border-gray-300 hover:border-gray-500'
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
                          // Permite deseleccionar una opción tipo radio al volver a pulsarla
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
