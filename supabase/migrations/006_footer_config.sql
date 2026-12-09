-- ============================================================================
-- Heccom — 006: Configuración dinámica de Footer multi-tenant (footer_config)
-- ============================================================================

ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS footer_config jsonb NOT NULL DEFAULT '{"social_links":{},"contact_email":null,"business_hours":[]}'::jsonb;
