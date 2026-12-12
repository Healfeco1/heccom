import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AdminModuleKey } from '@shared/types/index';
import { apiFetch } from '../../core/apiClient';
import { useAdminAuth } from '../auth/AdminAuthContext';
import { useAdminTenant } from '../layout/AdminTenantContext';

const BASE_ADMIN_CARDS: Array<{
  to: string;
  title: string;
  description: string;
  module: AdminModuleKey;
  iconBg: string;
  icon: React.ReactNode;
}> = [
  {
    to: '/admin/organization/users',
    title: 'Usuarios',
    description: 'Crea administradores, promueve clientes, asigna roles y controla accesos.',
    module: 'users_roles',
    iconBg: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    to: '/admin/organization/roles',
    title: 'Roles y Permisos',
    description: 'Configura permisos de lectura y escritura por módulo para cada rol del BM.',
    module: 'users_roles',
    iconBg: 'bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    ),
  },
  {
    to: '/admin/system-objects',
    title: 'System Object Types',
    description: 'Define atributos personalizados dinámicos para Product, Order, Basket y SitePreferences.',
    module: 'settings',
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
    module: 'settings',
    iconBg: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
      </svg>
    ),
  },
];

const REPLICATION_CARD = {
  to: '/admin/replication',
  title: 'Data Replication',
  description: 'Sincronización bidireccional (Dev ↔ Prod) de catálogo, preferencias, CMS y Storage.',
  module: 'replication' as AdminModuleKey,
  iconBg: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  icon: (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M17 2l4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="M7 22l-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    </svg>
  ),
};

export function AdminAdministrationHubPage() {
  const { tenantSlug } = useAdminTenant();
  const { adminUser } = useAdminAuth();
  const [replicationEnabled, setReplicationEnabled] = useState(false);

  const canRead = (mod: AdminModuleKey) =>
    adminUser?.role === 'super_admin' || Boolean(adminUser?.permissions?.[mod]?.read);

  useEffect(() => {
    if (!canRead('replication')) {
      setReplicationEnabled(false);
      return;
    }
    let active = true;
    apiFetch<{ enabled?: boolean }>('/admin/replication/status', {
      headers: { 'x-tenant-slug': tenantSlug },
    })
      .then((res) => {
        if (active) setReplicationEnabled(Boolean(res?.enabled));
      })
      .catch(() => {
        if (active) setReplicationEnabled(false);
      });
    return () => {
      active = false;
    };
  }, [tenantSlug, adminUser]);

  const cards = [
    ...BASE_ADMIN_CARDS.filter((c) => canRead(c.module)),
    ...(replicationEnabled && canRead('replication') ? [REPLICATION_CARD] : []),
  ];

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
        {cards.map((card) => (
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
