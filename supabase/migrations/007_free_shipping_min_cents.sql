-- Fase 5: Monto mínimo para envío gratis configurable por tenant
ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS free_shipping_min_cents integer NULL CHECK (free_shipping_min_cents IS NULL OR free_shipping_min_cents >= 0);
