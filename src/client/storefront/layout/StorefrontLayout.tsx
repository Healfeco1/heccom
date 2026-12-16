import { Suspense, lazy, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Outlet, useSearchParams } from 'react-router-dom';
import { CartProvider } from '../../core/store/CartProvider';
import { CustomerAuthProvider, useCustomerAuth } from '../../core/store/CustomerAuthProvider';
import { TenantProvider } from '../../core/store/TenantProvider';
import { useCart, useTenant } from '../../core/store';
import { MobileThemeSegmented, ThemeToggle } from '../../core/theme/ThemeToggle';
import { PromoBannerBar } from './PromoBannerBar';
import { SearchBar } from './SearchBar';
import { StorefrontFooter } from './StorefrontFooter';

const MiniCartDrawer = lazy(() => import('../minicart/MiniCartDrawer'));

const HOVER_CLOSE_DELAY_MS = 180;

function StorefrontShell() {
  const { status, tenant, error } = useTenant();
  const { customer, isAuthenticated, logout, disabledNotice, clearDisabledNotice } = useCustomerAuth();
  const canAccessBm =
    isAuthenticated &&
    customer &&
    customer.role !== 'customer';
  const bmUrl = tenant?.slug ? `/admin?tenant=${encodeURIComponent(tenant.slug)}` : '/admin';
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const {
    itemCount,
    miniCartOpen,
    miniCartMounted,
    toast,
    openMiniCart,
    closeMiniCart,
    dismissCartToast,
  } = useCart();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileAccountOpen, setMobileAccountOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(104);
  const [searchParams] = useSearchParams();
  const headerRef = useRef<HTMLElement>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const activeCategory = searchParams.get('category');

  useEffect(() => {
    const node = headerRef.current;
    if (!node) return;

    const measure = () => {
      setHeaderHeight(Math.ceil(node.getBoundingClientRect().height));
    };
    measure();
    window.addEventListener('resize', measure);

    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [tenant?.categories?.length, mobileMenuOpen]);

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
      }
    };
  }, []);

  // Bloqueo de scroll del fondo y cierre con Escape para el Drawer móvil
  useEffect(() => {
    if (!mobileMenuOpen) {
      setMobileAccountOpen(false);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  if (status === 'error') {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 bg-white p-6 text-center text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
        <h1 className="text-xl font-bold">No pudimos cargar la tienda</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">{error}</p>
        <p className="text-xs text-neutral-500">
          En localhost agrega <code>?tenant=probiosaludable</code>, <code>fitnessqueenmx</code>,{' '}
          <code>partnerco</code> o <code>luna</code> a la URL.
        </p>
      </div>
    );
  }

  const primary = tenant?.branding.primaryColor ?? '#111827';
  const accent = tenant?.branding.accentColor ?? '#2563eb';
  const themeVars = {
    '--brand-primary': primary,
    '--brand-accent': accent,
    '--storefront-header-height': `${headerHeight}px`,
  } as CSSProperties;
  const categories = tenant?.categories ?? [];

  const handleCartMouseEnter = () => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    openMiniCart();
  };

  const handleCartMouseLeave = () => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
    }
    hoverCloseTimerRef.current = window.setTimeout(() => {
      closeMiniCart();
      hoverCloseTimerRef.current = null;
    }, HOVER_CLOSE_DELAY_MS);
  };

  const showPromoBanner = tenant?.storefrontFeatures?.show_promo_banner !== false;

  return (
    <div
      className="flex min-h-screen flex-col bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100"
      style={themeVars}
    >
      {showPromoBanner && (
        <PromoBannerBar banners={tenant?.promoBanners ?? []} backgroundColor={primary} />
      )}

      <header
        ref={headerRef}
        className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/95"
      >
        {/* HEADER MÓVIL COMPACTO (< md): exactamente 2 filas */}
        <div className="mx-auto max-w-7xl px-3 pb-2.5 pt-1 md:hidden">
          {/* Fila 1: Hamburguesa (izq) · Logo compacto (centro) · Carrito ícono+badge (der) */}
          <div className="flex h-14 items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú"
              aria-expanded={mobileMenuOpen}
              className="flex h-10 w-10 flex-none items-center justify-center rounded-xl text-neutral-700 transition hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <Link
              to="/"
              className="flex min-w-0 flex-1 items-center justify-center gap-2 overflow-hidden px-1"
            >
              {tenant?.branding.brandMode === 'personal' ? (
                <>
                  {tenant.branding.avatarUrl ? (
                    <img
                      src={tenant.branding.avatarUrl}
                      alt={tenant.branding.displayName || tenant.name}
                      className="h-7 w-7 flex-none rounded-full object-cover ring-1 ring-neutral-200 dark:ring-white/15"
                    />
                  ) : (
                    <span
                      className="flex h-7 w-7 flex-none items-center justify-center rounded-full text-[11px] font-bold text-white"
                      style={{ backgroundColor: primary }}
                    >
                      {(tenant.branding.displayName || tenant.name).slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="truncate text-sm font-bold text-neutral-900 dark:text-neutral-100">
                    {tenant.branding.displayName || tenant.name}
                  </span>
                </>
              ) : tenant?.logoUrl ? (
                tenant.logoDarkUrl ? (
                  <>
                    <img
                      src={tenant.logoUrl}
                      alt={tenant.name}
                      className="max-h-7 w-auto max-w-[160px] object-contain dark:hidden"
                    />
                    <img
                      src={tenant.logoDarkUrl}
                      alt={tenant.name}
                      className="hidden max-h-7 w-auto max-w-[160px] object-contain dark:block"
                    />
                  </>
                ) : (
                  <span className="inline-flex items-center transition-colors dark:rounded-lg dark:bg-white/90 dark:px-2 dark:py-0.5">
                    <img
                      src={tenant.logoUrl}
                      alt={tenant.name}
                      className="max-h-7 w-auto max-w-[152px] object-contain"
                    />
                  </span>
                )
              ) : (
                <span
                  className="truncate text-base font-bold tracking-tight"
                  style={{ color: primary }}
                >
                  {tenant?.name ?? 'Cargando...'}
                </span>
              )}
            </Link>

            <Link
              to="/cart"
              aria-label={`Carrito con ${itemCount} productos`}
              className="relative flex h-10 w-10 flex-none items-center justify-center rounded-xl text-neutral-800 transition hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-800"
            >
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
              {itemCount > 0 && (
                <span
                  className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                  style={{ backgroundColor: primary }}
                >
                  {itemCount > 99 ? '99+' : itemCount}
                </span>
              )}
            </Link>
          </div>

          {/* Fila 2: Buscador compacto de ancho completo */}
          <div className="w-full">
            <SearchBar />
          </div>
        </div>

        {/* HEADER DESKTOP (>= md): intacto */}
        <div className="mx-auto hidden max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3 md:flex">
          <div className="flex items-center gap-2.5">
            <Link to="/" className="flex min-w-0 items-center gap-2.5">
              {tenant?.branding.brandMode === 'personal' ? (
                <>
                  {tenant.branding.avatarUrl ? (
                    <img
                      src={tenant.branding.avatarUrl}
                      alt={tenant.branding.displayName || tenant.name}
                      className="h-9 w-9 flex-none rounded-full object-cover ring-1 ring-neutral-200 dark:ring-white/15"
                    />
                  ) : (
                    <span
                      className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: primary }}
                    >
                      {(tenant.branding.displayName || tenant.name).slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-sm font-bold text-neutral-900 dark:text-neutral-100">
                      {tenant.branding.displayName || tenant.name}
                    </span>
                    {tenant.branding.tagline && (
                      <span className="block truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                        {tenant.branding.tagline}
                      </span>
                    )}
                  </span>
                </>
              ) : tenant?.logoUrl ? (
                tenant.logoDarkUrl ? (
                  <>
                    <img
                      src={tenant.logoUrl}
                      alt={tenant.name}
                      className="h-10 w-auto object-contain dark:hidden"
                    />
                    <img
                      src={tenant.logoDarkUrl}
                      alt={tenant.name}
                      className="hidden h-10 w-auto object-contain dark:block"
                    />
                  </>
                ) : (
                  <span className="inline-flex items-center transition-colors dark:rounded-lg dark:bg-white/90 dark:px-2.5 dark:py-1">
                    <img
                      src={tenant.logoUrl}
                      alt={tenant.name}
                      className="h-9 w-auto object-contain md:h-10"
                    />
                  </span>
                )
              ) : (
                <span
                  className="truncate text-lg font-bold tracking-tight"
                  style={{ color: primary }}
                >
                  {tenant?.name ?? 'Cargando...'}
                </span>
              )}
            </Link>
          </div>

          <div className="max-w-md flex-1">
            <SearchBar />
          </div>

          <nav className="ml-auto flex items-center gap-2.5 text-sm font-medium">
            <ThemeToggle />

            {/* Botón discreto de Cuenta a la izquierda de Carrito */}
            {isAuthenticated && customer ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  aria-expanded={accountMenuOpen}
                  className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white"
                    style={{ backgroundColor: primary }}
                  >
                    {(customer.firstName || customer.name).slice(0, 2).toUpperCase()}
                  </span>
                  <span className="max-w-[90px] truncate">
                    {customer.firstName || customer.name.split(' ')[0]}
                  </span>
                </button>
                {accountMenuOpen && (
                  <div
                    onMouseLeave={() => setAccountMenuOpen(false)}
                    className="absolute right-0 z-50 mt-1.5 w-44 overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 text-xs shadow-xl dark:border-white/10 dark:bg-neutral-900"
                  >
                    <Link
                      to="/account/orders"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block px-3.5 py-2 text-neutral-700 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-white/10"
                    >
                      Mis pedidos
                    </Link>
                    <Link
                      to="/account/profile"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block px-3.5 py-2 text-neutral-700 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-white/10"
                    >
                      Mi perfil
                    </Link>
                    <Link
                      to="/account/addresses"
                      onClick={() => setAccountMenuOpen(false)}
                      className="block px-3.5 py-2 text-neutral-700 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-white/10"
                    >
                      Mis direcciones
                    </Link>
                    {canAccessBm && (
                      <Link
                        to={bmUrl}
                        onClick={() => setAccountMenuOpen(false)}
                        className="block border-t border-neutral-100 px-3.5 py-2 font-semibold text-sky-700 hover:bg-sky-50 dark:border-white/10 dark:text-sky-400 dark:hover:bg-sky-500/10"
                      >
                        Business Manager
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        logout();
                      }}
                      className="block w-full border-t border-neutral-100 px-3.5 py-2 text-left font-semibold text-rose-600 hover:bg-rose-50 dark:border-white/10 dark:text-rose-400 dark:hover:bg-rose-950/30"
                    >
                      Cerrar sesión
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                to="/login"
                aria-label="Iniciar sesión o crear cuenta"
                className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                >
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span>Cuenta</span>
              </Link>
            )}

            {/* Contenedor de Carrito + Popover en Hover (desktop); clic navega directo a /cart */}
            <div
              className="relative"
              onMouseEnter={handleCartMouseEnter}
              onMouseLeave={handleCartMouseLeave}
            >
              <Link
                to="/cart"
                onClick={closeMiniCart}
                aria-label={`Carrito con ${itemCount} productos`}
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-white transition hover:opacity-90"
                style={{ backgroundColor: primary }}
              >
                <span>Carrito ({itemCount})</span>
              </Link>

              {miniCartMounted && (
                <div>
                  <Suspense fallback={null}>
                    <MiniCartDrawer isOpen={miniCartOpen} onClose={closeMiniCart} />
                  </Suspense>
                </div>
              )}
            </div>
          </nav>
        </div>

        {/* Barra de categorías padre — Desktop */}
        {categories.length > 0 && (
          <nav
            aria-label="Categorías principales"
            className="hidden border-t border-neutral-100 bg-neutral-50/80 dark:border-neutral-800/80 dark:bg-neutral-900/70 md:block"
          >
            <div className="mx-auto flex max-w-7xl items-center gap-6 overflow-x-auto px-6 py-2 text-sm">
              <Link
                to="/"
                className={`whitespace-nowrap font-medium transition ${
                  !activeCategory
                    ? 'text-neutral-900 underline underline-offset-4 dark:text-white'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'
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
                      ? 'text-neutral-900 underline underline-offset-4 dark:text-white'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'
                  }`}
                >
                  {cat.name}
                </Link>
              ))}
              <Link
                to="/?onSale=true"
                className="whitespace-nowrap font-semibold text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
              >
                Ofertas
              </Link>
            </div>
          </nav>
        )}
      </header>

      {/* DRAWER LATERAL MÓVIL (Cuenta · BM · Categorías · Preferencias) */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
          className="fixed inset-0 z-50 flex md:hidden"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />

          {/* Panel lateral */}
          <aside className="relative z-10 flex h-full w-[85vw] max-w-xs flex-col bg-white shadow-2xl dark:bg-neutral-950">
            {/* Cabecera del Drawer */}
            <div className="flex h-14 flex-none items-center justify-between border-b border-neutral-200 px-4 dark:border-neutral-800">
              <span className="truncate text-sm font-bold text-neutral-900 dark:text-neutral-100">
                {tenant?.branding.brandMode === 'personal'
                  ? tenant.branding.displayName || tenant.name
                  : tenant?.name ?? 'Menú'}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Contenido desplazable */}
            <div className="flex-1 overflow-y-auto divide-y divide-neutral-200 dark:divide-neutral-800">
              {/* 1. Cuenta */}
              <div className="p-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                  Cuenta
                </p>
                {isAuthenticated && customer ? (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      aria-expanded={mobileAccountOpen}
                      onClick={() => setMobileAccountOpen((open) => !open)}
                      className="flex min-h-[52px] w-full items-center gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50 p-2.5 text-left transition hover:bg-neutral-100 dark:border-white/10 dark:bg-neutral-900 dark:hover:bg-neutral-800/80"
                    >
                      <span
                        className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: primary }}
                      >
                        {(customer.firstName || customer.name).slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-neutral-900 dark:text-neutral-100">
                          {customer.name}
                        </p>
                        <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                          {customer.email}
                        </p>
                      </div>
                      <svg
                        className={`h-4 w-4 flex-none text-neutral-500 transition-transform duration-200 dark:text-neutral-400 ${
                          mobileAccountOpen ? 'rotate-180' : ''
                        }`}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        aria-hidden="true"
                      >
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>

                    <div
                      className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                        mobileAccountOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                      }`}
                    >
                      <div className="overflow-hidden">
                        <div className="space-y-0.5 pt-1 text-sm">
                          <Link
                            to="/account/orders"
                            onClick={() => setMobileMenuOpen(false)}
                            tabIndex={mobileAccountOpen ? 0 : -1}
                            className="flex min-h-[40px] items-center rounded-lg px-2.5 text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-900"
                          >
                            Mis pedidos
                          </Link>
                          <Link
                            to="/account/profile"
                            onClick={() => setMobileMenuOpen(false)}
                            tabIndex={mobileAccountOpen ? 0 : -1}
                            className="flex min-h-[40px] items-center rounded-lg px-2.5 text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-900"
                          >
                            Mi perfil
                          </Link>
                          <Link
                            to="/account/addresses"
                            onClick={() => setMobileMenuOpen(false)}
                            tabIndex={mobileAccountOpen ? 0 : -1}
                            className="flex min-h-[40px] items-center rounded-lg px-2.5 text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-900"
                          >
                            Mis direcciones
                          </Link>
                          <button
                            type="button"
                            tabIndex={mobileAccountOpen ? 0 : -1}
                            onClick={() => {
                              setMobileMenuOpen(false);
                              logout();
                            }}
                            className="flex min-h-[40px] w-full items-center rounded-lg px-2.5 text-left font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                          >
                            Cerrar sesión
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 text-xs font-semibold text-white transition hover:opacity-90"
                    style={{ backgroundColor: primary }}
                  >
                    Iniciar sesión / Crear cuenta
                  </Link>
                )}
              </div>

              {/* 2. Acceso a Business Manager (solo roles administrativos) */}
              {canAccessBm && (
                <div className="p-4">
                  <Link
                    to={bmUrl}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-[42px] items-center justify-between rounded-xl border border-sky-200 bg-sky-50 px-3.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-300"
                  >
                    <span>Business Manager</span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                </div>
              )}

              {/* 3. Categorías */}
              <nav aria-label="Categorías de la tienda" className="p-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                  Categorías
                </p>
                <ul className="space-y-0.5 text-sm">
                  <li>
                    <Link
                      to="/"
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex min-h-[40px] items-center rounded-lg px-2.5 font-medium ${
                        !activeCategory
                          ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-white'
                          : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-900'
                      }`}
                    >
                      Todo el catálogo
                    </Link>
                  </li>
                  {categories.map((cat) => (
                    <li key={cat.id}>
                      <Link
                        to={`/?category=${cat.slug}`}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex min-h-[40px] items-center rounded-lg px-2.5 font-medium ${
                          activeCategory === cat.slug
                            ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-white'
                            : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-900'
                        }`}
                      >
                        {cat.name}
                      </Link>
                    </li>
                  ))}
                  <li>
                    <Link
                      to="/?sort=best_sellers"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex min-h-[40px] items-center rounded-lg px-2.5 font-semibold text-orange-600 hover:bg-orange-50 dark:text-orange-400 dark:hover:bg-orange-950/30"
                    >
                      Más vendidos
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/?onSale=true"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex min-h-[40px] items-center rounded-lg px-2.5 font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                    >
                      Ofertas
                    </Link>
                  </li>
                </ul>
              </nav>
            </div>

            {/* 4. Preferencias (abajo): Modo Claro / Oscuro */}
            <div className="flex-none border-t border-neutral-200 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] dark:border-neutral-800">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                Preferencias
              </p>
              <MobileThemeSegmented />
            </div>
          </aside>
        </div>
      )}

      {disabledNotice && (
        <div
          role="alert"
          className="border-b border-rose-300 bg-rose-50 px-4 py-2.5 text-center text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/60 dark:text-rose-200"
        >
          <span>{disabledNotice}</span>
          <button
            type="button"
            onClick={clearDisabledNotice}
            className="ml-3 underline hover:opacity-80"
          >
            Cerrar
          </button>
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>

      <StorefrontFooter tenant={tenant} />

      {/* Toast de confirmación al agregar al carrito (estilo SFRA) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-4 bottom-4 z-50 flex items-start gap-3 rounded-xl border border-neutral-700 bg-neutral-900 px-4 py-3 text-white shadow-2xl sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-20 sm:w-96"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full bg-green-500 text-xs font-bold text-white"
          >
            ✓
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">{toast.message}</p>
            {toast.productName && (
              <p className="mt-0.5 truncate text-xs text-neutral-300">{toast.productName}</p>
            )}
            <Link
              to="/cart"
              onClick={dismissCartToast}
              className="mt-1.5 inline-block text-xs font-semibold text-white underline hover:text-neutral-200"
            >
              Ver carrito
            </Link>
          </div>
          <button
            type="button"
            onClick={dismissCartToast}
            aria-label="Cerrar notificación"
            className="rounded p-1 text-neutral-400 hover:bg-white/10 hover:text-white"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export function StorefrontLayout() {
  return (
    <TenantProvider>
      <CustomerAuthProvider>
        <CartProvider>
          <StorefrontShell />
        </CartProvider>
      </CustomerAuthProvider>
    </TenantProvider>
  );
}
