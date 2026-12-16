export type TenantRole = 'owner' | 'staff';

export type TenantStatus = 'active' | 'suspended' | 'trial';

export interface PromoBanner {
  id?: string;
  text: string;
  url?: string;
  link?: string;
  active?: boolean;
}

export interface StorefrontFeatures {
  show_related_products: boolean;
  show_recently_viewed: boolean;
  show_bought_together: boolean;
  show_reviews: boolean;
  show_promo_banner: boolean;
}

export const DEFAULT_STOREFRONT_FEATURES: StorefrontFeatures = {
  show_related_products: true,
  show_recently_viewed: true,
  show_bought_together: true,
  show_reviews: true,
  show_promo_banner: true,
};

export interface FooterSocialLinks {
  facebook?: string;
  instagram?: string;
  tiktok?: string;
}

export interface TenantFooterConfig {
  social_links: FooterSocialLinks;
  contact_email?: string | null;
  business_hours: string[];
}

export const DEFAULT_FOOTER_CONFIG: TenantFooterConfig = {
  social_links: {},
  contact_email: null,
  business_hours: [],
};

export type TenantBrandMode = 'logo' | 'personal';

export interface TenantBranding {
  brandMode?: TenantBrandMode;
  logoPath?: string | null;
  logoDarkPath?: string | null;
  faviconPath?: string | null;
  avatarUrl?: string | null;
  displayName?: string | null;
  primaryColor?: string;
  accentColor?: string;
  tagline?: string | null;
  advisorBio?: string | null;
  distributorDisclaimer?: string | null;
}

export interface TenantAnalyticsConfig {
  meta_pixel_id?: string | null;
  ga4_measurement_id?: string | null;
}

export interface TenantBankDetails {
  bankName?: string;
  accountHolder?: string;
  clabe?: string;
  accountNumber?: string;
  instructions?: string;
}

export interface TenantStoreAddress {
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  reference?: string;
}

export interface TenantPaymentMethodsConfig {
  bank_transfer: boolean;
  cash_on_delivery: boolean;
  pay_in_store: boolean;
  stripe: boolean;
  mercadopago: boolean;
}

export interface ShippingMethodConfig {
  id: string;
  name: string;
  description: string;
  baseCostCents: number;
  freeOverCents: number | null;
  estimatedTime: string;
  fulfillmentType: 'delivery' | 'pickup';
  active: boolean;
  isDefault: boolean;
}

export type AdminPaymentKind = 'spei' | 'cash' | 'card';

export interface PaymentMethodConfig {
  id: string;
  name: string;
  type: AdminPaymentKind;
  checkoutCode: 'bank_transfer' | 'cash_on_delivery' | 'pay_in_store' | 'stripe' | 'mercadopago';
  active: boolean;
  instructions: string;
  bankDetails?: TenantBankDetails;
}

export interface TenantSettings {
  id: string;
  tenant_id: string;
  plp_page_size: number;
  currency: string;
  locale: string;
  branding: TenantBranding;
  favicon_url: string | null;
  promo_banners: PromoBanner[];
  storefront_features: StorefrontFeatures;
  min_order_qty: number;
  max_order_qty: number;
  free_shipping_min_cents?: number | null;
  footer_config: TenantFooterConfig;
  whatsapp_phone: string | null;
  notification_email: string | null;
  bank_details: TenantBankDetails;
  store_address: TenantStoreAddress;
  delivery_enabled: boolean;
  pickup_enabled: boolean;
  payment_methods: TenantPaymentMethodsConfig;
  custom_attributes?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  custom_domain: string | null;
  status: TenantStatus;
  bm_session_timeout_minutes?: number;
  created_at: string;
  updated_at: string;
}

export interface ResolvedTenantContext {
  tenant: Tenant;
  settings: TenantSettings;
}
