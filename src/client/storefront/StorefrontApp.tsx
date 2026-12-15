import { Suspense, lazy } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { StorefrontLayout } from './layout/StorefrontLayout';

const PlpPage = lazy(() => import('./plp/PlpPage'));
const PdpPage = lazy(() => import('./pdp/PdpPage'));
const CartPage = lazy(() => import('./cart/CartPage'));
const CheckoutPage = lazy(() => import('./checkout/CheckoutPage'));
const LoginPage = lazy(() => import('./account/LoginPage'));
const ForgotPasswordPage = lazy(() => import('./account/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./account/ResetPasswordPage'));
const AccountPage = lazy(() => import('./account/AccountPage'));
const ReviewInvitePage = lazy(() => import('./reviews/ReviewInvitePage'));

function StorefrontNotFoundPage() {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-xs font-bold uppercase tracking-widest text-neutral-400">Error 404</p>
      <h1 className="mt-2 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
        Página no encontrada
      </h1>
      <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
        El enlace que abriste no existe o el producto fue movido.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex rounded-full bg-neutral-900 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
      >
        Volver al inicio
      </Link>
    </section>
  );
}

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
          <Route path="opinar/:token" element={<ReviewInvitePage />} />
          <Route path="*" element={<StorefrontNotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default StorefrontApp;
