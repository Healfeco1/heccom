-- ============================================================================
-- Heccom — 002: filtro de galería por atributos de variación
-- ============================================================================
-- `variation_filter` permite asociar una imagen de un producto master a un valor
-- de atributo (ej. {"color":"negro"}). Un objeto vacío ({}) significa que la
-- imagen aplica a todas las variantes.

ALTER TABLE public.product_media
  ADD COLUMN IF NOT EXISTS variation_filter jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_product_media_tenant_variation_filter_gin
  ON public.product_media USING gin (variation_filter);
