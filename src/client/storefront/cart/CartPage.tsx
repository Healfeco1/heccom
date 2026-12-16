import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { getDisImageProps } from '@shared/helpers/disImageHelper';
import type { CartViewModel, MiniCartViewModel } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useCart, useTenant } from '../../core/store';
import { QuantityStepper } from '../layout/QuantityStepper';
import { FreeShippingBar } from './FreeShippingBar';

export function CartPage() {
  const { tenant } = useTenant();
  const { syncCartCount } = useCart();
  const minOrderQty = Math.max(1, tenant?.minOrderQty ?? 1);
  const maxOrderQty = Math.max(minOrderQty, tenant?.maxOrderQty ?? 10);
  const [cart, setCart] = useState<CartViewModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponMessage, setCouponMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    apiFetch<{ cart: CartViewModel }>('/cart', { signal: controller.signal })
      .then(({ cart: data }) => {
        setCart(data);
        syncCartCount(data.itemCount);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar tu carrito');
        setLoading(false);
      });

    return () => controller.abort();
  }, [syncCartCount]);

  const updateQuantity = async (productId: string, nextQuantity: number) => {
    setBusyProductId(productId);
    setError(null);
    try {
      const response = await apiFetch<{ cart: CartViewModel; miniCart: MiniCartViewModel }>(
        '/cart/update',
        {
          method: 'PATCH',
          body: JSON.stringify({ productId, quantity: nextQuantity }),
        }
      );
      setCart(response.cart);
      syncCartCount(response.miniCart.itemCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la cantidad');
    } finally {
      setBusyProductId(null);
    }
  };

  const handleApplyCoupon = async (event: FormEvent) => {
    event.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code) return;

    setCouponBusy(true);
    setCouponMessage(null);
    setError(null);
    try {
      const response = await apiFetch<{ cart: CartViewModel; miniCart: MiniCartViewModel }>(
        '/cart/coupon',
        {
          method: 'POST',
          body: JSON.stringify({ code, action: 'apply' }),
        }
      );
      setCart(response.cart);
      syncCartCount(response.miniCart.itemCount);
      setCouponInput('');
      setCouponMessage(`Cupón ${code} aplicado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo aplicar el cupón');
    } finally {
      setCouponBusy(false);
    }
  };

  const handleRemoveCoupon = async (code: string) => {
    setCouponBusy(true);
    setCouponMessage(null);
    setError(null);
    try {
      const response = await apiFetch<{ cart: CartViewModel; miniCart: MiniCartViewModel }>(
        '/cart/coupon',
        {
          method: 'POST',
          body: JSON.stringify({ code, action: 'remove' }),
        }
      );
      setCart(response.cart);
      syncCartCount(response.miniCart.itemCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo quitar el cupón');
    } finally {
      setCouponBusy(false);
    }
  };

  if (loading && !cart) {
    return (
      <div className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
        Cargando carrito...
      </div>
    );
  }

  const items = cart?.items ?? [];

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Tu Carrito</h1>
        <Link
          to="/"
          className="text-sm font-medium text-neutral-600 underline hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
        >
          Seguir comprando
        </Link>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 p-10 text-center dark:border-white/15">
          <p className="text-sm text-neutral-600 dark:text-neutral-400">Tu carrito está vacío.</p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-full px-5 py-2.5 text-sm font-semibold text-white"
            style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
          >
            Ver catálogo
          </Link>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <ul className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200 bg-white px-4 dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 sm:px-6">
            {items.map((item) => {
              const imgProps = getDisImageProps(item.imagePath, 'thumb', item.name);
              const isBusy = busyProductId === item.productId;
              const variantText = item.variationAttributes
                ? Object.entries(item.variationAttributes)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ')
                : null;

              return (
                <li key={item.id} className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center">
                  <div className="flex flex-1 gap-4">
                    <Link to={`/p/${item.slug}`} className="flex-none">
                      <img
                        {...imgProps}
                        height={imgProps.width}
                        className="h-20 w-20 rounded-xl bg-neutral-100 object-cover dark:bg-neutral-800"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/p/${item.slug}`}
                        className="text-sm font-semibold text-neutral-900 hover:underline dark:text-neutral-100"
                      >
                        {item.name}
                      </Link>
                      {variantText && (
                        <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                          {variantText}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                        SKU: {item.sku} · {item.formattedUnitPrice} c/u
                      </p>
                      {item.maxAvailable !== null && (
                        <p className="mt-0.5 text-xs text-neutral-400 dark:text-neutral-500">
                          Disponibles: {item.maxAvailable}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <QuantityStepper
                      value={item.quantity}
                      min={minOrderQty}
                      max={
                        item.maxAvailable !== null
                          ? Math.min(maxOrderQty, item.maxAvailable)
                          : maxOrderQty
                      }
                      disabled={isBusy || !item.inStock}
                      size="sm"
                      label={`Cantidad de ${item.name}`}
                      onChange={(nextQty) => updateQuantity(item.productId, nextQty)}
                    />

                    <div className="text-right">
                      <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                        {item.formattedLineTotal}
                      </p>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateQuantity(item.productId, 0)}
                        className="mt-0.5 text-xs text-red-600 hover:underline disabled:opacity-40 dark:text-red-400"
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <aside className="space-y-5 rounded-2xl border border-neutral-200 bg-neutral-50 p-5 dark:border-neutral-800 dark:bg-neutral-900">
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
              Resumen del pedido
            </h2>

            <FreeShippingBar
              subtotalCents={Math.max(
                0,
                (cart?.totals.subtotalCents ?? 0) - (cart?.totals.discountCents ?? 0)
              )}
              freeShippingMinCents={tenant?.freeShippingMinCents}
              deliveryEnabled={tenant?.deliveryEnabled}
              currency={tenant?.currency}
              locale={tenant?.locale}
            />

            <form onSubmit={handleApplyCoupon} className="space-y-2">
              <label
                htmlFor="coupon-code"
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                ¿Tienes un cupón? (Prueba <code className="font-semibold">BIENVENIDO10</code>)
              </label>
              <div className="flex gap-2">
                <input
                  id="coupon-code"
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="Código de cupón"
                  className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm uppercase text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
                <button
                  type="submit"
                  disabled={couponBusy || !couponInput.trim()}
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
                >
                  Aplicar
                </button>
              </div>
              {couponMessage && (
                <p role="status" className="text-xs font-medium text-green-700 dark:text-green-400">
                  {couponMessage}
                </p>
              )}
            </form>

            {cart && cart.appliedCouponCodes.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {cart.appliedCouponCodes.map((code) => (
                  <span
                    key={code}
                    className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800 dark:bg-green-950/60 dark:text-green-300"
                  >
                    {code}
                    <button
                      type="button"
                      disabled={couponBusy}
                      onClick={() => handleRemoveCoupon(code)}
                      aria-label={`Quitar cupón ${code}`}
                      className="hover:opacity-75"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {cart && (
              <dl className="space-y-2 border-t border-neutral-200 pt-4 text-sm dark:border-neutral-800">
                <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                  <dt>Subtotal</dt>
                  <dd>{cart.totals.formattedSubtotal}</dd>
                </div>

                {cart.appliedDiscounts.map((discount) => (
                  <div
                    key={`${discount.promotionId}-${discount.code ?? ''}`}
                    className="flex justify-between text-green-700 dark:text-green-400"
                  >
                    <dt>{discount.name}</dt>
                    <dd>-{discount.formattedDiscount}</dd>
                  </div>
                ))}

                <div className="flex justify-between border-t border-neutral-200 pt-3 text-base font-bold text-neutral-900 dark:border-neutral-800 dark:text-neutral-100">
                  <dt>Total</dt>
                  <dd>{cart.totals.formattedTotal}</dd>
                </div>
              </dl>
            )}

            <Link
              to="/checkout"
              className="block w-full rounded-full px-5 py-3 text-center text-sm font-semibold text-white transition hover:opacity-90"
              style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
            >
              Finalizar pedido
            </Link>
          </aside>
        </div>
      )}
    </section>
  );
}

export default CartPage;
