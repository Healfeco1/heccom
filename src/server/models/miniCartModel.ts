import type { CartViewModel, MiniCartViewModel } from '../../shared/types/index.js';

/**
 * ViewModel skeleton ligero para el Mini Cart Drawer (`/api/cart/minicart`).
 */
export function buildMiniCartViewModel(cart: CartViewModel): MiniCartViewModel {
  return {
    itemCount: cart.itemCount,
    items: cart.items,
    formattedSubtotal: cart.totals.formattedSubtotal,
  };
}
