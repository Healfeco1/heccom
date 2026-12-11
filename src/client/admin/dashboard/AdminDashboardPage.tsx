import { Link } from 'react-router-dom';
import { useAdminTenant } from '../layout/AdminTenantContext';

export function AdminDashboardPage() {
  const { tenantSlug } = useAdminTenant();

  return (
    <section className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
          Business Manager
        </p>
        <h1 className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Dashboard
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Resumen general de tu tienda. Usa la barra superior (Merchant Tools / Administration) para
          configurar preferencias, catálogo, cupones y pedidos.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Pedidos hoy', value: '—', hint: 'Próximamente en módulo Pedidos' },
          { label: 'Productos activos', value: '—', hint: 'Próximamente en módulo Catálogo' },
          { label: 'Cupones vigentes', value: '1', hint: 'BIENVENIDO10 activo' },
          { label: 'Estado de tienda', value: 'Activa', hint: `Tenant: ${tenantSlug}` },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900"
          >
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
              {card.value}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{card.hint}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-neutral-900">
        <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
          Accesos rápidos
        </h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            to="/admin/preferences"
            className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            Abrir Site Preferences
          </Link>
          <a
            href={`/?tenant=${encodeURIComponent(tenantSlug)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-800 transition hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
          >
            Ver tienda en vivo ↗
          </a>
        </div>
      </div>
    </section>
  );
}

export default AdminDashboardPage;
