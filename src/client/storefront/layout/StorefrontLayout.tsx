import { Suspense, lazy, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';

const MiniCartDrawer = lazy(() => import('../minicart/MiniCartDrawer'));

export function StorefrontLayout() {
  const [miniCartOpen, setMiniCartOpen] = useState(false);
  const [miniCartMounted, setMiniCartMounted] = useState(false);

  const openMiniCart = () => {
    setMiniCartMounted(true);
    setMiniCartOpen(true);
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-gray-900">
      <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <Link to="/" className="text-lg font-bold tracking-tight text-gray-900">
            Heccom Storefront
          </Link>

          <nav className="flex items-center gap-4 text-sm font-medium">
            <Link to="/" className="text-gray-600 hover:text-gray-900">
              Catálogo
            </Link>
            <Link to="/cart" className="text-gray-600 hover:text-gray-900">
              Carrito
            </Link>
            <button
              type="button"
              onClick={openMiniCart}
              className="rounded-lg bg-gray-900 px-3 py-1.5 text-white hover:bg-gray-800"
            >
              Mini Cart (0)
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>

      {miniCartMounted && (
        <Suspense fallback={null}>
          <MiniCartDrawer
            isOpen={miniCartOpen}
            onClose={() => setMiniCartOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
