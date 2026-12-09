-- ============================================================================
-- Heccom (SaaS E-Commerce Multi-Tenant PWA)
-- Migración 001: Esquema inicial, índices compuestos por tenant_id y RLS estricto
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ----------------------------------------------------------------------------
-- Funciones utilitarias de timestamps y contexto RLS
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
-- 1. Tenants y configuración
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

CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.tenant_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  plp_page_size integer NOT NULL DEFAULT 12 CHECK (plp_page_size BETWEEN 1 AND 100),
  currency text NOT NULL DEFAULT 'MXN',
  locale text NOT NULL DEFAULT 'es-MX',
  branding jsonb NOT NULL DEFAULT '{}'::jsonb,
  whatsapp_phone text,
  notification_email text,
  bank_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  store_address jsonb NOT NULL DEFAULT '{}'::jsonb,
  delivery_enabled boolean NOT NULL DEFAULT true,
  pickup_enabled boolean NOT NULL DEFAULT true,
  payment_methods jsonb NOT NULL DEFAULT '{"bank_transfer":true,"cash_on_delivery":true,"pay_in_store":true,"stripe":false,"mercadopago":false}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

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
-- 2. Catálogo y Productos (estilo SFCC: standard / master / variation)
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
  is_online boolean NOT NULL DEFAULT true,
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
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. Inventario (ATS y Perpetual) y Pricebooks (list / sale)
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

CREATE TRIGGER trg_inventory_records_updated_at
  BEFORE UPDATE ON public.inventory_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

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

CREATE TRIGGER trg_coupons_updated_at
  BEFORE UPDATE ON public.coupons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Carrito, Órdenes y Push Notifications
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

CREATE TRIGGER trg_cart_items_updated_at
  BEFORE UPDATE ON public.cart_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_number text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup', 'shipped', 'delivered', 'cancelled')
  ),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (
    payment_status IN ('pending', 'paid', 'failed', 'refunded')
  ),
  payment_method text NOT NULL CHECK (
    payment_method IN ('bank_transfer', 'cash_on_delivery', 'pay_in_store', 'stripe', 'mercadopago')
  ),
  fulfillment_method text NOT NULL CHECK (fulfillment_method IN ('pickup', 'delivery')),
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  customer_phone text NOT NULL,
  shipping_address jsonb,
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
-- 6. Índices compuestos por tenant_id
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

CREATE INDEX IF NOT EXISTS idx_products_tenant_brand
  ON public.products (tenant_id, brand)
  WHERE brand IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_products_search_vector_gin
  ON public.products USING GIN (search_vector);

CREATE INDEX IF NOT EXISTS idx_products_variation_attrs_gin
  ON public.products USING GIN (variation_attributes);

CREATE INDEX IF NOT EXISTS idx_product_categories_tenant_category
  ON public.product_categories (tenant_id, category_id, product_id);

CREATE INDEX IF NOT EXISTS idx_product_media_tenant_product_sort
  ON public.product_media (tenant_id, product_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_inventory_tenant_product
  ON public.inventory_records (tenant_id, product_id, ats);

CREATE INDEX IF NOT EXISTS idx_pricebooks_tenant_type_active
  ON public.pricebooks (tenant_id, pricebook_type, is_active, priority);

CREATE INDEX IF NOT EXISTS idx_pricebook_entries_tenant_product
  ON public.pricebook_entries (tenant_id, product_id, pricebook_id);

CREATE INDEX IF NOT EXISTS idx_campaigns_tenant_active_dates
  ON public.campaigns (tenant_id, is_active, starts_at, ends_at);

CREATE INDEX IF NOT EXISTS idx_promotions_tenant_active_priority
  ON public.promotions (tenant_id, is_active, scope, priority DESC);

CREATE INDEX IF NOT EXISTS idx_coupons_tenant_code_active
  ON public.coupons (tenant_id, code, is_active);

CREATE INDEX IF NOT EXISTS idx_carts_tenant_status_updated
  ON public.carts (tenant_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_cart_items_tenant_cart
  ON public.cart_items (tenant_id, cart_id);

CREATE INDEX IF NOT EXISTS idx_orders_tenant_status_created
  ON public.orders (tenant_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_items_tenant_order
  ON public.order_items (tenant_id, order_id);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_tenant_scope_active
  ON public.push_subscriptions (tenant_id, role_scope, is_active);

-- ----------------------------------------------------------------------------
-- 7. Row Level Security (RLS) estricto por tenant_id
-- ----------------------------------------------------------------------------

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;

ALTER TABLE public.tenant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.tenant_payment_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_payment_credentials FORCE ROW LEVEL SECURITY;

ALTER TABLE public.tenant_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_users FORCE ROW LEVEL SECURITY;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;

ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_categories FORCE ROW LEVEL SECURITY;

ALTER TABLE public.product_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_media FORCE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_records FORCE ROW LEVEL SECURITY;

ALTER TABLE public.pricebooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricebooks FORCE ROW LEVEL SECURITY;

ALTER TABLE public.pricebook_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricebook_entries FORCE ROW LEVEL SECURITY;

ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns FORCE ROW LEVEL SECURITY;

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons FORCE ROW LEVEL SECURITY;

ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions FORCE ROW LEVEL SECURITY;

-- Políticas: tenants
CREATE POLICY tenants_select_current ON public.tenants
  FOR SELECT USING (id = public.current_tenant_id() OR public.is_tenant_admin(id));

CREATE POLICY tenants_update_owner ON public.tenants
  FOR UPDATE USING (public.is_tenant_owner(id))
  WITH CHECK (public.is_tenant_owner(id));

-- Políticas: tenant_settings
CREATE POLICY tenant_settings_select_current ON public.tenant_settings
  FOR SELECT USING (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id));

CREATE POLICY tenant_settings_write_owner ON public.tenant_settings
  FOR ALL USING (public.is_tenant_owner(tenant_id))
  WITH CHECK (public.is_tenant_owner(tenant_id));

-- Políticas: tenant_payment_credentials (solo owner del tenant)
CREATE POLICY tenant_payment_credentials_owner_only ON public.tenant_payment_credentials
  FOR ALL USING (public.is_tenant_owner(tenant_id))
  WITH CHECK (public.is_tenant_owner(tenant_id));

-- Políticas: tenant_users
CREATE POLICY tenant_users_select_admin ON public.tenant_users
  FOR SELECT USING (public.is_tenant_admin(tenant_id));

CREATE POLICY tenant_users_write_owner ON public.tenant_users
  FOR ALL USING (public.is_tenant_owner(tenant_id))
  WITH CHECK (public.is_tenant_owner(tenant_id));

-- Políticas: catálogo público (lectura aislada por tenant_id, escritura por admin)
CREATE POLICY categories_select_tenant ON public.categories
  FOR SELECT USING (
    (tenant_id = public.current_tenant_id() AND is_active = true)
    OR public.is_tenant_admin(tenant_id)
  );

CREATE POLICY categories_write_admin ON public.categories
  FOR ALL USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY products_select_tenant ON public.products
  FOR SELECT USING (
    (tenant_id = public.current_tenant_id() AND is_online = true)
    OR public.is_tenant_admin(tenant_id)
  );

CREATE POLICY products_write_admin ON public.products
  FOR ALL USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY product_categories_select_tenant ON public.product_categories
  FOR SELECT USING (
    tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id)
  );

CREATE POLICY product_categories_write_admin ON public.product_categories
  FOR ALL USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY product_media_select_tenant ON public.product_media
  FOR SELECT USING (
    tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id)
  );

CREATE POLICY product_media_write_admin ON public.product_media
  FOR ALL USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY inventory_records_select_tenant ON public.inventory_records
  FOR SELECT USING (
    tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id)
  );

CREATE POLICY inventory_records_write_admin ON public.inventory_records
  FOR ALL USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY pricebooks_select_tenant ON public.pricebooks
  FOR SELECT USING (
    (tenant_id = public.current_tenant_id() AND is_active = true)
    OR public.is_tenant_admin(tenant_id)
  );

CREATE POLICY pricebooks_write_admin ON public.pricebooks
  FOR ALL USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY pricebook_entries_select_tenant ON public.pricebook_entries
  FOR SELECT USING (
    tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id)
  );

CREATE POLICY pricebook_entries_write_admin ON public.pricebook_entries
  FOR ALL USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

-- Políticas: marketing
CREATE POLICY campaigns_select_tenant ON public.campaigns
  FOR SELECT USING (
    (tenant_id = public.current_tenant_id() AND is_active = true)
    OR public.is_tenant_admin(tenant_id)
  );

CREATE POLICY campaigns_write_admin ON public.campaigns
  FOR ALL USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY promotions_select_tenant ON public.promotions
  FOR SELECT USING (
    (tenant_id = public.current_tenant_id() AND is_active = true)
    OR public.is_tenant_admin(tenant_id)
  );

CREATE POLICY promotions_write_admin ON public.promotions
  FOR ALL USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

-- Cupones: nunca listables públicamente; solo admins del tenant
CREATE POLICY coupons_admin_only ON public.coupons
  FOR ALL USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

-- Políticas: carts y cart_items aislados por tenant_id y token de sesión
CREATE POLICY carts_tenant_session ON public.carts
  FOR ALL USING (
    (
      tenant_id = public.current_tenant_id()
      AND session_token = current_setting('app.cart_session_token', true)
    )
    OR public.is_tenant_admin(tenant_id)
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    OR public.is_tenant_admin(tenant_id)
  );

CREATE POLICY cart_items_tenant_session ON public.cart_items
  FOR ALL USING (
    (
      tenant_id = public.current_tenant_id()
      AND EXISTS (
        SELECT 1 FROM public.carts c
        WHERE c.id = cart_items.cart_id
          AND c.tenant_id = public.current_tenant_id()
          AND c.session_token = current_setting('app.cart_session_token', true)
      )
    )
    OR public.is_tenant_admin(tenant_id)
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    OR public.is_tenant_admin(tenant_id)
  );

-- Políticas: orders y order_items
CREATE POLICY orders_select_admin ON public.orders
  FOR SELECT USING (public.is_tenant_admin(tenant_id));

CREATE POLICY orders_insert_tenant ON public.orders
  FOR INSERT WITH CHECK (tenant_id = public.current_tenant_id());

CREATE POLICY orders_update_admin ON public.orders
  FOR UPDATE USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY order_items_select_admin ON public.order_items
  FOR SELECT USING (public.is_tenant_admin(tenant_id));

CREATE POLICY order_items_insert_tenant ON public.order_items
  FOR INSERT WITH CHECK (tenant_id = public.current_tenant_id());

-- Políticas: push_subscriptions
CREATE POLICY push_subscriptions_tenant_policy ON public.push_subscriptions
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    OR public.is_tenant_admin(tenant_id)
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    OR public.is_tenant_admin(tenant_id)
  );
