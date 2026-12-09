import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { getDisImageProps } from '@shared/helpers/disImageHelper';
import type { CartViewModel, MiniCartViewModel } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useCart } from '../../core/store';

export function CartPage() {
  const { syncCartCount } = useCart();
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
      <div className="py-12 text-center text-sm text-gray-500">Cargando carrito...</div>
    );
  }

  const items = cart?.items ?? [];

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Tu Carrito</h1>
        <Link to="/" className="text-sm font-medium text-gray-600 hover:text-gray-900 underline">
          Seguir comprando
        </Link>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 p-10 text-center">
          <p className="text-sm text-gray-600">Tu carrito está vacío.</p>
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
          <ul className="divide-y divide-gray-200 rounded-2xl border border-gray-200 bg-white px-4 sm:px-6">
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
                        className="h-20 w-20 rounded-xl bg-gray-100 object-cover"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/p/${item.slug}`}
                        className="text-sm font-semibold text-gray-900 hover:underline"
                      >
                        {item.name}
                      </Link>
                      {variantText && (
                        <p className="mt-0.5 text-xs text-gray-500">{variantText}</p>
                      )}
                      <p className="mt-1 text-xs text-gray-500">
                        SKU: {item.sku} · {item.formattedUnitPrice} c/u
                      </p>
                      {item.maxAvailable !== null && (
                        <p className="mt-0.5 text-xs text-gray-400">
                          Disponibles: {item.maxAvailable}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="inline-flex items-center rounded-lg border border-gray-300">
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label={`Disminuir cantidad de ${item.name}`}
                        onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                        className="px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="min-w-8 text-center text-sm font-medium text-gray-900">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={
                          isBusy ||
                          (item.maxAvailable !== null && item.quantity >= item.maxAvailable)
                        }
                        aria-label={`Aumentar cantidad de ${item.name}`}
                        onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                        className="px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>

                    <div className="text-right">
                      <p className="text-sm font-bold text-gray-900">
                        {item.formattedLineTotal}
                      </p>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateQuantity(item.productId, 0)}
                        className="mt-0.5 text-xs text-red-600 hover:underline disabled:opacity-40"
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <aside className="space-y-5 rounded-2xl border border-gray-200 bg-gray-50 p-5">
            <h2 className="text-lg font-semibold text-gray-900">Resumen del pedido</h2>

            <form onSubmit={handleApplyCoupon} className="space-y-2">
              <label htmlFor="coupon-code" className="block text-xs font-medium text-gray-700">
                ¿Tienes un cupón? (Prueba <code className="font-semibold">BIENVENIDO10</code>)
              </label>
              <div className="flex gap-2">
                <input
                  id="coupon-code"
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="Código de cupón"
                  className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm uppercase"
                />
                <button
                  type="submit"
                  disabled={couponBusy || !couponInput.trim()}
                  className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-40"
                >
                  Aplicar
                </button>
              </div>
              {couponMessage && (
                <p role="status" className="text-xs font-medium text-green-700">
                  {couponMessage}
                </p>
              )}
            </form>

            {cart && cart.appliedCouponCodes.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {cart.appliedCouponCodes.map((code) => (
                  <span
                    key={code}
                    className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800"
                  >
                    {code}
                    <button
                      type="button"
                      disabled={couponBusy}
                      onClick={() => handleRemoveCoupon(code)}
                      aria-label={`Quitar cupón ${code}`}
                      className="hover:text-green-950"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {cart && (
              <dl className="space-y-2 border-t border-gray-200 pt-4 text-sm">
                <div className="flex justify-between text-gray-600">
                  <dt>Subtotal</dt>
                  <dd>{cart.totals.formattedSubtotal}</dd>
                </div>

                {cart.appliedDiscounts.map((discount) => (
                  <div
                    key={`${discount.promotionId}-${discount.code ?? ''}`}
                    className="flex justify-between text-green-700"
                  >
                    <dt>{discount.name}</dt>
                    <dd>-{discount.formattedDiscount}</dd>
                  </div>
                ))}

                <div className="flex justify-between border-t border-gray-200 pt-3 text-base font-bold text-gray-900">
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
