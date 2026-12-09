import type { ProductPrice } from './product.js';

export type FulfillmentMethod = 'pickup' | 'delivery';

export type PaymentMethod =
  | 'bank_transfer'
  | 'cash_on_delivery'
  | 'pay_in_store'
  | 'stripe'
  | 'mercadopago';

export interface CartItem {
  id: string;
  productId: string;
  sku: string;
  slug: string;
  name: string;
  quantity: number;
  imagePath: string | null;
  thumbUrl: string;
  unitPriceCents: number;
  lineTotalCents: number;
  formattedUnitPrice: string;
  formattedLineTotal: string;
  maxAvailable: number | null;
  inStock: boolean;
  variationAttributes?: Record<string, string>;
}

export interface AppliedDiscount {
  promotionId: string;
  code: string | null;
  name: string;
  scope: 'product' | 'order' | 'shipping';
  discountCents: number;
  formattedDiscount: string;
}

export interface CartTotals {
  currency: string;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  formattedSubtotal: string;
  formattedDiscount: string;
  formattedShipping: string;
  formattedTotal: string;
}

export interface CartViewModel {
  id: string;
  itemCount: number;
  items: CartItem[];
  appliedCouponCodes: string[];
  appliedDiscounts: AppliedDiscount[];
  fulfillmentMethod: FulfillmentMethod | null;
  totals: CartTotals;
}

export interface MiniCartViewModel {
  itemCount: number;
  items: CartItem[];
  formattedSubtotal: string;
}

export type CartPriceSnapshot = Pick<ProductPrice, 'effectivePriceCents' | 'currency'>;
