import { Link } from 'react-router-dom';

const SECTIONS = [
  {
    title: 'Productos y Catálogos',
    to: '/admin/catalog',
    links: [
      { to: '/admin/catalog/products', label: 'Productos' },
      { to: '/admin/catalog/categories', label: 'Catálogos' },
      { to: '/admin/catalog/import-export', label: 'Importar y Exportar' },
    ],
  },
  {
    title: 'Clientes',
    to: '/admin/customers',
    links: [
      { to: '/admin/customers', label: 'Clientes' },
      { to: '/admin/customers/groups', label: 'Grupos de clientes' },
      { to: '/admin/customers/import-export', label: 'Importar y Exportar' },
    ],
  },
  {
    title: 'Contenido',
    to: '/admin/content',
    links: [
      { to: '/admin/content/assets', label: 'Content Assets / Slots' },
      { to: '/admin/content/media', label: 'Media Library' },
      { to: '/admin/content/import-export', label: 'Importar y Exportar' },
    ],
  },
  {
    title: 'Pedidos',
    to: '/admin/ordering',
    links: [
      { to: '/admin/orders', label: 'Pedidos' },
      { to: '/admin/ordering/shipping-methods', label: 'Métodos de envío' },
      { to: '/admin/ordering/payment-methods', label: 'Métodos de pago' },
      { to: '/admin/ordering/import-export', label: 'Importar y Exportar' },
    ],
  },
  {
    title: 'Marketing Online',
    to: '/admin/marketing',
    links: [
      { to: '/admin/coupons', label: 'Cupones' },
      { to: '/admin/marketing/banners', label: 'Banners / Content Slots' },
      { to: '/admin/marketing/import-export', label: 'Importar y Exportar' },
    ],
  },
  {
    title: 'Preferencias del Sitio',
    to: '/admin/preferences',
    links: [{ to: '/admin/preferences', label: 'Preferencias generales' }],
  },
  {
    title: 'Feedback y Tickets',
    to: '/admin/feedback',
    links: [{ to: '/admin/feedback', label: 'Feedback y Tickets' }],
  },
];

export function AdminMerchantToolsHubPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Merchant Tools
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Acceso centralizado a todos los módulos operativos de tu tienda.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((sec) => (
          <div
            key={sec.title}
            className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900"
          >
            <Link
              to={sec.to}
              className="group flex items-center justify-between border-b border-neutral-200 pb-2 text-sm font-semibold text-neutral-900 transition hover:text-blue-600 dark:border-white/10 dark:text-neutral-100 dark:hover:text-blue-400"
            >
              <span>{sec.title}</span>
              <span className="text-xs text-neutral-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                ›
              </span>
            </Link>
            <ul className="mt-2.5 space-y-1">
              {sec.links.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="block py-1 text-sm text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

export default AdminMerchantToolsHubPage;
