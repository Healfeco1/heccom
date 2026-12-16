import { Suspense, lazy, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { AdminModuleKey } from '@shared/types/index';
import { AdminAuthProvider, useAdminAuth } from './auth/AdminAuthContext';
import { AdminLayout } from './layout/AdminLayout';
import { AdminTenantProvider } from './layout/AdminTenantContext';

const AdminLoginPage = lazy(() => import('./auth/AdminLoginPage'));
const AdminUsersPage = lazy(() => import('./organization/AdminUsersPage'));
const AdminRolesPage = lazy(() => import('./organization/AdminRolesPage'));

const AdminDashboardPage = lazy(() => import('./dashboard/AdminDashboardPage'));
const AdminMerchantToolsHubPage = lazy(() => import('./dashboard/AdminMerchantToolsHubPage'));
const AdminAdministrationHubPage = lazy(() => import('./dashboard/AdminAdministrationHubPage'));
const AdminCatalogHubPage = lazy(() => import('./products/AdminCatalogHubPage'));
const AdminProductsPage = lazy(() => import('./products/AdminProductsPage'));
const AdminProductEditorPage = lazy(() => import('./products/AdminProductEditorPage'));
const AdminCategoriesPage = lazy(() => import('./products/AdminCategoriesPage'));
const AdminBestSellersPage = lazy(() => import('./products/AdminBestSellersPage'));
const AdminMarketingHubPage = lazy(() => import('./marketing/AdminMarketingHubPage'));
const AdminMarketingPage = lazy(() => import('./marketing/AdminMarketingPage'));
const AdminBannersPage = lazy(() => import('./marketing/AdminBannersPage'));
const AdminOrderingHubPage = lazy(() => import('./orders/AdminOrderingHubPage'));
const AdminOrdersPage = lazy(() => import('./orders/AdminOrdersPage'));
const AdminOrderDetailPage = lazy(() => import('./orders/AdminOrderDetailPage'));
const AdminShippingMethodsPage = lazy(() => import('./orders/AdminShippingMethodsPage'));
const AdminPaymentMethodsPage = lazy(() => import('./orders/AdminPaymentMethodsPage'));
const AdminContentHubPage = lazy(() => import('./content/AdminContentHubPage'));
const AdminContentAssetsPage = lazy(() => import('./content/AdminContentAssetsPage'));
const AdminContentAssetEditorPage = lazy(() => import('./content/AdminContentAssetEditorPage'));
const AdminMediaLibraryPage = lazy(() => import('./content/AdminMediaLibraryPage'));
const AdminCustomersPage = lazy(() => import('./customers/AdminCustomersPage'));
const AdminCustomerDetailPage = lazy(() => import('./customers/AdminCustomerDetailPage'));
const AdminCustomerGroupsPage = lazy(() => import('./customers/AdminCustomerGroupsPage'));
const AdminReviewsPage = lazy(() => import('./reviews/AdminReviewsPage'));
const AdminFeedbackPage = lazy(() => import('./feedback/AdminFeedbackPage'));
const BmImportExportPage = lazy(() => import('./components/BmImportExportPage'));
const AdminSettingsPage = lazy(() => import('./settings/AdminSettingsPage'));
const AdminSystemObjectsPage = lazy(() => import('./system/AdminSystemObjectsPage'));
const AdminSystemObjectDetailPage = lazy(() => import('./system/AdminSystemObjectDetailPage'));
const AdminDataReplicationPage = lazy(() => import('./system/AdminDataReplicationPage'));

function RequireAdminAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, loading } = useAdminAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-8 text-sm text-neutral-500 dark:bg-neutral-950 dark:text-neutral-400">
        Verificando sesión de Business Manager...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/admin/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <>{children}</>;
}

function RequireModulePermission({
  module,
  children,
}: {
  module: AdminModuleKey;
  children: ReactNode;
}) {
  const { adminUser } = useAdminAuth();
  const allowed =
    adminUser?.role === 'super_admin' || Boolean(adminUser?.permissions?.[module]?.read);

  if (!allowed) {
    return (
      <section className="rounded-xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
        <h1 className="text-base font-bold">Acceso restringido (403)</h1>
        <p className="mt-1 text-xs">
          Tu rol actual ({adminUser?.role}) no tiene permisos para consultar este módulo.
        </p>
      </section>
    );
  }
  return <>{children}</>;
}

function AdminDefaultRedirect() {
  const { adminUser } = useAdminAuth();
  if (adminUser?.role === 'super_admin' || adminUser?.role === 'store_admin') {
    return <Navigate to="dashboard" replace />;
  }
  if (adminUser?.permissions?.catalog?.read) {
    return <Navigate to="catalog/products" replace />;
  }
  if (adminUser?.permissions?.orders?.read) {
    return <Navigate to="orders" replace />;
  }
  if (adminUser?.permissions?.customers?.read) {
    return <Navigate to="customers" replace />;
  }
  return <Navigate to="dashboard" replace />;
}

export function AdminApp() {
  return (
    <AdminTenantProvider>
      <AdminAuthProvider>
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-8 text-sm text-neutral-500 dark:bg-neutral-950 dark:text-neutral-400">
              Cargando Business Manager...
            </div>
          }
        >
          <Routes>
            <Route path="login" element={<AdminLoginPage />} />
            <Route
              element={
                <RequireAdminAuth>
                  <AdminLayout />
                </RequireAdminAuth>
              }
            >
          <Route index element={<AdminDefaultRedirect />} />
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="merchant-tools" element={<AdminMerchantToolsHubPage />} />
          <Route path="administration" element={<AdminAdministrationHubPage />} />
          <Route path="ordering" element={<AdminOrderingHubPage />} />
          <Route path="orders" element={<AdminOrdersPage />} />
          <Route path="orders/:id" element={<AdminOrderDetailPage />} />
          <Route path="reviews" element={<AdminReviewsPage />} />
          <Route path="ordering/shipping-methods" element={<AdminShippingMethodsPage />} />
          <Route path="ordering/payment-methods" element={<AdminPaymentMethodsPage />} />
          <Route
            path="ordering/import-export"
            element={
              <BmImportExportPage
                title="Importar y Exportar — Pedidos"
                description="Exporta el historial de pedidos de la tienda en formato JSON o CSV."
                entities={[
                  {
                    entity: 'orders',
                    title: 'Pedidos',
                    description: 'Exportación de órdenes, totales y datos de clientes.',
                    keyLabel: 'order_number',
                    allowImport: false,
                    supportsCsv: true,
                  },
                ]}
              />
            }
          />

          {/* Content */}
          <Route path="content" element={<AdminContentHubPage />} />
          <Route path="content/assets" element={<AdminContentAssetsPage />} />
          <Route path="content/assets/new" element={<AdminContentAssetEditorPage />} />
          <Route path="content/assets/:id" element={<AdminContentAssetEditorPage />} />
          <Route path="content/media" element={<AdminMediaLibraryPage />} />
          <Route
            path="content/import-export"
            element={
              <BmImportExportPage
                title="Importar y Exportar — Contenido"
                description="Exporta e importa Content Assets y Slots de contenido."
                entities={[
                  {
                    entity: 'content_assets',
                    title: 'Content Assets / Slots',
                    description: 'Bloques de contenido, campos propios y HTML.',
                    keyLabel: 'id',
                    allowImport: true,
                    supportsCsv: false,
                  },
                ]}
              />
            }
          />

          {/* Products and Catalogs */}
          <Route path="catalog" element={<AdminCatalogHubPage />} />
          <Route path="catalog/products" element={<AdminProductsPage />} />
          <Route path="catalog/products/new" element={<AdminProductEditorPage />} />
          <Route path="catalog/products/:id" element={<AdminProductEditorPage />} />
          <Route path="catalog/categories" element={<AdminCategoriesPage />} />
          <Route path="catalog/best-sellers" element={<AdminBestSellersPage />} />
          <Route
            path="catalog/import-export"
            element={
              <BmImportExportPage
                title="Importar y Exportar — Productos y Catálogos"
                description="Exporta, valida (Dry-Run) e importa productos y categorías con candado de esquema."
                entities={[
                  {
                    entity: 'products',
                    title: 'Productos',
                    description: 'Productos Standard, Master y Variaciones con precios y stock ATS.',
                    keyLabel: 'sku',
                    allowImport: true,
                    supportsCsv: true,
                  },
                  {
                    entity: 'categories',
                    title: 'Catálogos y Categorías',
                    description: 'Estructura de categorías y orden de navegación.',
                    keyLabel: 'slug',
                    allowImport: true,
                    supportsCsv: true,
                  },
                ]}
              />
            }
          />
          <Route path="catalog/inventory" element={<Navigate to="../catalog/products" replace />} />
          <Route path="catalog/attributes" element={<Navigate to="../catalog/products" replace />} />

          {/* Clientes */}
          <Route path="customers" element={<AdminCustomersPage />} />
          <Route path="customers/new" element={<AdminCustomerDetailPage />} />
          <Route path="customers/groups" element={<AdminCustomerGroupsPage />} />
          <Route
            path="customers/import-export"
            element={
              <BmImportExportPage
                title="Importar y Exportar — Clientes"
                description="Exporta e importa cuentas de clientes, direcciones y grupos."
                entities={[
                  {
                    entity: 'customers',
                    title: 'Clientes',
                    description: 'Perfiles de clientes, Customer No., estado y direcciones.',
                    keyLabel: 'email',
                    allowImport: true,
                    supportsCsv: true,
                  },
                  {
                    entity: 'customer_groups',
                    title: 'Grupos de clientes',
                    description: 'Segmentos de clientes (VIP, Mayoristas, Frecuentes).',
                    keyLabel: 'id',
                    allowImport: true,
                    supportsCsv: true,
                  },
                ]}
              />
            }
          />
          <Route path="customers/:id" element={<AdminCustomerDetailPage />} />

          {/* Marketing Online */}
          <Route path="coupons" element={<AdminMarketingPage />} />
          <Route path="marketing" element={<AdminMarketingHubPage />} />
          <Route path="marketing/banners" element={<AdminBannersPage />} />
          <Route
            path="marketing/import-export"
            element={
              <BmImportExportPage
                title="Importar y Exportar — Marketing Online"
                description="Exporta e importa cupones promocionales del Storefront."
                entities={[
                  {
                    entity: 'coupons',
                    title: 'Cupones',
                    description: 'Códigos de descuento por porcentaje o monto fijo.',
                    keyLabel: 'code',
                    allowImport: true,
                    supportsCsv: true,
                  },
                ]}
              />
            }
          />

          {/* Feedback y Tickets QA */}
          <Route path="feedback" element={<AdminFeedbackPage />} />

          {/* Site Preferences */}
          <Route path="preferences" element={<AdminSettingsPage />} />
          <Route path="settings" element={<Navigate to="../preferences" replace />} />

          {/* Administration -> Site Development -> System Object Types */}
          <Route path="system-objects" element={<AdminSystemObjectsPage />} />
          <Route
            path="system-objects/import-export"
            element={
              <BmImportExportPage
                title="Importar y Exportar — System Object Types"
                description="Exporta e importa definiciones de atributos personalizados y grupos."
                entities={[
                  {
                    entity: 'system_objects',
                    title: 'System Object Types',
                    description: 'Atributos y grupos personalizados de Product, Customer, Order, etc.',
                    keyLabel: 'objectType',
                    allowImport: true,
                    supportsCsv: false,
                  },
                ]}
              />
            }
          />
          <Route path="system-objects/:objectType" element={<AdminSystemObjectDetailPage />} />

          {/* Administration -> Operaciones -> Data Replication */}
          <Route
            path="replication"
            element={
              <RequireModulePermission module="replication">
                <AdminDataReplicationPage />
              </RequireModulePermission>
            }
          />

          {/* Administration -> Organización -> Usuarios y Roles & Permisos */}
          <Route
            path="organization/users"
            element={
              <RequireModulePermission module="users_roles">
                <AdminUsersPage />
              </RequireModulePermission>
            }
          />
          <Route
            path="organization/roles"
            element={
              <RequireModulePermission module="users_roles">
                <AdminRolesPage />
              </RequireModulePermission>
            }
          />

          {/* Alias de compatibilidad */}
          <Route path="products" element={<Navigate to="../catalog/products" replace />} />
          <Route path="inventory" element={<Navigate to="../catalog/products" replace />} />
        </Route>
      </Routes>
        </Suspense>
      </AdminAuthProvider>
    </AdminTenantProvider>
  );
}

export default AdminApp;
