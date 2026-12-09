import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';

// Aislamiento estricto de bundles: Storefront y Business Manager Lite (/admin)
// se cargan exclusivamente bajo demanda mediante React.lazy().
const StorefrontApp = lazy(() => import('../../storefront/StorefrontApp'));
const AdminApp = lazy(() => import('../../admin/AdminApp'));

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-white text-sm text-gray-500">
      Cargando...
    </div>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/admin/*" element={<AdminApp />} />
          <Route path="/*" element={<StorefrontApp />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
