import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDisImageProps } from '@shared/helpers/disImageHelper';
import type { MiniCartViewModel } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useCart } from '../../core/store';

interface MiniCartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MiniCartDrawer({ isOpen, onClose }: MiniCartDrawerProps) {
  const { refreshTick, syncCartCount } = useCart();
  const [miniCart, setMiniCart] = useState<MiniCartViewModel | null>(null);
  const [loading, setLoading] = useState(false);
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

  if (!isOpen) return null;

  const items = miniCart?.items ?? [];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-label="Mini carrito"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Tu carrito {miniCart ? `(${miniCart.itemCount})` : ''}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2.5 py-1 text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-900"
          >
            Cerrar
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading && !miniCart && (
            <p className="py-10 text-center text-sm text-gray-500">Cargando carrito...</p>
          )}

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          {!loading && !error && items.length === 0 && (
            <div className="py-12 text-center">
              <p className="text-sm text-gray-500">Aún no has agregado productos.</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 text-sm font-medium text-gray-900 underline"
              >
                Seguir explorando
              </button>
            </div>
          )}

          {items.length > 0 && (
            <ul className="divide-y divide-gray-100">
              {items.map((item) => {
                const imgProps = getDisImageProps(item.imagePath, 'thumb', item.name);
                const variantLabel = item.variationAttributes
                  ? Object.entries(item.variationAttributes)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(' · ')
                  : null;

                return (
                  <li key={item.id} className="flex gap-3 py-3">
                    <Link to={`/p/${item.slug}`} onClick={onClose} className="flex-none">
                      <img
                        {...imgProps}
                        height={imgProps.width}
                        className="h-16 w-16 rounded-lg bg-gray-100 object-cover"
                      />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/p/${item.slug}`}
                        onClick={onClose}
                        className="line-clamp-2 text-sm font-medium text-gray-900 hover:underline"
                      >
                        {item.name}
                      </Link>
                      {variantLabel && (
                        <p className="mt-0.5 text-xs text-gray-500">{variantLabel}</p>
                      )}
                      <div className="mt-1 flex items-center justify-between text-xs text-gray-600">
                        <span>Cant.: {item.quantity}</span>
                        <span className="font-semibold text-gray-900">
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

        <div className="border-t border-gray-200 px-5 py-4">
          <div className="mb-4 flex items-center justify-between text-sm">
            <span className="text-gray-600">Subtotal</span>
            <span className="text-base font-bold text-gray-900">
              {miniCart?.formattedSubtotal ?? '$0.00'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/cart"
              onClick={onClose}
              className="rounded-full border border-gray-300 px-4 py-2.5 text-center text-sm font-medium text-gray-900 hover:bg-gray-50"
            >
              Ver carrito
            </Link>
            <Link
              to="/checkout"
              onClick={onClose}
              aria-disabled={items.length === 0}
              className={`rounded-full px-4 py-2.5 text-center text-sm font-semibold text-white ${
                items.length === 0 ? 'pointer-events-none opacity-40' : 'hover:opacity-90'
              }`}
              style={{ backgroundColor: 'var(--brand-primary, #111827)' }}
            >
              Finalizar pedido
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default MiniCartDrawer;
