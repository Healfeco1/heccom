import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { getDisImageUrl } from '@shared/helpers/disImageHelper';
import type { CartViewModel, MiniCartViewModel, ProductFull } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useCart, useTenant } from '../../core/store';
import { ProductGallery } from './ProductGallery';
import { ProductVideo } from './ProductVideo';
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
  const [addError, setAddError] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [belowFoldVisible, setBelowFoldVisible] = useState(false);
  const belowFoldRef = useRef<HTMLDivElement>(null);
  const { tenant } = useTenant();
  const { syncCartCount, openMiniCart } = useCart();
  const initialParams = useRef(searchParams);
  const requestId = useRef(0);

  // Registrar producto en Recientemente Vistos (localStorage por tenant_id)
  useEffect(() => {
    if (tenant?.id && product) {
      recordRecentlyViewed(tenant.id, product);
    }
  }, [tenant?.id, product?.id]);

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

    const preselected = new URLSearchParams();
    initialParams.current.forEach((value, key) => {
      if (key.startsWith('attr_')) preselected.set(key, value);
    });

    apiFetch<{ product: ProductFull }>(`/product/${encodeURIComponent(slug)}`, {
      params: preselected,
      signal: controller.signal,
    })
      .then(({ product: data }) => {
        if (current !== requestId.current) return;
        setProduct(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el producto');
        setLoading(false);
      });

    window.scrollTo({ top: 0 });
    return () => controller.abort();
  }, [slug]);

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
        <div className="aspect-square rounded-2xl bg-gray-100" />
        <div className="space-y-4">
          <div className="h-8 w-3/4 rounded bg-gray-100" />
          <div className="h-6 w-1/3 rounded bg-gray-100" />
          <div className="h-24 rounded bg-gray-100" />
        </div>
      </div>
    );
  }

  if (error && !product) {
    return (
      <div role="alert" className="mx-auto max-w-md space-y-3 py-16 text-center">
        <h1 className="text-xl font-bold text-gray-900">Producto no disponible</h1>
        <p className="text-sm text-gray-600">{error}</p>
        <Link to="/" className="inline-block text-sm font-medium text-gray-900 underline">
          Volver al catálogo
        </Link>
      </div>
    );
  }

  if (!product) return null;

  const hasBuyableVariant =
    product.productType === 'standard' ||
    (Boolean(product.variantId) && product.variantId !== product.id);
  const canAddToCart = hasBuyableVariant && product.inventory.inStock && !updating && !adding;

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
            quantity: 1,
          }),
        }
      );
      syncCartCount(response.miniCart.itemCount);
      setAddedFeedback(true);
      openMiniCart();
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
  const poster = getDisImageUrl(product.gallery[0]?.path ?? product.imagePath, 'pdp');

  return (
    <article className="space-y-6">
      <nav aria-label="Breadcrumb" className="text-xs text-gray-500">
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
        <span className="text-gray-700">{product.name}</span>
      </nav>

      <div className="grid gap-8 md:grid-cols-2">
        <div className="space-y-4">
          <ProductGallery gallery={product.gallery} alt={product.name} />
          {product.videoUrl && <ProductVideo src={product.videoUrl} poster={poster} title={product.name} />}
        </div>

        <div className={`space-y-5 transition-opacity ${updating ? 'opacity-60' : ''}`} aria-busy={updating}>
          <div>
            {product.brand && <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{product.brand}</p>}
            <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">{product.name}</h1>
            <p className="mt-1 text-xs text-gray-400">SKU: {product.sku}</p>
          </div>

          <div className="flex flex-wrap items-baseline gap-3">
            <span className={`text-3xl font-bold ${price.onSale ? 'text-red-600' : 'text-gray-900'}`}>
              {price.formattedEffectivePrice}
            </span>
            {price.onSale && price.formattedListPrice && (
              <>
                <s className="text-lg text-gray-400">{price.formattedListPrice}</s>
                <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                  -{discount}%
                </span>
              </>
            )}
          </div>

          {product.shortDescription && <p className="text-sm text-gray-600">{product.shortDescription}</p>}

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

          <button
            type="button"
            disabled={!canAddToCart}
            onClick={handleAddToCart}
            className="w-full rounded-full px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
          >
            {adding
              ? 'Agregando...'
              : !hasBuyableVariant
                ? 'Selecciona una variante'
                : product.inventory.inStock
                  ? 'Agregar al carrito'
                  : 'Agotado'}
          </button>

          {product.description && (
            <div className="border-t border-gray-100 pt-5">
              <h2 className="mb-2 text-sm font-semibold text-gray-900">Descripción</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-gray-600">
                {product.description}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Zona inferior cargada bajo demanda (Recomendaciones estilo Einstein + Opiniones) */}
      <div ref={belowFoldRef} className="space-y-10 pt-4">
        {belowFoldVisible && (
          <Suspense fallback={null}>
            {tenant?.id && (
              <ProductRecommendations
                tenantId={tenant.id}
                productId={product.id}
                slug={product.slug}
              />
            )}
            <ReviewsSection
              productId={product.id}
              productSlug={product.slug}
              title="Opiniones sobre este producto"
            />
          </Suspense>
        )}
      </div>
    </article>
  );
}

export default PdpPage;
