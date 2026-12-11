import { Link } from 'react-router-dom';

const ADMIN_CARDS = [
  {
    to: '/admin/system-objects',
    title: 'System Object Types',
    description: 'Define atributos personalizados dinámicos para Product, Order, Basket y SitePreferences.',
    iconBg: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <polyline points="16 18 22 12 16 6" />
        <polyline points="8 6 2 12 8 18" />
      </svg>
    ),
  },
  {
    to: '/admin/preferences',
    title: 'Configuración general',
    description: 'Parámetros globales, branding, contacto y reglas operativas de la tienda.',
    iconBg: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
      </svg>
    ),
  },
];

export function AdminAdministrationHubPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Administration
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Herramientas de desarrollo de sitio y configuración operativa.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {ADMIN_CARDS.map((card) => (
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
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                {card.description}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default AdminAdministrationHubPage;
