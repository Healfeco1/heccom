import { Link } from 'react-router-dom';

const HUB_CARDS = [
  {
    to: '/admin/catalog/products',
    title: 'Productos',
    description: 'Administrar productos master, standard y variaciones.',
    iconBg: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
      </svg>
    ),
  },
  {
    to: '/admin/catalog/categories',
    title: 'Catálogos',
    description: 'Administrar categorías y navegación del storefront.',
    iconBg: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-6l-2-2H5a2 2 0 0 0-2 2Z" />
      </svg>
    ),
  },
  {
    to: '/admin/catalog/best-sellers',
    title: 'Más vendidos',
    description: 'Ranking real de productos por unidades vendidas, ingresos y categoría.',
    iconBg: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14 2 9.27l6.91-1.01L12 2z" />
      </svg>
    ),
  },
  {
    to: '/admin/catalog/import-export',
    title: 'Importar y Exportar',
    description: 'Exporta, valida (Dry-Run) e importa productos y categorías en JSON/CSV.',
    iconBg: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="17 8 12 3 7 8" />
        <line x1="12" y1="3" x2="12" y2="15" />
      </svg>
    ),
  },
];

export function AdminCatalogHubPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Productos y Catálogos
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Administra los productos, variantes y catálogos del storefront.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {HUB_CARDS.map((card) => (
          <Link
            key={card.to}
            to={card.to}
            className="group flex items-start gap-4 rounded-xl border border-neutral-200 bg-white p-5 transition hover:border-blue-500/50 hover:shadow-md dark:border-white/10 dark:bg-neutral-900 dark:hover:border-blue-400/50"
          >
            <div
              className={`flex h-11 w-11 flex-none items-center justify-center rounded-xl ${card.iconBg}`}
            >
              {card.icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-neutral-900 group-hover:text-blue-600 dark:text-neutral-100 dark:group-hover:text-blue-400">
                  {card.title}
                </h2>
                <span className="text-neutral-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                  →
                </span>
              </div>
              <p className="mt-1 truncate text-sm text-neutral-600 dark:text-neutral-400">
                {card.description}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default AdminCatalogHubPage;
