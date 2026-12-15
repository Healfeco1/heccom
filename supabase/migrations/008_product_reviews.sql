-- ============================================================================
-- Heccom — Migración 008: Opiniones y Reseñas Reales (verificadas por compra)
-- - public.orders.review_token (link mágico al marcar status = 'delivered')
-- - public.reviews con order_id, customer_id, helpful_count, is_verified_purchase,
--   status ('published' | 'hidden' | 'pending') e índices anti-duplicados
-- ============================================================================

BEGIN;

-- 1. Link mágico de reseña en órdenes entregadas
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS review_token text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_review_token_unique
  ON public.orders (review_token)
  WHERE review_token IS NOT NULL;

-- 2. Tabla public.reviews (creación si no existe + evolución idempotente sobre 001)
CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  author_name text NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title text NOT NULL DEFAULT '',
  comment text NOT NULL,
  helpful_count integer NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
  helpful_yes integer NOT NULL DEFAULT 0 CHECK (helpful_yes >= 0),
  helpful_no integer NOT NULL DEFAULT 0 CHECK (helpful_no >= 0),
  is_verified_purchase boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden', 'pending')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS order_id uuid REFERENCES public.orders(id) ON DELETE CASCADE;

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS helpful_count integer NOT NULL DEFAULT 0;

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS is_verified_purchase boolean NOT NULL DEFAULT true;

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'published';

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Backfill seguro de helpful_count desde helpful_yes si había votos previos
UPDATE public.reviews
   SET helpful_count = GREATEST(helpful_count, COALESCE(helpful_yes, 0))
 WHERE helpful_count < COALESCE(helpful_yes, 0);

ALTER TABLE public.reviews
  DROP CONSTRAINT IF EXISTS reviews_status_check;

ALTER TABLE public.reviews
  ADD CONSTRAINT reviews_status_check
  CHECK (status IN ('published', 'hidden', 'pending'));

ALTER TABLE public.reviews
  DROP CONSTRAINT IF EXISTS reviews_helpful_count_check;

ALTER TABLE public.reviews
  ADD CONSTRAINT reviews_helpful_count_check
  CHECK (helpful_count >= 0);

DROP TRIGGER IF EXISTS trg_reviews_updated_at ON public.reviews;
CREATE TRIGGER trg_reviews_updated_at
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Reglas anti-duplicados por orden y producto / tienda + índice de consulta
CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_order_product_unique
  ON public.reviews (order_id, product_id)
  WHERE order_id IS NOT NULL AND product_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_order_store_unique
  ON public.reviews (order_id)
  WHERE order_id IS NOT NULL AND product_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_reviews_tenant_status_product_created
  ON public.reviews (tenant_id, status, product_id, created_at DESC);

-- 4. RLS multi-tenant y permisos
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_reviews ON public.reviews;
CREATE POLICY tenant_isolation_reviews ON public.reviews
  USING (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id))
  WITH CHECK (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id));

GRANT ALL PRIVILEGES ON TABLE public.reviews TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
