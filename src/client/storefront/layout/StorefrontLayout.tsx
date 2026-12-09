import { Suspense, lazy, type CSSProperties } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { CartProvider } from '../../core/store/CartProvider';
import { TenantProvider } from '../../core/store/TenantProvider';
import { useCart, useTenant } from '../../core/store';
import { SearchBar } from './SearchBar';

const MiniCartDrawer = lazy(() => import('../minicart/MiniCartDrawer'));

function StorefrontShell() {
  const { status, tenant, error } = useTenant();
  const { itemCount, miniCartOpen, miniCartMounted, openMiniCart, closeMiniCart } = useCart();

  if (status === 'error') {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-xl font-bold text-gray-900">No pudimos cargar la tienda</h1>
        <p className="text-sm text-gray-600">{error}</p>
        <p className="text-xs text-gray-500">
          En localhost agrega <code>?tenant=probiosaludable</code>, <code>fitnessqueenmx</code>,{' '}
          <code>partnerco</code> o <code>luna</code> a la URL.
        </p>
      </div>
    );
  }

  const primary = tenant?.branding.primaryColor ?? '#111827';
  const accent = tenant?.branding.accentColor ?? '#2563eb';
  const themeVars = { '--brand-primary': primary, '--brand-accent': accent } as CSSProperties;

  return (
    <div className="flex min-h-screen flex-col bg-white text-gray-900" style={themeVars}>
      <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <Link to="/" className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-lg font-bold tracking-tight" style={{ color: primary }}>
              {tenant?.name ?? 'Cargando...'}
            </span>
            {tenant?.branding.tagline && (
              <span className="hidden truncate text-xs text-gray-500 sm:block">
                {tenant.branding.tagline}
              </span>
            )}
          </Link>

          <div className="order-last w-full md:order-none md:max-w-md md:flex-1">
            <SearchBar />
          </div>

          <nav className="ml-auto flex items-center gap-3 text-sm font-medium">
            <Link to="/" className="hidden text-gray-600 hover:text-gray-900 sm:inline">
              Catálogo
            </Link>
            <button
              type="button"
              onClick={openMiniCart}
              aria-label="Abrir mini carrito"
              className="rounded-full px-4 py-1.5 text-white transition hover:opacity-90"
              style={{ backgroundColor: primary }}
            >
              Carrito ({itemCount})
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>

      <footer className="border-t border-gray-100 py-6 text-center text-xs text-gray-400">
        {tenant?.name} · Powered by Heccom
      </footer>

      {miniCartMounted && (
        <Suspense fallback={null}>
          <MiniCartDrawer isOpen={miniCartOpen} onClose={closeMiniCart} />
        </Suspense>
      )}
    </div>
  );
}

export function StorefrontLayout() {
  return (
    <TenantProvider>
      <CartProvider>
        <StorefrontShell />
      </CartProvider>
    </TenantProvider>
  );
}
