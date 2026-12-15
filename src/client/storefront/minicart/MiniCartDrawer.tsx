import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDisImageProps } from '@shared/helpers/disImageHelper';
import type { MiniCartViewModel } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useCart, useTenant } from '../../core/store';
import { FreeShippingBar } from '../cart/FreeShippingBar';

interface MiniCartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

function TrashIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2" />
      <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

/**
 * Mini Cart Popover estilo SFRA anclado debajo del botón de carrito en desktop.
 * Se carga bajo demanda mediante `React.lazy()` únicamente al interactuar con el carrito.
 */
export function MiniCartDrawer({ isOpen, onClose }: MiniCartDrawerProps) {
  const { tenant } = useTenant();
  const { refreshTick, syncCartCount, removeItem } = useCart();
  const [miniCart, setMiniCart] = useState<MiniCartViewModel | null>(null);
  const [loading, setLoading] = useState(false);
  const [removingProductId, setRemovingProductId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    apiFetch<{ miniCart: MiniCartViewModel }>('/cart/minicart', {
      signal: controller.signal,
    })
      .then(({ miniCart: data }) => {
        setMiniCart(data);
        syncCartCount(data.itemCount);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el carrito');
        setLoading(false);
      });

    return () => controller.abort();
  }, [isOpen, refreshTick, syncCartCount]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleRemove = async (productId: string) => {
    setRemovingProductId(productId);
    setError(null);
    try {
      const response = await removeItem(productId);
      setMiniCart(response.miniCart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el producto');
    } finally {
      setRemovingProductId(null);
    }
  };

  if (!isOpen) return null;

  const items = miniCart?.items ?? [];

  return (
    <div
      role="dialog"
      aria-label="Resumen del carrito"
      className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900 sm:w-96"
    >
      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3 dark:border-neutral-800">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          Tu carrito {miniCart ? `(${miniCart.itemCount})` : ''}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar resumen del carrito"
          className="rounded-md px-2 py-0.5 text-xs text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
        >
          ×
        </button>
      </div>

      <div className="max-h-72 overflow-y-auto px-4 py-2">
        {loading && !miniCart && (
          <p className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
            Cargando carrito...
          </p>
        )}

        {error && (
          <p role="alert" className="my-2 rounded-lg bg-red-50 p-2.5 text-xs text-red-700 dark:bg-red-950/60 dark:text-red-300">
            {error}
          </p>
        )}

        {!loading && !error && items.length === 0 && (
          <p className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
            Aún no has agregado productos.
          </p>
        )}

        {items.length > 0 && (
          <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {items.map((item) => {
              const imgProps = getDisImageProps(item.imagePath, 'thumb', item.name);
              const isRemoving = removingProductId === item.productId;
              const variantLabel = item.variationAttributes
                ? Object.entries(item.variationAttributes)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ')
                : null;

              return (
                <li
                  key={item.id}
                  className={`flex gap-3 py-2.5 transition-opacity ${
                    isRemoving ? 'pointer-events-none opacity-50' : ''
                  }`}
                >
                  <Link to={`/p/${item.slug}`} onClick={onClose} className="flex-none">
                    <img
                      {...imgProps}
                      height={imgProps.width}
                      className="h-14 w-14 rounded-lg bg-neutral-100 object-cover dark:bg-neutral-800"
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/p/${item.slug}`}
                        onClick={onClose}
                        className="line-clamp-1 text-xs font-semibold text-neutral-900 hover:underline dark:text-neutral-100"
                      >
                        {item.name}
                      </Link>
                      <button
                        type="button"
                        disabled={isRemoving}
                        onClick={() => handleRemove(item.productId)}
                        aria-label="Eliminar producto"
                        title="Eliminar producto"
                        className="flex-none rounded p-0.5 text-neutral-400 transition-colors hover:text-red-500"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                    {variantLabel && (
                      <p className="mt-0.5 truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                        {variantLabel}
                      </p>
                    )}
                    <div className="mt-1 flex items-center justify-between text-xs text-neutral-600 dark:text-neutral-400">
                      <span>Cant.: {item.quantity}</span>
                      <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                        {item.formattedLineTotal}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-neutral-100 bg-neutral-50/80 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-950/60">
        {items.length > 0 && (
          <div className="mb-2.5">
            <FreeShippingBar
              subtotalCents={items.reduce((sum, item) => sum + item.lineTotalCents, 0)}
              freeShippingMinCents={tenant?.freeShippingMinCents}
              deliveryEnabled={tenant?.deliveryEnabled}
              currency={tenant?.currency}
              locale={tenant?.locale}
              compact
            />
          </div>
        )}
        <div className="mb-3 flex items-center justify-between text-sm">
          <span className="text-neutral-600 dark:text-neutral-400">Subtotal</span>
          <span className="font-bold text-neutral-900 dark:text-neutral-100">
            {miniCart?.formattedSubtotal ?? '$0.00'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Link
            to="/cart"
            onClick={onClose}
            className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-center text-xs font-semibold text-neutral-900 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
          >
            Ver carrito
          </Link>
          <Link
            to="/checkout"
            onClick={onClose}
            aria-disabled={items.length === 0}
            className={`rounded-full px-3 py-2 text-center text-xs font-semibold text-white ${
              items.length === 0 ? 'pointer-events-none opacity-40' : 'hover:opacity-90'
            }`}
            style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
          >
            Finalizar pedido
          </Link>
        </div>
      </div>
    </div>
  );
}

export default MiniCartDrawer;
