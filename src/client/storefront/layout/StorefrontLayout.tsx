import { Suspense, lazy, useState, type CSSProperties } from 'react';
import { Link, Outlet, useSearchParams } from 'react-router-dom';
import { CartProvider } from '../../core/store/CartProvider';
import { TenantProvider } from '../../core/store/TenantProvider';
import { useCart, useTenant } from '../../core/store';
import { PromoBannerBar } from './PromoBannerBar';
import { SearchBar } from './SearchBar';

const MiniCartDrawer = lazy(() => import('../minicart/MiniCartDrawer'));

function StorefrontShell() {
  const { status, tenant, error } = useTenant();
  const { itemCount, miniCartOpen, miniCartMounted, openMiniCart, closeMiniCart } = useCart();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchParams] = useSearchParams();
  const activeCategory = searchParams.get('category');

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
  const categories = tenant?.categories ?? [];

  return (
    <div className="flex min-h-screen flex-col bg-white text-gray-900" style={themeVars}>
      <PromoBannerBar banners={tenant?.promoBanners ?? []} backgroundColor={primary} />

      <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            {categories.length > 0 && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen((open) => !open)}
                aria-label="Abrir menú de categorías"
                aria-expanded={mobileMenuOpen}
                className="rounded-lg border border-gray-200 p-2 text-gray-700 hover:bg-gray-100 md:hidden"
              >
                <span className="block h-0.5 w-4 bg-current" />
                <span className="mt-1 block h-0.5 w-4 bg-current" />
                <span className="mt-1 block h-0.5 w-4 bg-current" />
              </button>
            )}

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
          </div>

          <div className="order-last w-full md:order-none md:max-w-md md:flex-1">
            <SearchBar />
          </div>

          <nav className="ml-auto flex items-center gap-3 text-sm font-medium">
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

        {/* Barra de categorías padre — Desktop */}
        {categories.length > 0 && (
          <nav
            aria-label="Categorías principales"
            className="hidden border-t border-gray-100 bg-gray-50/70 md:block"
          >
            <div className="mx-auto flex max-w-7xl items-center gap-6 overflow-x-auto px-6 py-2 text-sm">
              <Link
                to="/"
                className={`whitespace-nowrap font-medium transition ${
                  !activeCategory ? 'text-gray-900 underline underline-offset-4' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Todo el catálogo
              </Link>
              {categories.map((cat) => (
                <Link
                  key={cat.id}
                  to={`/?category=${cat.slug}`}
                  className={`whitespace-nowrap font-medium transition ${
                    activeCategory === cat.slug
                      ? 'text-gray-900 underline underline-offset-4'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {cat.name}
                </Link>
              ))}
              <Link
                to="/?onSale=true"
                className="whitespace-nowrap font-semibold text-red-600 hover:text-red-700"
              >
                Ofertas
              </Link>
            </div>
          </nav>
        )}

        {/* Menú hamburguesa móvil */}
        {mobileMenuOpen && categories.length > 0 && (
          <nav
            aria-label="Menú móvil de categorías"
            className="border-t border-gray-100 bg-white px-4 py-3 md:hidden"
          >
            <ul className="space-y-1 text-sm">
              <li>
                <Link
                  to="/"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block rounded-lg px-3 py-2 font-medium text-gray-900 hover:bg-gray-50"
                >
                  Todo el catálogo
                </Link>
              </li>
              {categories.map((cat) => (
                <li key={cat.id}>
                  <Link
                    to={`/?category=${cat.slug}`}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`block rounded-lg px-3 py-2 font-medium hover:bg-gray-50 ${
                      activeCategory === cat.slug ? 'bg-gray-100 text-gray-900' : 'text-gray-700'
                    }`}
                  >
                    {cat.name}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  to="/?onSale=true"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block rounded-lg px-3 py-2 font-semibold text-red-600 hover:bg-red-50"
                >
                  Ofertas
                </Link>
              </li>
            </ul>
          </nav>
        )}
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
