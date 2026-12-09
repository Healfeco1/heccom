export type PromotionScope = 'product' | 'order' | 'shipping';

export type PromotionDiscountType = 'percentage' | 'fixed_amount' | 'free_shipping';

export interface Campaign {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
}

export interface Promotion {
  id: string;
  tenant_id: string;
  campaign_id: string | null;
  name: string;
  scope: PromotionScope;
  discount_type: PromotionDiscountType;
  discount_value: number;
  min_order_cents: number | null;
  exclusivity: 'none' | 'class' | 'global';
  priority: number;
  is_active: boolean;
}

export interface Coupon {
  id: string;
  tenant_id: string;
  promotion_id: string;
  code: string;
  max_redemptions: number | null;
  redemptions_count: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
}
