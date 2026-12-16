import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import type { AdminModuleKey } from '@shared/types/index';
import { apiFetch } from '../../core/apiClient';
import { ThemeToggle } from '../../core/theme/ThemeToggle';
import { useAdminAuth } from '../auth/AdminAuthContext';
import { AdminBreadcrumbProvider, useAdminBreadcrumb } from './AdminBreadcrumbContext';
import { useAdminTenant } from './AdminTenantContext';

interface BmModuleLink {
  to: string;
  label: string;
  section: 'Merchant Tools' | 'Administration';
  group: string;
  keywords: string;
  module?: AdminModuleKey;
}

interface BmMenuGroup {
  group: string;
  to: string;
  module?: AdminModuleKey;
  icon: (className: string) => ReactNode;
  items: BmModuleLink[];
}

const MERCHANT_TOOLS_GROUPS: BmMenuGroup[] = [
  {
    group: 'Productos y Catálogos',
    to: '/admin/catalog',
    module: 'catalog',
    icon: (cls) => (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
      </svg>
    ),
    items: [
      {
        to: '/admin/catalog/products',
        label: 'Productos',
        section: 'Merchant Tools',
        group: 'Productos y Catálogos',
        keywords: 'productos products sku variantes master standard buscar inventario',
      },
      {
        to: '/admin/catalog/categories',
        label: 'Catálogos',
        section: 'Merchant Tools',
        group: 'Productos y Catálogos',
        keywords: 'catalogos categorias storefront menu navegacion',
      },
      {
        to: '/admin/catalog/best-sellers',
        label: 'Más vendidos',
        section: 'Merchant Tools',
        group: 'Productos y Catálogos',
        keywords: 'mas vendidos best sellers ranking ventas unidades ingresos top',
      },
      {
        to: '/admin/catalog/import-export',
        label: 'Importar y Exportar',
        section: 'Merchant Tools',
        group: 'Productos y Catálogos',
        keywords: 'importar exportar productos catalogos json csv',
      },
    ],
  },
  {
    group: 'Clientes',
    to: '/admin/customers',
    module: 'customers',
    icon: (cls) => (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
    items: [
      {
        to: '/admin/customers',
        label: 'Clientes',
        section: 'Merchant Tools',
        group: 'Clientes',
        keywords: 'clientes customers cuentas usuarios direcciones',
      },
      {
        to: '/admin/customers/groups',
        label: 'Grupos de clientes',
        section: 'Merchant Tools',
        group: 'Clientes',
        keywords: 'grupos clientes vip mayoristas frecuentes',
      },
      {
        to: '/admin/reviews',
        label: 'Opiniones y reseñas',
        section: 'Merchant Tools',
        group: 'Clientes',
        keywords: 'opiniones resenas reviews calificaciones estrellas moderacion',
      },
      {
        to: '/admin/customers/import-export',
        label: 'Importar y Exportar',
        section: 'Merchant Tools',
        group: 'Clientes',
        keywords: 'importar exportar clientes grupos json csv',
      },
    ],
  },
  {
    group: 'Contenido',
    to: '/admin/content',
    module: 'cms',
    icon: (cls) => (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
      </svg>
    ),
    items: [
      {
        to: '/admin/content/assets',
        label: 'Content Assets / Slots',
        section: 'Merchant Tools',
        group: 'Contenido',
        keywords: 'content assets slots html bloques contenido',
      },
      {
        to: '/admin/content/media',
        label: 'Media Library',
        section: 'Merchant Tools',
        group: 'Contenido',
        keywords: 'media library imagenes fotos carpetas subir uploads',
      },
      {
        to: '/admin/content/import-export',
        label: 'Importar y Exportar',
        section: 'Merchant Tools',
        group: 'Contenido',
        keywords: 'importar exportar contenido content assets slots json',
      },
    ],
  },
  {
    group: 'Pedidos',
    to: '/admin/ordering',
    module: 'orders',
    icon: (cls) => (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
        <rect x="9" y="3" width="6" height="4" rx="1" />
        <path d="M9 12h6M9 16h4" />
      </svg>
    ),
    items: [
      {
        to: '/admin/orders',
        label: 'Pedidos',
        section: 'Merchant Tools',
        group: 'Pedidos',
        keywords: 'pedidos ordenes ventas checkout',
      },
      {
        to: '/admin/ordering/shipping-methods',
        label: 'Métodos de envío',
        section: 'Merchant Tools',
        group: 'Pedidos',
        keywords: 'envios shipping metodos entrega estandar express pickup',
      },
      {
        to: '/admin/ordering/payment-methods',
        label: 'Métodos de pago',
        section: 'Merchant Tools',
        group: 'Pedidos',
        keywords: 'pagos payment spei clabe efectivo tarjeta',
      },
      {
        to: '/admin/ordering/import-export',
        label: 'Importar y Exportar',
        section: 'Merchant Tools',
        group: 'Pedidos',
        keywords: 'exportar pedidos ordenes json csv',
      },
    ],
  },
  {
    group: 'Marketing Online',
    to: '/admin/marketing',
    module: 'cms',
    icon: (cls) => (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
        <path d="M13 5v2M13 17v2M13 11v2" />
      </svg>
    ),
    items: [
      {
        to: '/admin/marketing/banners',
        label: 'Banners / Content Slots',
        section: 'Merchant Tools',
        group: 'Marketing Online',
        keywords: 'banners anuncios barra superior promo slots marketing',
      },
      {
        to: '/admin/marketing/import-export',
        label: 'Importar y Exportar',
        section: 'Merchant Tools',
        group: 'Marketing Online',
        keywords: 'importar exportar cupones marketing json csv',
      },
    ],
  },
  {
    group: 'Preferencias del Sitio',
    to: '/admin/preferences',
    module: 'settings',
    icon: (cls) => (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
      </svg>
    ),
    items: [
      {
        to: '/admin/preferences',
        label: 'Preferencias generales',
        section: 'Merchant Tools',
        group: 'Preferencias del Sitio',
        keywords: 'preferencias generales settings configuracion branding footer spei pagos',
      },
    ],
  },
  {
    group: 'Feedback y Tickets',
    to: '/admin/feedback',
    module: 'orders',
    icon: (cls) => (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
    items: [
      {
        to: '/admin/feedback',
        label: 'Feedback y Tickets',
        section: 'Merchant Tools',
        group: 'Feedback y Tickets',
        keywords: 'feedback tickets bugs errores qa sugerencias satisfaccion opiniones soporte',
      },
    ],
  },
];

const ADMINISTRATION_GROUPS: BmMenuGroup[] = [
  {
    group: 'Organización',
    to: '/admin/organization/users',
    module: 'users_roles',
    icon: (cls) => (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
    items: [
      {
        to: '/admin/organization/users',
        label: 'Usuarios',
        section: 'Administration',
        group: 'Organización',
        keywords: 'usuarios users organizacion administradores promover permisos acceso bm',
        module: 'users_roles',
      },
      {
        to: '/admin/organization/roles',
        label: 'Roles y Permisos',
        section: 'Administration',
        group: 'Organización',
        keywords: 'roles permisos rbac super_admin store_admin merchandiser support organizacion',
        module: 'users_roles',
      },
    ],
  },
  {
    group: 'Desarrollo del Sitio',
    to: '/admin/administration',
    module: 'settings',
    icon: (cls) => (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <polyline points="16 18 22 12 16 6" />
        <polyline points="8 6 2 12 8 18" />
      </svg>
    ),
    items: [
      {
        to: '/admin/system-objects',
        label: 'System Object Types',
        section: 'Administration',
        group: 'Desarrollo del Sitio',
        keywords: 'system object types desarrollo sitio atributos personalizados custom attributes schema',
        module: 'settings',
      },
      {
        to: '/admin/system-objects/import-export',
        label: 'Importar y Exportar',
        section: 'Administration',
        group: 'Desarrollo del Sitio',
        keywords: 'importar exportar system object types atributos json',
        module: 'settings',
      },
    ],
  },
  {
    group: 'Operaciones',
    to: '/admin/administration',
    icon: (cls) => (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
      </svg>
    ),
    items: [
      {
        to: '/admin/preferences',
        label: 'Configuración general',
        section: 'Administration',
        group: 'Operaciones',
        keywords: 'operaciones configuracion general preferencias',
        module: 'settings',
      },
    ],
  },
];

const DATA_REPLICATION_LINK: BmModuleLink = {
  to: '/admin/replication',
  label: 'Data Replication',
  section: 'Administration',
  group: 'Operaciones',
  keywords: 'data replication replicacion dev prod promote refresh sync sincronizacion storage',
  module: 'replication',
};

type OpenDropdown = 'merchant' | 'admin' | null;

interface BreadcrumbCrumb {
  label: string;
  to?: string;
}

function resolveBreadcrumbs(pathname: string, tailLabel: string | null): BreadcrumbCrumb[] {
  if (pathname === '/admin/merchant-tools') {
    return [{ label: 'Merchant Tools' }];
  }
  if (pathname.startsWith('/admin/preferences') || pathname.startsWith('/admin/settings')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Preferencias del Sitio' },
    ];
  }
  if (pathname === '/admin/catalog') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Productos y Catálogos' },
    ];
  }
  if (pathname === '/admin/catalog/products') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Productos y Catálogos', to: '/admin/catalog' },
      { label: 'Productos' },
    ];
  }
  if (pathname === '/admin/catalog/products/new') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Productos y Catálogos', to: '/admin/catalog' },
      { label: 'Productos', to: '/admin/catalog/products' },
      { label: tailLabel || 'Nuevo producto' },
    ];
  }
  if (pathname.startsWith('/admin/catalog/products/')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Productos y Catálogos', to: '/admin/catalog' },
      { label: 'Productos', to: '/admin/catalog/products' },
      { label: tailLabel || 'Editar producto' },
    ];
  }
  if (pathname.startsWith('/admin/catalog/categories')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Productos y Catálogos', to: '/admin/catalog' },
      { label: 'Catálogos' },
    ];
  }
  if (pathname === '/admin/catalog/import-export') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Productos y Catálogos', to: '/admin/catalog' },
      { label: 'Importar y Exportar' },
    ];
  }
  if (pathname === '/admin/customers') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Clientes' },
    ];
  }
  if (pathname === '/admin/customers/groups') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Clientes', to: '/admin/customers' },
      { label: 'Grupos de clientes' },
    ];
  }
  if (pathname === '/admin/customers/import-export') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Clientes', to: '/admin/customers' },
      { label: 'Importar y Exportar' },
    ];
  }
  if (pathname.startsWith('/admin/customers/')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Clientes', to: '/admin/customers' },
      { label: tailLabel || 'Detalle de cliente' },
    ];
  }
  if (pathname === '/admin/ordering') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Pedidos' },
    ];
  }
  if (pathname === '/admin/reviews') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Opiniones' },
    ];
  }
  if (pathname === '/admin/orders') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Pedidos' },
    ];
  }
  if (pathname.startsWith('/admin/orders/')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Pedidos', to: '/admin/orders' },
      { label: tailLabel || 'Detalle de pedido' },
    ];
  }
  if (pathname.startsWith('/admin/ordering/shipping-methods')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Pedidos', to: '/admin/ordering' },
      { label: 'Métodos de envío' },
    ];
  }
  if (pathname.startsWith('/admin/ordering/payment-methods')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Pedidos', to: '/admin/ordering' },
      { label: 'Métodos de pago' },
    ];
  }
  if (pathname === '/admin/ordering/import-export') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Pedidos', to: '/admin/ordering' },
      { label: 'Importar y Exportar' },
    ];
  }
  if (pathname === '/admin/content') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Contenido' },
    ];
  }
  if (pathname === '/admin/content/assets') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Contenido', to: '/admin/content' },
      { label: 'Content Assets / Slots' },
    ];
  }
  if (pathname.startsWith('/admin/content/assets/')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Contenido', to: '/admin/content' },
      { label: 'Content Assets / Slots', to: '/admin/content/assets' },
      { label: tailLabel || decodeURIComponent(pathname.slice('/admin/content/assets/'.length)) },
    ];
  }
  if (pathname.startsWith('/admin/content/media')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Contenido', to: '/admin/content' },
      { label: 'Media Library' },
    ];
  }
  if (pathname === '/admin/content/import-export') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Contenido', to: '/admin/content' },
      { label: 'Importar y Exportar' },
    ];
  }
  if (pathname === '/admin/marketing') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Marketing Online' },
    ];
  }
  if (pathname.startsWith('/admin/marketing/banners')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Marketing Online', to: '/admin/marketing' },
      { label: 'Banners / Content Slots' },
    ];
  }
  if (pathname === '/admin/marketing/import-export') {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Marketing Online', to: '/admin/marketing' },
      { label: 'Importar y Exportar' },
    ];
  }
  if (pathname.startsWith('/admin/coupons')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Marketing Online', to: '/admin/marketing' },
      { label: 'Cupones' },
    ];
  }
  if (pathname.startsWith('/admin/feedback')) {
    return [
      { label: 'Merchant Tools', to: '/admin/merchant-tools' },
      { label: 'Feedback y Tickets' },
    ];
  }
  if (pathname === '/admin/administration') {
    return [{ label: 'Administration' }];
  }
  if (pathname === '/admin/system-objects') {
    return [
      { label: 'Administration', to: '/admin/administration' },
      { label: 'Desarrollo del Sitio', to: '/admin/administration' },
      { label: 'System Object Types' },
    ];
  }
  if (pathname === '/admin/system-objects/import-export') {
    return [
      { label: 'Administration', to: '/admin/administration' },
      { label: 'Desarrollo del Sitio', to: '/admin/administration' },
      { label: 'Importar y Exportar' },
    ];
  }
  if (pathname === '/admin/replication') {
    return [
      { label: 'Administration', to: '/admin/administration' },
      { label: 'Operaciones', to: '/admin/administration' },
      { label: 'Data Replication' },
    ];
  }
  if (pathname === '/admin/organization/users') {
    return [
      { label: 'Administration', to: '/admin/administration' },
      { label: 'Organización', to: '/admin/organization/users' },
      { label: 'Usuarios' },
    ];
  }
  if (pathname === '/admin/organization/roles') {
    return [
      { label: 'Administration', to: '/admin/administration' },
      { label: 'Organización', to: '/admin/organization/users' },
      { label: 'Roles y Permisos' },
    ];
  }
  if (pathname.startsWith('/admin/system-objects/')) {
    const objectName = pathname.slice('/admin/system-objects/'.length);
    return [
      { label: 'Administration', to: '/admin/administration' },
      { label: 'System Object Types', to: '/admin/system-objects' },
      { label: decodeURIComponent(objectName) },
    ];
  }
  return [{ label: 'Administration', to: '/admin/administration' }, { label: 'Dashboard' }];
}

function AdminShell() {
  const { tenantSlug, setTenantSlug, tenants, domainLocked } = useAdminTenant();
  const { adminUser, logout } = useAdminAuth();
  const { tailLabel } = useAdminBreadcrumb();
  const isSuperAdmin = adminUser?.role === 'super_admin';
  const canSwitchTenant = isSuperAdmin && !domainLocked && tenants.length > 1;
  const currentTenantLabel =
    tenants.find((t) => t.slug === tenantSlug)?.label ?? tenantSlug;
  const location = useLocation();
  const navigate = useNavigate();

  const [openMenu, setOpenMenu] = useState<OpenDropdown>(null);
  const [menuLookupQuery, setMenuLookupQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [replicationEnabled, setReplicationEnabled] = useState(false);

  const navBarRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLDivElement | null>(null);
  const menuLookupInputRef = useRef<HTMLInputElement | null>(null);

  const canReadReplication = Boolean(
    isSuperAdmin || adminUser?.permissions?.replication?.read
  );

  useEffect(() => {
    if (!canReadReplication) {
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
  }, [tenantSlug, canReadReplication]);

  const canReadModule = (mod?: AdminModuleKey): boolean => {
    if (!mod) return true;
    if (isSuperAdmin) return true;
    return Boolean(adminUser?.permissions?.[mod]?.read);
  };

  const merchantToolsGroups = useMemo(() => {
    return MERCHANT_TOOLS_GROUPS.filter((grp) => canReadModule(grp.module))
      .map((grp) => ({
        ...grp,
        items: grp.items.filter((item) => canReadModule(item.module ?? grp.module)),
      }))
      .filter((grp) => grp.items.length > 0);
  }, [adminUser, isSuperAdmin]);

  const administrationGroups = useMemo(() => {
    const withReplication = replicationEnabled
      ? ADMINISTRATION_GROUPS.map((grp) =>
          grp.group === 'Operaciones'
            ? { ...grp, items: [...grp.items, DATA_REPLICATION_LINK] }
            : grp
        )
      : ADMINISTRATION_GROUPS;

    return withReplication
      .filter((grp) => canReadModule(grp.module))
      .map((grp) => ({
        ...grp,
        items: grp.items.filter((item) => canReadModule(item.module ?? grp.module)),
      }))
      .filter((grp) => grp.items.length > 0);
  }, [replicationEnabled, adminUser, isSuperAdmin]);

  const allBmModules = useMemo(() => {
    return [
      ...merchantToolsGroups.flatMap((g) => g.items),
      ...administrationGroups.flatMap((g) => g.items),
    ].filter((item, idx, arr) => arr.findIndex((other) => other.to === item.to) === idx);
  }, [merchantToolsGroups, administrationGroups]);

  const isDevEnv = import.meta.env.DEV;
  const storefrontUrl = `/?tenant=${encodeURIComponent(tenantSlug)}`;
  const breadcrumbs = resolveBreadcrumbs(location.pathname, tailLabel);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allBmModules.filter((mod) =>
      `${mod.label} ${mod.group} ${mod.section} ${mod.keywords}`.toLowerCase().includes(q)
    );
  }, [searchQuery, allBmModules]);

  const activeGroups = openMenu === 'merchant' ? merchantToolsGroups : administrationGroups;

  const filteredMenuGroups = useMemo(() => {
    const q = menuLookupQuery.trim().toLowerCase();
    if (!q) return activeGroups;
    return activeGroups
      .map((col) => ({
        ...col,
        items: col.items.filter((item) =>
          `${item.label} ${item.group} ${item.keywords}`.toLowerCase().includes(q)
        ),
      }))
      .filter((col) => col.items.length > 0);
  }, [activeGroups, menuLookupQuery]);

  // Auto-focus en el feature lookup al abrir el mega-menú
  useEffect(() => {
    if (openMenu) {
      setMenuLookupQuery('');
      const frame = window.requestAnimationFrame(() => {
        menuLookupInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(frame);
    }
    return undefined;
  }, [openMenu]);

  // Cerrar dropdowns y buscador al hacer clic fuera o presionar Esc
  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (navBarRef.current && !navBarRef.current.contains(target)) {
        setOpenMenu(null);
      }
      if (searchRef.current && !searchRef.current.contains(target)) {
        setSearchFocused(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
        setSearchFocused(false);
        setMobileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSelectModule = (to: string) => {
    setOpenMenu(null);
    setMenuLookupQuery('');
    setMobileMenuOpen(false);
    setSearchFocused(false);
    setSearchQuery('');
    navigate(to);
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 transition-colors dark:bg-neutral-950 dark:text-neutral-100">
      <header className="sticky top-0 z-40 bg-white shadow-2xs dark:bg-neutral-900">
        {/* Barra superior 1: Utility Bar (~44px) */}
        <div className="border-b border-neutral-200 dark:border-white/10">
          <div className="mx-auto flex h-11 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-2.5">
              <Link
                to="/admin/dashboard"
                className="flex items-center gap-2 text-sm font-bold tracking-tight text-neutral-900 dark:text-neutral-100"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-600 text-xs font-extrabold text-white">
                  H
                </span>
                <span>Heccom BM</span>
              </Link>

              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${
                  isDevEnv
                    ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                    : 'bg-sky-700 text-white dark:bg-sky-600'
                }`}
              >
                {isDevEnv ? 'Development' : 'Production'}
              </span>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5">
              <ThemeToggle />

              <Link
                to="/admin/dashboard"
                title="Inicio del Business Manager (Dashboard)"
                aria-label="Inicio del Business Manager"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  <polyline points="9 22 9 12 15 12 15 22" />
                </svg>
              </Link>

              {adminUser && (
                <span
                  title={`${adminUser.email} (${adminUser.role})`}
                  className="hidden items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-200 sm:inline-flex"
                >
                  <span className="max-w-[140px] truncate">{adminUser.email}</span>
                  <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                    {adminUser.role === 'super_admin'
                      ? 'Super Admin'
                      : adminUser.role === 'store_admin'
                        ? 'Store Admin'
                        : adminUser.role === 'merchandiser'
                          ? 'Merchandiser'
                          : 'Support'}
                  </span>
                </span>
              )}

              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/admin/login', { replace: true });
                }}
                title="Cerrar sesión de Business Manager"
                aria-label="Cerrar sesión de Business Manager"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 transition hover:bg-rose-50 hover:text-rose-700 dark:text-neutral-300 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Barra superior 2: Main BM Bar (~48px) */}
        <div
          ref={navBarRef}
          className="relative border-b border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900"
        >
          <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-1 sm:gap-2">
              {/* Botón hamburguesa en móvil */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Abrir menú de navegación"
                aria-expanded={mobileMenuOpen}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/10 md:hidden"
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  {mobileMenuOpen ? (
                    <path d="M18 6 6 18M6 6l12 12" />
                  ) : (
                    <path d="M4 6h16M4 12h16M4 18h16" />
                  )}
                </svg>
              </button>

              {/* Selector de Sitio / Tenant (oculto si domainLocked o solo hay 1 tienda o no es super_admin) */}
              <div className="flex items-center border-r border-neutral-200 pr-2 dark:border-white/10 sm:pr-3">
                {canSwitchTenant ? (
                  <select
                    aria-label="Seleccionar sitio activo"
                    value={tenantSlug}
                    onChange={(e) => setTenantSlug(e.target.value)}
                    className="max-w-[165px] cursor-pointer truncate rounded-lg bg-transparent py-1.5 pr-6 pl-1.5 text-sm font-semibold text-neutral-900 focus:bg-neutral-100 focus:outline-none dark:text-neutral-100 dark:focus:bg-neutral-800 sm:max-w-none"
                  >
                    {tenants.map((t) => (
                      <option
                        key={t.slug}
                        value={t.slug}
                        className="bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100"
                      >
                        {t.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span
                    title={
                      domainLocked
                        ? 'Tienda vinculada a este dominio'
                        : 'Tienda asignada'
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2.5 py-1 text-sm font-semibold text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100"
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    <span className="max-w-[165px] truncate sm:max-w-none">{currentTenantLabel}</span>
                  </span>
                )}
              </div>

              {/* Dropdowns desktop: Merchant Tools & Administration */}
              <nav className="hidden items-center gap-1 md:flex" aria-label="Menú principal BM">
                <button
                  type="button"
                  aria-expanded={openMenu === 'merchant'}
                  onClick={() => setOpenMenu((cur) => (cur === 'merchant' ? null : 'merchant'))}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    openMenu === 'merchant'
                      ? 'bg-neutral-100 text-neutral-900 dark:bg-white/10 dark:text-white'
                      : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-white'
                  }`}
                >
                  <span>Merchant Tools</span>
                  <svg
                    className={`h-3.5 w-3.5 transition-transform ${
                      openMenu === 'merchant' ? 'rotate-180' : ''
                    }`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                <button
                  type="button"
                  aria-expanded={openMenu === 'admin'}
                  onClick={() => setOpenMenu((cur) => (cur === 'admin' ? null : 'admin'))}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    openMenu === 'admin'
                      ? 'bg-neutral-100 text-neutral-900 dark:bg-white/10 dark:text-white'
                      : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-white'
                  }`}
                >
                  <span>Administration</span>
                  <svg
                    className={`h-3.5 w-3.5 transition-transform ${
                      openMenu === 'admin' ? 'rotate-180' : ''
                    }`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
              </nav>

              {/* Botón Storefront ↗ */}
              <a
                href={storefrontUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600/35 bg-sky-50/60 px-2.5 py-1 text-xs font-semibold text-sky-700 transition hover:bg-sky-100/80 dark:border-sky-400/30 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/50 sm:px-3 sm:text-sm"
              >
                <span>Storefront</span>
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
              </a>
            </div>

            {/* Buscador rápido de módulos (Desktop) */}
            <div ref={searchRef} className="relative hidden w-60 md:block lg:w-72">
              <div className="relative">
                <svg
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchResults.length > 0) {
                      e.preventDefault();
                      handleSelectModule(searchResults[0].to);
                    }
                  }}
                  placeholder="Buscar módulo..."
                  aria-label="Buscar módulo del Business Manager"
                  className="w-full rounded-lg border border-neutral-200 bg-neutral-50 py-1.5 pr-3 pl-8 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-blue-400"
                />
              </div>

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute right-0 z-50 mt-1.5 w-80 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl dark:border-white/15 dark:bg-neutral-900">
                  {searchResults.length > 0 ? (
                    <ul className="divide-y divide-neutral-100 dark:divide-white/10">
                      {searchResults.map((mod) => (
                        <li key={mod.to}>
                          <button
                            type="button"
                            onClick={() => handleSelectModule(mod.to)}
                            className="flex w-full flex-col px-3.5 py-2.5 text-left transition hover:bg-neutral-50 dark:hover:bg-white/10"
                          >
                            <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">
                              {mod.label}
                            </span>
                            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              {mod.section} › {mod.group}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-3.5 py-3 text-xs text-neutral-500 dark:text-neutral-400">
                      Sin módulos para “{searchQuery}”
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Mega-menú flotante estilo Salesforce BM (Merchant Tools / Administration) */}
          {openMenu && (
            <>
              {/* Overlay sutil detrás del panel */}
              <div
                aria-hidden="true"
                onClick={() => setOpenMenu(null)}
                className="fixed inset-x-0 bottom-0 top-[92px] z-30 hidden bg-black/20 dark:bg-black/50 md:block"
              />

              {/* Panel flotante delimitado */}
              <div className="absolute inset-x-0 top-full z-40 hidden px-4 md:block">
                <div className="mx-auto mt-1 max-w-6xl rounded-lg border border-neutral-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-neutral-900">
                  {/* Buscador interno (feature lookup) */}
                  <div className="mb-5 flex items-center gap-3">
                    <div className="relative flex-1 max-w-md">
                      <svg
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-neutral-400"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <circle cx="11" cy="11" r="8" />
                        <path d="m21 21-4.3-4.3" />
                      </svg>
                      <input
                        ref={menuLookupInputRef}
                        type="search"
                        value={menuLookupQuery}
                        onChange={(e) => setMenuLookupQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const firstItem = filteredMenuGroups[0]?.items[0];
                            if (firstItem) {
                              e.preventDefault();
                              handleSelectModule(firstItem.to);
                            }
                          }
                        }}
                        placeholder={
                          openMenu === 'merchant'
                            ? 'Buscar en Merchant Tools...'
                            : 'Buscar en Administration...'
                        }
                        aria-label={
                          openMenu === 'merchant'
                            ? 'Buscar en Merchant Tools'
                            : 'Buscar en Administration'
                        }
                        className="w-full rounded-md border border-neutral-300 bg-white py-2 pr-3 pl-9 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                      />
                    </div>
                    <span className="hidden text-xs text-neutral-400 dark:text-neutral-500 lg:inline">
                      Enter para ir al primer resultado · Esc para cerrar
                    </span>
                  </div>

                  {/* Grid de columnas balanceado (4 en Merchant Tools, 2 en Administration) */}
                  {filteredMenuGroups.length > 0 ? (
                    <div
                      className={`grid grid-cols-1 gap-6 ${
                        openMenu === 'admin'
                          ? 'sm:grid-cols-2'
                          : 'sm:grid-cols-2 lg:grid-cols-4'
                      }`}
                    >
                      {filteredMenuGroups.map((col) => (
                        <div key={col.group}>
                          <Link
                            to={col.to}
                            onClick={() => {
                              setOpenMenu(null);
                              setMenuLookupQuery('');
                            }}
                            className="group mb-2.5 flex items-center justify-between gap-2 border-b border-neutral-200 pb-2 text-neutral-900 transition hover:text-blue-600 dark:border-white/10 dark:text-neutral-100 dark:hover:text-blue-400"
                          >
                            <span className="flex items-center gap-2">
                              {col.icon(
                                'h-4 w-4 flex-none text-neutral-500 transition group-hover:text-blue-600 dark:text-neutral-400 dark:group-hover:text-blue-400'
                              )}
                              <span className="text-sm font-semibold">{col.group}</span>
                            </span>
                            <span className="text-xs text-neutral-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                              ›
                            </span>
                          </Link>

                          <ul className="space-y-0.5">
                            {col.items.map((item) => (
                              <li key={item.to + item.label}>
                                <button
                                  type="button"
                                  onClick={() => handleSelectModule(item.to)}
                                  className="block w-full py-1 text-left text-sm text-blue-600 hover:underline dark:text-blue-400"
                                >
                                  {item.label}
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-4 text-sm text-neutral-500 dark:text-neutral-400">
                      No se encontraron módulos para “{menuLookupQuery}”.
                    </p>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Panel móvil colapsable */}
          {mobileMenuOpen && (
            <div className="border-t border-neutral-200 bg-white px-4 py-4 shadow-lg dark:border-white/10 dark:bg-neutral-900 md:hidden">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar módulo..."
                aria-label="Buscar módulo"
                className="mb-4 w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
              />

              {searchQuery.trim() ? (
                <div className="space-y-1">
                  {searchResults.length > 0 ? (
                    searchResults.map((mod) => (
                      <button
                        key={mod.to}
                        type="button"
                        onClick={() => handleSelectModule(mod.to)}
                        className="block w-full py-1.5 text-left text-sm text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {mod.label}{' '}
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                          · {mod.section}
                        </span>
                      </button>
                    ))
                  ) : (
                    <p className="px-1 text-xs text-neutral-500 dark:text-neutral-400">
                      Sin módulos para “{searchQuery}”
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  <div>
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Merchant Tools
                    </p>
                    <div className="space-y-3">
                      {merchantToolsGroups.map((col) => (
                        <div key={col.group}>
                          <button
                            type="button"
                            onClick={() => handleSelectModule(col.to)}
                            className="mb-1 flex w-full items-center justify-between gap-1.5 border-b border-neutral-200 pb-1 text-left text-xs font-semibold text-neutral-800 hover:text-blue-600 dark:border-white/10 dark:text-neutral-200 dark:hover:text-blue-400"
                          >
                            <span className="flex items-center gap-1.5">
                              {col.icon('h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400')}
                              <span>{col.group}</span>
                            </span>
                            <span className="text-neutral-400">›</span>
                          </button>
                          {col.items.map((item) => (
                            <button
                              key={item.to + item.label}
                              type="button"
                              onClick={() => handleSelectModule(item.to)}
                              className="block w-full py-1 text-left text-sm text-blue-600 hover:underline dark:text-blue-400"
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-neutral-200 pt-4 dark:border-white/10">
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Administration
                    </p>
                    <div className="space-y-3">
                      {administrationGroups.map((col) => (
                        <div key={col.group}>
                          <button
                            type="button"
                            onClick={() => handleSelectModule(col.to)}
                            className="mb-1 flex w-full items-center justify-between gap-1.5 border-b border-neutral-200 pb-1 text-left text-xs font-semibold text-neutral-800 hover:text-blue-600 dark:border-white/10 dark:text-neutral-200 dark:hover:text-blue-400"
                          >
                            <span className="flex items-center gap-1.5">
                              {col.icon('h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400')}
                              <span>{col.group}</span>
                            </span>
                            <span className="text-neutral-400">›</span>
                          </button>
                          {col.items.map((item) => (
                            <button
                              key={item.to + item.label}
                              type="button"
                              onClick={() => handleSelectModule(item.to)}
                              className="block w-full py-1 text-left text-sm text-blue-600 hover:underline dark:text-blue-400"
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Área de contenido a ancho completo con espaciado superior limpio */}
      <main className="mx-auto w-full max-w-7xl px-4 pt-7 pb-10 sm:px-6">
        <nav
          aria-label="Breadcrumb"
          className="mb-5 flex flex-wrap items-center gap-1.5 text-xs leading-5 text-neutral-500 dark:text-neutral-400"
        >
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span aria-hidden="true">›</span>}
                {crumb.to && !isLast ? (
                  <Link
                    to={crumb.to}
                    className="text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    className={
                      isLast ? 'font-medium text-neutral-800 dark:text-neutral-200' : undefined
                    }
                  >
                    {crumb.label}
                  </span>
                )}
              </span>
            );
          })}
        </nav>

        <Outlet />
      </main>
    </div>
  );
}

export function AdminLayout() {
  return (
    <AdminBreadcrumbProvider>
      <AdminShell />
    </AdminBreadcrumbProvider>
  );
}
