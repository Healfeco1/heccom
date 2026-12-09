-- ============================================================================
-- Heccom — 004: Branding dinámico (favicon_url, promo_banners) y tabla reviews
-- ============================================================================

-- 1. Columnas de branding y Announcement Bar en tenant_settings
ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS favicon_url text,
  ADD COLUMN IF NOT EXISTS promo_banners jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 2. Tabla de opiniones de clientes (tienda y producto)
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

-- Índices compuestos por tenant_id
CREATE INDEX IF NOT EXISTS idx_reviews_tenant_product_created
  ON public.reviews (tenant_id, product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reviews_tenant_rating
  ON public.reviews (tenant_id, rating);

-- RLS estricto por tenant_id
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reviews_select_tenant ON public.reviews;
CREATE POLICY reviews_select_tenant ON public.reviews
  FOR SELECT
  USING (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS reviews_insert_tenant ON public.reviews;
CREATE POLICY reviews_insert_tenant ON public.reviews
  FOR INSERT
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS reviews_admin_manage ON public.reviews;
CREATE POLICY reviews_admin_manage ON public.reviews
  FOR ALL
  USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));
