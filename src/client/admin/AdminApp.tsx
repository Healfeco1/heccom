import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './layout/AdminLayout';

const AdminProductsPage = lazy(() => import('./products/AdminProductsPage'));
const AdminInventoryPage = lazy(() => import('./inventory/AdminInventoryPage'));
const AdminMarketingPage = lazy(() => import('./marketing/AdminMarketingPage'));
const AdminOrdersPage = lazy(() => import('./orders/AdminOrdersPage'));
const AdminSettingsPage = lazy(() => import('./settings/AdminSettingsPage'));

export function AdminApp() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-500">
          Cargando Business Manager Lite...
        </div>
      }
    >
      <Routes>
        <Route element={<AdminLayout />}>
          <Route index element={<Navigate to="products" replace />} />
          <Route path="products" element={<AdminProductsPage />} />
          <Route path="inventory" element={<AdminInventoryPage />} />
          <Route path="marketing" element={<AdminMarketingPage />} />
          <Route path="orders" element={<AdminOrdersPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default AdminApp;
