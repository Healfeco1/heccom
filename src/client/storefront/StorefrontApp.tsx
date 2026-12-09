import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { StorefrontLayout } from './layout/StorefrontLayout';

const PlpPage = lazy(() => import('./plp/PlpPage'));
const PdpPage = lazy(() => import('./pdp/PdpPage'));
const CartPage = lazy(() => import('./cart/CartPage'));
const CheckoutPage = lazy(() => import('./checkout/CheckoutPage'));

export function StorefrontApp() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
          Cargando tienda...
        </div>
      }
    >
      <Routes>
        <Route element={<StorefrontLayout />}>
          <Route index element={<PlpPage />} />
          <Route path="search" element={<PlpPage />} />
          <Route path="p/:slug" element={<PdpPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default StorefrontApp;
