export type TenantRole = 'owner' | 'staff';

export type TenantStatus = 'active' | 'suspended' | 'trial';

export interface PromoBanner {
  text: string;
  link?: string;
}

export interface TenantBranding {
  logoPath?: string | null;
  faviconPath?: string | null;
  primaryColor?: string;
  accentColor?: string;
  tagline?: string | null;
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

export interface TenantSettings {
  id: string;
  tenant_id: string;
  plp_page_size: number;
  currency: string;
  locale: string;
  branding: TenantBranding;
  favicon_url: string | null;
  promo_banners: PromoBanner[];
  whatsapp_phone: string | null;
  notification_email: string | null;
  bank_details: TenantBankDetails;
  store_address: TenantStoreAddress;
  delivery_enabled: boolean;
  pickup_enabled: boolean;
  payment_methods: TenantPaymentMethodsConfig;
  created_at: string;
  updated_at: string;
}

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  custom_domain: string | null;
  status: TenantStatus;
  created_at: string;
  updated_at: string;
}

export interface ResolvedTenantContext {
  tenant: Tenant;
  settings: TenantSettings;
}
