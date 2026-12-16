import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { formatSoldCount } from '@shared/helpers/soldCountFormatter';
import type { CartViewModel, MiniCartViewModel, ProductFull, ReviewsResponse } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { trackAddToCart, trackViewContent } from '../../core/analytics';
import { useCart, useTenant } from '../../core/store';
import { QuantityStepper } from '../layout/QuantityStepper';
import { PdpAccordion } from './PdpAccordion';
import { ProductGallery } from './ProductGallery';
import { recordRecentlyViewed } from './recentlyViewed';
import { VariantSelector } from './VariantSelector';

const ProductRecommendations = lazy(() => import('./ProductRecommendations'));
const ReviewsSection = lazy(() => import('../reviews/ReviewsSection'));

function attrParams(selection: Record<string, string>): URLSearchParams {
  const params = new URLSearchParams();
  Object.entries(selection).forEach(([name, value]) => params.set(`attr_${name}`, value));
  return params;
}

function StockLabel({ product }: { product: ProductFull }) {
  const { ats, perpetual, inStock } = product.inventory;
  if (!inStock) return <p className="text-sm font-medium text-red-600">Agotado</p>;
  if (perpetual) return <p className="text-sm font-medium text-green-700">Disponible</p>;
  if (ats <= 3) return <p className="text-sm font-medium text-amber-600">¡Últimas {ats} piezas!</p>;
  return <p className="text-sm font-medium text-green-700">{ats} disponibles</p>;
}

export function PdpPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [product, setProduct] = useState<ProductFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [addError, setAddError] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [belowFoldVisible, setBelowFoldVisible] = useState(false);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [reviewsData, setReviewsData] = useState<ReviewsResponse | null>(null);
  const belowFoldRef = useRef<HTMLDivElement>(null);
  const reviewsSectionRef = useRef<HTMLDivElement>(null);
  const primaryAddToCartRef = useRef<HTMLDivElement>(null);
  const { tenant } = useTenant();
  const { syncCartCount, showCartToast } = useCart();
  const initialParams = useRef(searchParams);
  const requestId = useRef(0);

  // Registrar producto en Recientemente Vistos (localStorage por tenant_id)
  useEffect(() => {
    if (tenant?.id && product) {
      recordRecentlyViewed(tenant.id, product);
    }
  }, [tenant?.id, product?.id]);

  // Reiniciar / ajustar cantidad al cambiar de variante o límites del tenant
  const minOrderQty = Math.max(1, tenant?.minOrderQty ?? 1);
  const maxOrderQty = Math.max(minOrderQty, tenant?.maxOrderQty ?? 10);
  const maxSelectableQty = product
    ? product.inventory.perpetual
      ? Math.min(maxOrderQty, 99)
      : Math.min(maxOrderQty, product.inventory.ats)
    : maxOrderQty;

  useEffect(() => {
    if (!product) return;
    setQuantity(Math.min(minOrderQty, Math.max(1, maxSelectableQty)));
  }, [product?.variantId, minOrderQty, maxSelectableQty]);

  // Cargar recomendaciones y reseñas solo cuando el usuario hace scroll hacia la zona inferior
  useEffect(() => {
    setBelowFoldVisible(false);
  }, [slug]);

  useEffect(() => {
    const node = belowFoldRef.current;
    if (!node || belowFoldVisible) return;
    if (!('IntersectionObserver' in window)) {
      setBelowFoldVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setBelowFoldVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [belowFoldVisible, product?.id]);

  // Carga inicial (y al cambiar de producto); respeta ?attr_* de la URL.
  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    const current = ++requestId.current;
    setLoading(true);
    setError(null);

    const directAttrKeys = new Set(['color', 'talla', 'sabor', 'presentacion', 'tamano']);
    const preselected = new URLSearchParams();
    initialParams.current.forEach((value, key) => {
      if (key.startsWith('attr_') || directAttrKeys.has(key.toLowerCase())) {
        preselected.set(key, value);
      }
    });

    apiFetch<{ product: ProductFull }>(`/product/${encodeURIComponent(slug)}`, {
      params: preselected,
      signal: controller.signal,
    })
      .then(({ product: data }) => {
        if (current !== requestId.current) return;
        setProduct(data);
        setLoading(false);
        trackViewContent({
          id: data.variantId || data.id,
          sku: data.sku,
          name: data.name,
          priceCents: data.price.effectivePriceCents,
          currency: tenant?.currency,
        });
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el producto');
        setLoading(false);
      });

    window.scrollTo({ top: 0 });
    return () => controller.abort();
  }, [slug]);

  // Consulta reseñas aprobadas estrictamente de este product.id (1 sola petición compartida)
  useEffect(() => {
    if (!product?.id || tenant?.storefrontFeatures?.show_reviews === false) {
      setReviewsData(null);
      return;
    }
    const controller = new AbortController();
    apiFetch<ReviewsResponse>('/reviews', {
      params: { productId: product.id },
      signal: controller.signal,
    })
      .then((res) => setReviewsData(res))
      .catch((err) => {
        if (!isAbortError(err)) setReviewsData(null);
      });
    return () => controller.abort();
  }, [product?.id, tenant?.storefrontFeatures?.show_reviews]);

  // Sticky Add to Cart en móvil: aparece cuando el botón principal sale del viewport
  useEffect(() => {
    const el = primaryAddToCartRef.current;
    if (!el || !product) {
      setShowStickyBar(false);
      return;
    }
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setShowStickyBar(!entry.isIntersecting);
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [product?.id]);

  // Cambio de variante sin recargar: consulta /api/product/variation.
  const handleSelect = (attribute: string, value: string) => {
    if (!product || !slug) return;
    const selection = { ...product.selectedAttributes, [attribute]: value };
    const params = attrParams(selection);
    params.set('slug', product.slug);
    params.set('changed', attribute);

    const current = ++requestId.current;
    setUpdating(true);
    setAddError(null);
    setAddedFeedback(false);

    apiFetch<{ product: ProductFull }>('/product/variation', { params })
      .then(({ product: data }) => {
        if (current !== requestId.current) return; // llegó una respuesta más reciente
        setProduct(data);
        const next = new URLSearchParams(searchParams);
        [...next.keys()].filter((k) => k.startsWith('attr_')).forEach((k) => next.delete(k));
        attrParams(data.selectedAttributes).forEach((v, k) => next.set(k, v));
        setSearchParams(next, { replace: true });
      })
      .catch((err: unknown) => {
        if (current === requestId.current) {
          setError(err instanceof Error ? err.message : 'No se pudo actualizar la variante');
        }
      })
      .finally(() => {
        if (current === requestId.current) setUpdating(false);
      });
  };

  if (loading && !product) {
    return (
      <div className="grid animate-pulse gap-8 md:grid-cols-2" aria-busy="true">
        <div className="aspect-square rounded-2xl bg-neutral-100 dark:bg-neutral-900" />
        <div className="space-y-4">
          <div className="h-8 w-3/4 rounded bg-neutral-100 dark:bg-neutral-900" />
          <div className="h-6 w-1/3 rounded bg-neutral-100 dark:bg-neutral-900" />
          <div className="h-24 rounded bg-neutral-100 dark:bg-neutral-900" />
        </div>
      </div>
    );
  }

  if (error && !product) {
    return (
      <div role="alert" className="mx-auto max-w-md space-y-3 py-16 text-center">
        <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
          Producto no disponible
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">{error}</p>
        <Link
          to="/"
          className="inline-block text-sm font-medium text-neutral-900 underline dark:text-neutral-100"
        >
          Volver al catálogo
        </Link>
      </div>
    );
  }

  if (!product) return null;

  const hasBuyableVariant =
    product.productType === 'standard' ||
    (Boolean(product.variantId) && product.variantId !== product.id);
  const hasValidPrice = product.price.effectivePriceCents > 0;
  const effectiveStockAvailable = product.inventory.inStock && maxSelectableQty >= minOrderQty;
  const canAddToCart =
    hasBuyableVariant && hasValidPrice && effectiveStockAvailable && !updating && !adding;

  const handleAddToCart = async () => {
    if (!canAddToCart) {
      if (!hasBuyableVariant) {
        setAddError('Selecciona una combinación válida de variantes antes de agregar al carrito.');
      }
      return;
    }

    setAdding(true);
    setAddError(null);
    setAddedFeedback(false);

    try {
      const response = await apiFetch<{ cart: CartViewModel; miniCart: MiniCartViewModel }>(
        '/cart/add',
        {
          method: 'POST',
          body: JSON.stringify({
            productId: product.variantId,
            quantity,
          }),
        }
      );
      syncCartCount(response.miniCart.itemCount);
      trackAddToCart({
        id: product.variantId || product.id,
        sku: product.sku,
        name: product.name,
        priceCents: product.price.effectivePriceCents,
        currency: tenant?.currency,
        quantity,
      });
      setAddedFeedback(true);
      const plural = quantity === 1 ? 'agregado' : 'agregados';
      showCartToast(undefined, `${quantity} × ${product.name} ${plural} al carrito`);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'No se pudo agregar al carrito');
    } finally {
      setAdding(false);
    }
  };

  const { price } = product;
  const discount =
    price.onSale && price.listPriceCents
      ? Math.round((1 - price.effectivePriceCents / price.listPriceCents) * 100)
      : 0;
  const category = product.categories[0];
  const soldLabel = formatSoldCount(product.soldCount);
  const showCategoryRank =
    Boolean(product.isBestSeller) &&
    Boolean(product.categoryRank) &&
    (product.categoryRank?.position ?? 99) <= 3;
  const reviewCount = reviewsData?.summary.totalReviews ?? 0;
  const reviewAvg = reviewsData?.summary.averageRating ?? 0;

  const scrollToReviews = () => {
    setBelowFoldVisible(true);
    window.setTimeout(() => {
      reviewsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  return (
    <article className="space-y-6">
      <nav aria-label="Breadcrumb" className="text-xs text-neutral-500 dark:text-neutral-400">
        <Link to="/" className="hover:underline">
          Catálogo
        </Link>
        {category && (
          <>
            {' / '}
            <Link to={`/?category=${category.slug}`} className="hover:underline">
              {category.name}
            </Link>
          </>
        )}
        {' / '}
        <span className="text-neutral-700 dark:text-neutral-200">{product.name}</span>
      </nav>

      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <ProductGallery
            gallery={product.gallery}
            videoUrl={product.videoUrl}
            alt={product.name}
          />
        </div>

        <div className={`space-y-5 transition-opacity ${updating ? 'opacity-60' : ''}`} aria-busy={updating}>
          <div className="space-y-1.5">
            {(soldLabel || product.brand) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                {soldLabel && <span>Nuevo &nbsp;|&nbsp; {soldLabel}</span>}
                {soldLabel && product.brand && <span aria-hidden="true">·</span>}
                {product.brand && (
                  <span className="font-medium uppercase tracking-wide">{product.brand}</span>
                )}
              </div>
            )}

            {showCategoryRank && product.categoryRank && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="rounded bg-orange-500 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                  MÁS VENDIDO
                </span>
                <Link
                  to={`/?category=${encodeURIComponent(product.categoryRank.categorySlug)}&sort=best_sellers`}
                  className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  {product.categoryRank.position}º en {product.categoryRank.categoryName}
                </Link>
              </div>
            )}

            <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 sm:text-3xl">
              {product.name}
            </h1>

            {reviewCount > 0 && (
              <button
                type="button"
                onClick={scrollToReviews}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 transition hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"
              >
                <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                  {reviewAvg.toFixed(1)}
                </span>
                <span className="inline-flex text-sm leading-none" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <span
                      key={star}
                      className={
                        star <= Math.round(reviewAvg)
                          ? 'text-amber-400'
                          : 'text-neutral-300 dark:text-neutral-700'
                      }
                    >
                      ★
                    </span>
                  ))}
                </span>
                <span className="text-neutral-500 dark:text-neutral-400">({reviewCount})</span>
              </button>
            )}

            <p className="text-xs text-neutral-400 dark:text-neutral-500">SKU: {product.sku}</p>
          </div>

          <div className="flex flex-wrap items-baseline gap-3">
            <span
              className={`text-3xl font-bold ${
                price.onSale
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-neutral-900 dark:text-neutral-100'
              }`}
            >
              {price.formattedEffectivePrice}
            </span>
            {price.onSale && price.formattedListPrice && (
              <>
                <s className="text-lg text-neutral-400 dark:text-neutral-500">
                  {price.formattedListPrice}
                </s>
                <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                  -{discount}%
                </span>
              </>
            )}
          </div>

          {product.shortDescription && (
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              {product.shortDescription}
            </p>
          )}

          {product.attributes.length > 0 && (
            <VariantSelector groups={product.attributes} disabled={updating} onSelect={handleSelect} />
          )}

          <StockLabel product={product} />

          {(error || addError) && (
            <p role="alert" className="text-sm text-red-600">
              {addError ?? error}
            </p>
          )}

          {addedFeedback && !addError && (
            <p role="status" className="text-sm font-medium text-green-700">
              Producto agregado a tu carrito.
            </p>
          )}

          <div ref={primaryAddToCartRef} className="flex items-center gap-3">
            {/* Stepper compacto de cantidad con <select> desplegable en el centro */}
            <QuantityStepper
              value={quantity}
              min={minOrderQty}
              max={effectiveStockAvailable && hasValidPrice ? maxSelectableQty : 0}
              disabled={!effectiveStockAvailable || !hasValidPrice || adding || updating}
              size="md"
              label="Cantidad"
              onChange={(nextQty) => setQuantity(nextQty)}
            />

            <button
              type="button"
              disabled={!canAddToCart}
              onClick={handleAddToCart}
              className="h-12 flex-1 rounded-full px-6 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
            >
              {adding
                ? 'Agregando...'
                : !hasBuyableVariant
                  ? 'Selecciona una variante'
                  : !hasValidPrice
                    ? 'No disponible'
                    : effectiveStockAvailable
                      ? 'Agregar al carrito'
                      : 'Agotado'}
            </button>
          </div>
          {effectiveStockAvailable && (minOrderQty > 1 || maxOrderQty < 99) && (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {minOrderQty > 1 ? `Mínimo ${minOrderQty} · ` : ''}
              Máximo {maxSelectableQty} por pedido
            </p>
          )}

          {/* Tarjeta de confianza / asesoría directa para Marca Personal */}
          {tenant &&
            (tenant.branding.brandMode === 'personal' || Boolean(tenant.branding.advisorBio)) && (
              <div className="rounded-2xl border border-neutral-200 bg-neutral-50/80 p-4 dark:border-white/10 dark:bg-neutral-900/80">
                <div className="flex items-start gap-3">
                  {tenant.branding.avatarUrl ? (
                    <img
                      src={tenant.branding.avatarUrl}
                      alt={tenant.branding.displayName || tenant.name}
                      loading="lazy"
                      decoding="async"
                      className="h-11 w-11 flex-none rounded-full object-cover ring-1 ring-neutral-200 dark:ring-white/15"
                    />
                  ) : (
                    <span
                      className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: tenant.branding.primaryColor ?? '#111827' }}
                    >
                      {(tenant.branding.displayName || tenant.name).slice(0, 2).toUpperCase()}
                    </span>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        {tenant.branding.displayName || tenant.name}
                      </p>
                      {tenant.branding.tagline && (
                        <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {tenant.branding.tagline}
                        </span>
                      )}
                    </div>
                    {tenant.branding.advisorBio && (
                      <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                        {tenant.branding.advisorBio}
                      </p>
                    )}
                    {tenant.whatsappPhone && (
                      <div className="pt-1.5">
                        <a
                          href={`https://wa.me/${tenant.whatsappPhone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(
                            `Hola ${tenant.branding.displayName || tenant.name}, tengo dudas sobre "${product.name}" (SKU: ${product.sku}). ¿Me puedes asesorar?`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-400/30 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                        >
                          <span>¿Tienes dudas? Asesoría directa conmigo</span>
                          <span aria-hidden="true">↗</span>
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

          {product.description && (
            <PdpAccordion
              sections={[
                {
                  id: 'description',
                  title: 'Descripción',
                  defaultOpenDesktop: true,
                  content: <p className="whitespace-pre-line">{product.description}</p>,
                },
              ]}
            />
          )}
        </div>
      </div>

      {/* Zona inferior cargada bajo demanda (Recomendaciones estilo Einstein + Opiniones) */}
      <div ref={belowFoldRef} className="space-y-10 pb-20 pt-4 md:pb-0">
        {belowFoldVisible && (
          <Suspense fallback={null}>
            {tenant?.id &&
              (tenant.storefrontFeatures?.show_related_products !== false ||
                tenant.storefrontFeatures?.show_recently_viewed !== false ||
                tenant.storefrontFeatures?.show_bought_together !== false) && (
                <ProductRecommendations
                  tenantId={tenant.id}
                  productId={product.id}
                  slug={product.slug}
                  showRelatedProducts={tenant.storefrontFeatures?.show_related_products !== false}
                  showRecentlyViewed={tenant.storefrontFeatures?.show_recently_viewed !== false}
                  showBoughtTogether={tenant.storefrontFeatures?.show_bought_together !== false}
                />
              )}
            {tenant?.storefrontFeatures?.show_reviews !== false && reviewCount > 0 && (
              <div ref={reviewsSectionRef} id="pdp-reviews" className="scroll-mt-24">
                <ReviewsSection
                  productId={product.id}
                  productSlug={product.slug}
                  title="Opiniones sobre este producto"
                  initialData={reviewsData}
                />
              </div>
            )}
          </Suspense>
        )}
      </div>

      {/* Barra fija inferior ("Sticky Add to Cart") solo en móvil */}
      <div
        aria-hidden={!showStickyBar}
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur transition-transform duration-200 dark:border-neutral-800 dark:bg-neutral-950/95 md:hidden ${
          showStickyBar ? 'translate-y-0' : 'pointer-events-none translate-y-full'
        }`}
      >
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-neutral-900 dark:text-neutral-100">
              {product.name}
            </p>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                {price.formattedEffectivePrice}
              </span>
              {!effectiveStockAvailable ? (
                <span className="text-[11px] font-medium text-red-600 dark:text-red-400">
                  Agotado
                </span>
              ) : !product.inventory.perpetual && product.inventory.ats <= 3 ? (
                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  Últimas {product.inventory.ats}
                </span>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            disabled={!canAddToCart}
            onClick={handleAddToCart}
            tabIndex={showStickyBar ? 0 : -1}
            className="min-h-[44px] flex-none rounded-full px-5 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
          >
            {adding
              ? 'Agregando...'
              : !hasBuyableVariant
                ? 'Elige variante'
                : !hasValidPrice
                  ? 'No disponible'
                  : effectiveStockAvailable
                    ? 'Agregar al carrito'
                    : 'Agotado'}
          </button>
        </div>
      </div>
    </article>
  );
}

export default PdpPage;
