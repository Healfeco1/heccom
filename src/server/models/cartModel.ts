import type { CartViewModel, FulfillmentMethod } from '../../shared/types/index.js';
import { formatCurrency } from './productTileModel.js';

/**
 * ViewModel skeleton para el carrito completo (`/api/cart`).
 */
export function buildEmptyCartViewModel(
  cartId: string,
  currency = 'MXN',
  locale = 'es-MX',
  fulfillmentMethod: FulfillmentMethod | null = null
): CartViewModel {
  const zero = formatCurrency(0, currency, locale);
  return {
    id: cartId,
    itemCount: 0,
    items: [],
    appliedCouponCodes: [],
    fulfillmentMethod,
    totals: {
      currency,
      subtotalCents: 0,
      discountCents: 0,
      shippingCents: 0,
      totalCents: 0,
      formattedSubtotal: zero,
      formattedDiscount: zero,
      formattedShipping: zero,
      formattedTotal: zero,
    },
  };
}
