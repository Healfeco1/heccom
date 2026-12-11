import type { FulfillmentMethod, PaymentMethod } from './cart.js';
import type { TenantBankDetails, TenantStoreAddress } from './tenant.js';

export type OrderStatus =
  | 'pending_payment'
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready_for_pickup'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export interface ShippingAddress {
  street: string;
  neighborhood?: string;
  city: string;
  state: string;
  postalCode: string;
  reference?: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  sku: string;
  product_name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
  variation_attributes?: Record<string, string>;
}

export interface Order {
  id: string;
  tenant_id: string;
  customer_id?: string | null;
  order_number: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  fulfillment_method: FulfillmentMethod;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: ShippingAddress | null;
  billing_address?: ShippingAddress | null;
  currency: string;
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  total_cents: number;
  applied_coupons?: string[];
  notes: string | null;
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
}

export interface PlaceOrderPayload {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  fulfillmentMethod: FulfillmentMethod;
  paymentMethod: PaymentMethod;
  shippingAddress?: ShippingAddress | null;
  billingAddress?: ShippingAddress | null;
  saveShippingAddress?: boolean;
  saveBillingAddress?: boolean;
  notes?: string;
}

export interface PlaceOrderResult {
  order: Order;
  formattedTotals: {
    subtotal: string;
    discount: string;
    shipping: string;
    total: string;
  };
  whatsappUrl: string | null;
  whatsappMessage: string;
  bankDetails: TenantBankDetails | null;
  storeAddress: TenantStoreAddress | null;
  emailHasAccount?: boolean;
}
