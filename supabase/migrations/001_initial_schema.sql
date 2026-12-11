-- ============================================================================
-- Heccom v1.0 (SaaS E-Commerce Multi-Tenant PWA)
-- Esquema Consolidado: PostgreSQL (Supabase) + Índices Multi-Tenant + RLS Estricto
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ----------------------------------------------------------------------------
-- 0. Funciones utilitarias de timestamps y contexto RLS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('app.current_tenant_id', true), '')::uuid,
    NULLIF(auth.jwt() ->> 'tenant_id', '')::uuid
  );
$$;

-- ----------------------------------------------------------------------------
-- 1. Tenants, Site Preferences y Roles
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$'),
  name text NOT NULL,
  custom_domain text UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'trial')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_tenants_updated_at ON public.tenants;
CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.tenant_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  plp_page_size integer NOT NULL DEFAULT 12 CHECK (plp_page_size BETWEEN 1 AND 100),
  currency text NOT NULL DEFAULT 'MXN',
  locale text NOT NULL DEFAULT 'es-MX',
  -- branding incluye: brandMode ('logo'|'personal'), logoPath, faviconPath, avatarUrl, displayName, primaryColor, accentColor, tagline, advisorBio, distributorDisclaimer
  branding jsonb NOT NULL DEFAULT '{}'::jsonb,
  favicon_url text,
  promo_banners jsonb NOT NULL DEFAULT '[]'::jsonb,
  storefront_features jsonb NOT NULL DEFAULT '{"show_related_products":true,"show_recently_viewed":true,"show_bought_together":true,"show_reviews":true,"show_promo_banner":true}'::jsonb,
  min_order_qty integer NOT NULL DEFAULT 1 CHECK (min_order_qty >= 1),
  max_order_qty integer NOT NULL DEFAULT 10 CHECK (max_order_qty >= 1 AND max_order_qty <= 999),
  free_shipping_min_cents integer CHECK (free_shipping_min_cents IS NULL OR free_shipping_min_cents >= 0),
  footer_config jsonb NOT NULL DEFAULT '{"social_links":{},"contact_email":null,"business_hours":[]}'::jsonb,
  whatsapp_phone text,
  notification_email text,
  bank_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  store_address jsonb NOT NULL DEFAULT '{}'::jsonb,
  delivery_enabled boolean NOT NULL DEFAULT true,
  pickup_enabled boolean NOT NULL DEFAULT true,
  payment_methods jsonb NOT NULL DEFAULT '{"bank_transfer":true,"cash_on_delivery":true,"pay_in_store":true,"stripe":false,"mercadopago":false}'::jsonb,
  custom_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_tenant_settings_order_qty_range CHECK (max_order_qty >= min_order_qty)
);

DROP TRIGGER IF EXISTS trg_tenant_settings_updated_at ON public.tenant_settings;
CREATE TRIGGER trg_tenant_settings_updated_at
  BEFORE UPDATE ON public.tenant_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.tenant_payment_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('stripe', 'mercadopago')),
  is_enabled boolean NOT NULL DEFAULT false,
  public_key text,
  encrypted_secret_key text,
  webhook_secret text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider)
);

DROP TRIGGER IF EXISTS trg_tenant_payment_credentials_updated_at ON public.tenant_payment_credentials;
CREATE TRIGGER trg_tenant_payment_credentials_updated_at
  BEFORE UPDATE ON public.tenant_payment_credentials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.tenant_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'staff')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);

DROP TRIGGER IF EXISTS trg_tenant_users_updated_at ON public.tenant_users;
CREATE TRIGGER trg_tenant_users_updated_at
  BEFORE UPDATE ON public.tenant_users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.is_tenant_admin(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenant_users tu
    WHERE tu.tenant_id = p_tenant_id
      AND tu.user_id = auth.uid()
      AND tu.role IN ('owner', 'staff')
      AND tu.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_tenant_owner(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenant_users tu
    WHERE tu.tenant_id = p_tenant_id
      AND tu.user_id = auth.uid()
      AND tu.role = 'owner'
      AND tu.is_active = true
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. Catálogo, Productos (Standard / Master / Variation), Media, Reviews y Banners
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  slug text NOT NULL,
  name text NOT NULL,
  description text,
  image_path text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, slug)
);

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_type text NOT NULL CHECK (product_type IN ('standard', 'master', 'variation')),
  master_product_id uuid REFERENCES public.products(id) ON DELETE CASCADE,
  sku text NOT NULL,
  slug text NOT NULL,
  name text NOT NULL,
  short_description text,
  description text,
  brand text,
  primary_image_path text,
  video_path text,
  variation_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  custom_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_online boolean NOT NULL DEFAULT true,
  online_from timestamptz,
  online_to timestamptz,
  is_searchable boolean NOT NULL DEFAULT true,
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('spanish', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(sku, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(brand, '')), 'B') ||
    setweight(to_tsvector('spanish', coalesce(short_description, '')), 'C')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, sku),
  UNIQUE (tenant_id, slug),
  CONSTRAINT chk_products_master_variation_hierarchy CHECK (
    (product_type = 'variation' AND master_product_id IS NOT NULL) OR
    (product_type IN ('standard', 'master') AND master_product_id IS NULL)
  )
);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.product_categories (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, product_id, category_id)
);

CREATE TABLE IF NOT EXISTS public.product_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  media_type text NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
  storage_path text NOT NULL,
  alt_text text,
  swatch_value text,
  variation_filter jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE CASCADE,
  author_name text NOT NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title text NOT NULL DEFAULT '',
  comment text NOT NULL,
  helpful_yes integer NOT NULL DEFAULT 0 CHECK (helpful_yes >= 0),
  helpful_no integer NOT NULL DEFAULT 0 CHECK (helpful_no >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  text text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_banners_updated_at ON public.banners;
CREATE TRIGGER trg_banners_updated_at
  BEFORE UPDATE ON public.banners
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Inventario (ATS atómico y Perpetual) y Pricebooks (list / sale)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.inventory_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  allocation integer NOT NULL DEFAULT 0 CHECK (allocation >= 0),
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  ats integer GENERATED ALWAYS AS (GREATEST(allocation - reserved, 0)) STORED,
  perpetual boolean NOT NULL DEFAULT false,
  low_stock_threshold integer NOT NULL DEFAULT 3 CHECK (low_stock_threshold >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, product_id)
);

DROP TRIGGER IF EXISTS trg_inventory_records_updated_at ON public.inventory_records;
CREATE TRIGGER trg_inventory_records_updated_at
  BEFORE UPDATE ON public.inventory_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.reserve_inventory_ats(
  p_tenant_id uuid,
  p_product_id uuid,
  p_quantity integer
) RETURNS TABLE(ok boolean, remaining_ats integer, is_perpetual boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ats integer;
  v_perpetual boolean;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RETURN QUERY SELECT false, 0, false;
    RETURN;
  END IF;

  UPDATE public.inventory_records
     SET reserved = CASE WHEN perpetual THEN reserved ELSE reserved + p_quantity END
   WHERE tenant_id = p_tenant_id
     AND product_id = p_product_id
     AND (perpetual = true OR (allocation - reserved) >= p_quantity)
  RETURNING ats, perpetual INTO v_ats, v_perpetual;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, COALESCE(
      (SELECT ats FROM public.inventory_records WHERE tenant_id = p_tenant_id AND product_id = p_product_id),
      0
    ), false;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, v_ats, v_perpetual;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_inventory_ats(
  p_tenant_id uuid,
  p_product_id uuid,
  p_quantity integer
) RETURNS TABLE(ok boolean, remaining_ats integer, is_perpetual boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ats integer;
  v_perpetual boolean;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RETURN QUERY SELECT false, 0, false;
    RETURN;
  END IF;

  UPDATE public.inventory_records
     SET reserved = CASE WHEN perpetual THEN reserved ELSE GREATEST(reserved - p_quantity, 0) END
   WHERE tenant_id = p_tenant_id
     AND product_id = p_product_id
  RETURNING ats, perpetual INTO v_ats, v_perpetual;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, false;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, v_ats, v_perpetual;
END;
$$;

CREATE TABLE IF NOT EXISTS public.pricebooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  pricebook_type text NOT NULL CHECK (pricebook_type IN ('list', 'sale')),
  currency text NOT NULL DEFAULT 'MXN',
  is_active boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_pricebooks_updated_at ON public.pricebooks;
CREATE TRIGGER trg_pricebooks_updated_at
  BEFORE UPDATE ON public.pricebooks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.pricebook_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  pricebook_id uuid NOT NULL REFERENCES public.pricebooks(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  min_quantity integer NOT NULL DEFAULT 1 CHECK (min_quantity >= 1),
  valid_from timestamptz,
  valid_to timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, pricebook_id, product_id, min_quantity)
);

DROP TRIGGER IF EXISTS trg_pricebook_entries_updated_at ON public.pricebook_entries;
CREATE TRIGGER trg_pricebook_entries_updated_at
  BEFORE UPDATE ON public.pricebook_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Online Marketing (Campaigns, Promotions, Coupons)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_campaigns_updated_at ON public.campaigns;
CREATE TRIGGER trg_campaigns_updated_at
  BEFORE UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES public.campaigns(id) ON DELETE SET NULL,
  name text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('product', 'order', 'shipping')),
  discount_type text NOT NULL CHECK (discount_type IN ('percentage', 'fixed_amount', 'free_shipping')),
  discount_value integer NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  min_order_cents integer CHECK (min_order_cents IS NULL OR min_order_cents >= 0),
  exclusivity text NOT NULL DEFAULT 'none' CHECK (exclusivity IN ('none', 'class', 'global')),
  priority integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_promotions_updated_at ON public.promotions;
CREATE TRIGGER trg_promotions_updated_at
  BEFORE UPDATE ON public.promotions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  promotion_id uuid NOT NULL REFERENCES public.promotions(id) ON DELETE CASCADE,
  code text NOT NULL,
  max_redemptions integer CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  redemptions_count integer NOT NULL DEFAULT 0 CHECK (redemptions_count >= 0),
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);

DROP TRIGGER IF EXISTS trg_coupons_updated_at ON public.coupons;
CREATE TRIGGER trg_coupons_updated_at
  BEFORE UPDATE ON public.coupons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Clientes SFRA (Customers, Addresses, Groups, Members)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_no text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  first_name text NOT NULL DEFAULT '',
  last_name text NOT NULL DEFAULT '',
  name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL DEFAULT '',
  password_hash text NOT NULL,
  custom_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, email),
  UNIQUE (tenant_id, customer_no)
);

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id text NOT NULL,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  recipient_name text NOT NULL DEFAULT '',
  first_name text NOT NULL DEFAULT '',
  last_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  street text NOT NULL DEFAULT '',
  ext_number text NOT NULL DEFAULT '',
  int_number text NOT NULL DEFAULT '',
  neighborhood text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT '',
  postal_code text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT 'México',
  references_note text NOT NULL DEFAULT '',
  rfc text NOT NULL DEFAULT '',
  is_default_shipping boolean NOT NULL DEFAULT false,
  is_default_billing boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, customer_id, id)
);

DROP TRIGGER IF EXISTS trg_customer_addresses_updated_at ON public.customer_addresses;
CREATE TRIGGER trg_customer_addresses_updated_at
  BEFORE UPDATE ON public.customer_addresses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.customer_groups (
  id text NOT NULL,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS public.customer_group_members (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  group_id text NOT NULL,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, group_id, customer_id),
  FOREIGN KEY (tenant_id, group_id) REFERENCES public.customer_groups(tenant_id, id) ON DELETE CASCADE
);

-- ----------------------------------------------------------------------------
-- 6. Carrito, Órdenes y Push Notifications
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  session_token text NOT NULL,
  applied_coupons jsonb NOT NULL DEFAULT '[]'::jsonb,
  fulfillment_method text CHECK (fulfillment_method IN ('pickup', 'delivery')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'converted', 'abandoned')),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, session_token)
);

DROP TRIGGER IF EXISTS trg_carts_updated_at ON public.carts;
CREATE TRIGGER trg_carts_updated_at
  BEFORE UPDATE ON public.carts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  cart_id uuid NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, cart_id, product_id)
);

DROP TRIGGER IF EXISTS trg_cart_items_updated_at ON public.cart_items;
CREATE TRIGGER trg_cart_items_updated_at
  BEFORE UPDATE ON public.cart_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  order_number text NOT NULL,
  status text NOT NULL DEFAULT 'pending_payment' CHECK (
    status IN ('pending_payment', 'pending', 'confirmed', 'preparing', 'ready_for_pickup', 'shipped', 'delivered', 'cancelled')
  ),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (
    payment_status IN ('pending', 'paid', 'failed', 'refunded')
  ),
  payment_method text NOT NULL CHECK (
    payment_method IN ('bank_transfer', 'cash_on_delivery', 'pay_in_store', 'stripe', 'mercadopago')
  ),
  fulfillment_method text NOT NULL CHECK (fulfillment_method IN ('pickup', 'delivery')),
  customer_name text NOT NULL,
  customer_email text NOT NULL DEFAULT '',
  customer_phone text NOT NULL,
  shipping_address jsonb,
  billing_address jsonb,
  currency text NOT NULL DEFAULT 'MXN',
  subtotal_cents integer NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  shipping_cents integer NOT NULL DEFAULT 0 CHECK (shipping_cents >= 0),
  total_cents integer NOT NULL CHECK (total_cents >= 0),
  applied_coupons jsonb NOT NULL DEFAULT '[]'::jsonb,
  payment_reference text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, order_number)
);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  sku text NOT NULL,
  product_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  line_total_cents integer NOT NULL CHECK (line_total_cents >= 0),
  variation_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  role_scope text NOT NULL DEFAULT 'merchant' CHECK (role_scope IN ('merchant', 'customer')),
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth_secret text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, endpoint)
);

-- ----------------------------------------------------------------------------
-- 7. CMS, Extensibilidad y Media Assets
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.content_assets (
  id text NOT NULL,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  slot_type text NOT NULL DEFAULT 'Custom Slot',
  is_online boolean NOT NULL DEFAULT true,
  online_from timestamptz,
  online_to timestamptz,
  body text NOT NULL DEFAULT '',
  custom_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  custom_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

DROP TRIGGER IF EXISTS trg_content_assets_updated_at ON public.content_assets;
CREATE TRIGGER trg_content_assets_updated_at
  BEFORE UPDATE ON public.content_assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.system_object_types (
  object_type text NOT NULL,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  attribute_definitions jsonb NOT NULL DEFAULT '[]'::jsonb,
  attribute_groups jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, object_type)
);

CREATE TABLE IF NOT EXISTS public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  folder text NOT NULL DEFAULT '',
  file_name text NOT NULL,
  storage_path text NOT NULL,
  public_url text NOT NULL,
  mime_type text NOT NULL DEFAULT 'image/jpeg',
  kind text NOT NULL DEFAULT 'image' CHECK (kind IN ('image', 'video')),
  size_bytes bigint NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, storage_path)
);

-- ----------------------------------------------------------------------------
-- 8. Operaciones, QA (Feedback Tickets), Import/Export Jobs y System Logs
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.feedback_tickets (
  id text NOT NULL,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('feedback', 'bug')),
  category text NOT NULL,
  bug_area text,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  assignee text NOT NULL DEFAULT 'Sin asignar',
  rating integer CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
  message text NOT NULL,
  steps_to_reproduce text,
  actual_result text,
  expected_result text,
  contact_email text,
  contact_phone text,
  contact_info text,
  attachment_url text,
  attachment_type text CHECK (attachment_type IS NULL OR attachment_type IN ('image', 'video')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  internal_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

DROP TRIGGER IF EXISTS trg_feedback_tickets_updated_at ON public.feedback_tickets;
CREATE TRIGGER trg_feedback_tickets_updated_at
  BEFORE UPDATE ON public.feedback_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.ticket_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  ticket_id text NOT NULL,
  author text NOT NULL DEFAULT 'Equipo BM',
  text text NOT NULL,
  is_system_event boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, ticket_id) REFERENCES public.feedback_tickets(tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.import_export_jobs (
  id text NOT NULL,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  process text NOT NULL CHECK (process IN ('export', 'import')),
  entity text NOT NULL,
  format text NOT NULL CHECK (format IN ('json', 'csv')),
  filename text NOT NULL,
  mode text,
  result_summary text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('completed', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS public.system_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  level text NOT NULL DEFAULT 'info' CHECK (level IN ('debug', 'info', 'warn', 'error')),
  source text NOT NULL DEFAULT 'api',
  message text NOT NULL,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 9. Índices compuestos por tenant_id
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_tenant_users_tenant_user
  ON public.tenant_users (tenant_id, user_id, is_active);

CREATE INDEX IF NOT EXISTS idx_categories_tenant_active_sort
  ON public.categories (tenant_id, is_active, sort_order);

CREATE INDEX IF NOT EXISTS idx_products_tenant_online_type_created
  ON public.products (tenant_id, is_online, is_searchable, product_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_tenant_master
  ON public.products (tenant_id, master_product_id)
  WHERE master_product_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_products_search_vector_gin
  ON public.products USING GIN (search_vector);

CREATE INDEX IF NOT EXISTS idx_products_variation_attrs_gin
  ON public.products USING GIN (variation_attributes);

CREATE INDEX IF NOT EXISTS idx_product_categories_tenant_category
  ON public.product_categories (tenant_id, category_id, product_id);

CREATE INDEX IF NOT EXISTS idx_product_media_tenant_product_sort
  ON public.product_media (tenant_id, product_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_product_media_tenant_variation_filter_gin
  ON public.product_media USING GIN (variation_filter);

CREATE INDEX IF NOT EXISTS idx_reviews_tenant_product_created
  ON public.reviews (tenant_id, product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_banners_tenant_active_sort
  ON public.banners (tenant_id, active, sort_order);

CREATE INDEX IF NOT EXISTS idx_inventory_tenant_product
  ON public.inventory_records (tenant_id, product_id, ats);

CREATE INDEX IF NOT EXISTS idx_pricebooks_tenant_type_active
  ON public.pricebooks (tenant_id, pricebook_type, is_active, priority);

CREATE INDEX IF NOT EXISTS idx_pricebook_entries_tenant_product
  ON public.pricebook_entries (tenant_id, product_id, pricebook_id);

CREATE INDEX IF NOT EXISTS idx_coupons_tenant_code_active
  ON public.coupons (tenant_id, code, is_active);

CREATE INDEX IF NOT EXISTS idx_customers_tenant_email
  ON public.customers (tenant_id, email);

CREATE INDEX IF NOT EXISTS idx_customers_tenant_no
  ON public.customers (tenant_id, customer_no);

CREATE INDEX IF NOT EXISTS idx_customer_addresses_tenant_customer
  ON public.customer_addresses (tenant_id, customer_id);

CREATE INDEX IF NOT EXISTS idx_orders_tenant_status_created
  ON public.orders (tenant_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_tenant_customer
  ON public.orders (tenant_id, customer_id)
  WHERE customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_order_items_tenant_order
  ON public.order_items (tenant_id, order_id);

CREATE INDEX IF NOT EXISTS idx_media_assets_tenant_folder
  ON public.media_assets (tenant_id, folder);

CREATE INDEX IF NOT EXISTS idx_feedback_tickets_tenant_status
  ON public.feedback_tickets (tenant_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ticket_comments_tenant_ticket
  ON public.ticket_comments (tenant_id, ticket_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_import_export_jobs_tenant_created
  ON public.import_export_jobs (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_system_logs_tenant_created
  ON public.system_logs (tenant_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 10. Row Level Security (RLS) estricto por tenant_id
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'tenants',
    'tenant_settings',
    'tenant_payment_credentials',
    'tenant_users',
    'categories',
    'products',
    'product_categories',
    'product_media',
    'reviews',
    'banners',
    'inventory_records',
    'pricebooks',
    'pricebook_entries',
    'campaigns',
    'promotions',
    'coupons',
    'customers',
    'customer_addresses',
    'customer_groups',
    'customer_group_members',
    'carts',
    'cart_items',
    'orders',
    'order_items',
    'push_subscriptions',
    'content_assets',
    'system_object_types',
    'media_assets',
    'feedback_tickets',
    'ticket_comments',
    'import_export_jobs',
    'system_logs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
  END LOOP;
END $$;

-- Políticas esenciales de aislamiento por tenant_id
DROP POLICY IF EXISTS tenants_select_current ON public.tenants;
CREATE POLICY tenants_select_current ON public.tenants
  FOR SELECT USING (id = public.current_tenant_id() OR public.is_tenant_admin(id));

DROP POLICY IF EXISTS tenant_settings_isolation ON public.tenant_settings;
CREATE POLICY tenant_settings_isolation ON public.tenant_settings
  USING (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

DROP POLICY IF EXISTS tenant_payment_credentials_owner_only ON public.tenant_payment_credentials;
CREATE POLICY tenant_payment_credentials_owner_only ON public.tenant_payment_credentials
  USING (public.is_tenant_owner(tenant_id))
  WITH CHECK (public.is_tenant_owner(tenant_id));

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'categories',
    'products',
    'product_categories',
    'product_media',
    'reviews',
    'banners',
    'inventory_records',
    'pricebooks',
    'pricebook_entries',
    'campaigns',
    'promotions',
    'coupons',
    'customers',
    'customer_addresses',
    'customer_groups',
    'customer_group_members',
    'carts',
    'cart_items',
    'orders',
    'order_items',
    'push_subscriptions',
    'content_assets',
    'system_object_types',
    'media_assets',
    'feedback_tickets',
    'ticket_comments',
    'import_export_jobs',
    'system_logs'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_%I ON public.%I USING (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id)) WITH CHECK (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id))',
      tbl,
      tbl
    );
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 11. Permisos (GRANTs) para roles de Supabase (service_role, authenticated, anon)
-- ----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO service_role;
