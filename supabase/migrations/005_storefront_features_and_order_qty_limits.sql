-- ============================================================================
-- Heccom — 005: Site Preferences (storefront_features, min/max_order_qty)
-- ============================================================================

ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS storefront_features jsonb NOT NULL DEFAULT '{"show_related_products":true,"show_recently_viewed":true,"show_bought_together":true,"show_reviews":true,"show_promo_banner":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS min_order_qty integer NOT NULL DEFAULT 1 CHECK (min_order_qty >= 1),
  ADD COLUMN IF NOT EXISTS max_order_qty integer NOT NULL DEFAULT 10 CHECK (max_order_qty >= 1 AND max_order_qty <= 999);

ALTER TABLE public.tenant_settings
  DROP CONSTRAINT IF EXISTS chk_tenant_settings_order_qty_range;

ALTER TABLE public.tenant_settings
  ADD CONSTRAINT chk_tenant_settings_order_qty_range CHECK (max_order_qty >= min_order_qty);
