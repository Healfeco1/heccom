import type { ProductAttributeGroup } from '@shared/types/index';

interface VariantSelectorProps {
  groups: ProductAttributeGroup[];
  disabled?: boolean;
  onSelect: (attribute: string, value: string) => void;
}

export function VariantSelector({ groups, disabled, onSelect }: VariantSelectorProps) {
  return (
    <div className="space-y-5">
      {groups.map((group) => {
        const selected = group.values.find((v) => v.selected);
        return (
          <fieldset key={group.id} disabled={disabled}>
            <legend className="mb-2 text-sm font-medium text-neutral-900 dark:text-neutral-100">
              {group.label}:{' '}
              <span className="font-normal text-neutral-600 dark:text-neutral-400">
                {selected?.label}
              </span>
            </legend>

            <div className="flex flex-wrap gap-2">
              {group.values.map((value) => {
                const state = `${value.selected ? ' seleccionado' : ''}${value.inStock ? '' : ' (agotado)'}`;

                if (group.displayType === 'swatch') {
                  return (
                    <button
                      key={value.value}
                      type="button"
                      disabled={!value.selectable}
                      aria-pressed={value.selected}
                      aria-label={`${value.label}${state}`}
                      title={`${value.label}${value.inStock ? '' : ' · agotado'}`}
                      onClick={() => onSelect(group.id, value.value)}
                      className={`relative h-9 w-9 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-30 ${
                        value.selected
                          ? 'ring-2 ring-neutral-900 ring-offset-2 dark:ring-white dark:ring-offset-neutral-950'
                          : 'border-neutral-300 hover:border-neutral-500 dark:border-white/25 dark:hover:border-white/50'
                      } ${value.inStock ? '' : 'opacity-40'}`}
                      style={{ backgroundColor: value.swatchHex ?? '#d1d5db' }}
                    >
                      {!value.inStock && (
                        <span aria-hidden className="absolute left-1/2 top-0 h-full w-px rotate-45 bg-gray-500" />
                      )}
                    </button>
                  );
                }

                return (
                  <button
                    key={value.value}
                    type="button"
                    disabled={!value.selectable}
                    aria-pressed={value.selected}
                    aria-label={`${value.label}${state}`}
                    onClick={() => onSelect(group.id, value.value)}
                      className={`min-w-12 rounded-lg border px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-30 ${
                        value.selected
                          ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                          : 'border-neutral-300 bg-white text-neutral-800 hover:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-neutral-500'
                      } ${value.inStock ? '' : 'line-through decoration-neutral-400'}`}
                  >
                    {value.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
