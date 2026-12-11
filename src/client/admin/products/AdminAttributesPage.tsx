const GLOBAL_ATTRIBUTES = [
  {
    key: 'color',
    label: 'Color',
    displayType: 'Swatch (Imagen o Hex)',
    examples: 'Negro, Amarillo, Blanco, Rosa, Marino, Vino',
  },
  {
    key: 'talla',
    label: 'Talla',
    displayType: 'Botones',
    examples: 'XS, S, M, L, XL',
  },
  {
    key: 'sabor',
    label: 'Sabor',
    displayType: 'Swatch / Botones',
    examples: 'Chocolate, Vainilla, Fresa, Cremosa, Crujiente',
  },
  {
    key: 'tamano',
    label: 'Tamaño',
    displayType: 'Botones',
    examples: '250g, 500g',
  },
  {
    key: 'presentacion',
    label: 'Presentación',
    displayType: 'Botones',
    examples: '300g, 600g, 1 kg, 2 kg',
  },
];

export function AdminAttributesPage() {
  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Variation Attributes
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Atributos globales utilizados para agrupar variantes en productos Master y filtrar en el
          PLP.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
            <tr>
              <th className="px-4 py-3">Atributo</th>
              <th className="px-4 py-3">Clave JSONB</th>
              <th className="px-4 py-3">Tipo de selector</th>
              <th className="px-4 py-3">Valores comunes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
            {GLOBAL_ATTRIBUTES.map((attr) => (
              <tr key={attr.key} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">
                  {attr.label}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-neutral-600 dark:text-neutral-400">
                  {attr.key}
                </td>
                <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">
                  {attr.displayType}
                </td>
                <td className="px-4 py-3 text-xs text-neutral-500 dark:text-neutral-400">
                  {attr.examples}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default AdminAttributesPage;
