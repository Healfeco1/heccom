import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { StorefrontLayout } from './layout/StorefrontLayout';

const PlpPage = lazy(() => import('./plp/PlpPage'));
const PdpPage = lazy(() => import('./pdp/PdpPage'));
const CartPage = lazy(() => import('./cart/CartPage'));
const CheckoutPage = lazy(() => import('./checkout/CheckoutPage'));
const LoginPage = lazy(() => import('./account/LoginPage'));
const ForgotPasswordPage = lazy(() => import('./account/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./account/ResetPasswordPage'));
const AccountPage = lazy(() => import('./account/AccountPage'));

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
          <Route path="login" element={<LoginPage />} />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="account/orders" element={<AccountPage />} />
          <Route path="account/profile" element={<AccountPage />} />
          <Route path="account/addresses" element={<AccountPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default StorefrontApp;
