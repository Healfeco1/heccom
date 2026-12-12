-- ============================================================================
-- Heccom — Migración 003: Sesiones persistidas en Supabase (Vercel Serverless)
-- Ejecutar en Supabase SQL Editor (tanto en heccom-dev como en heccom-prod)
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.customer_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  scope text NOT NULL DEFAULT 'sf' CHECK (scope IN ('sf', 'bm')),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_sessions_token_hash
  ON public.customer_sessions (token_hash)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_customer_sessions_tenant_customer
  ON public.customer_sessions (tenant_id, customer_id, revoked_at);

CREATE INDEX IF NOT EXISTS idx_customer_sessions_expires_at
  ON public.customer_sessions (expires_at);

ALTER TABLE public.customer_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_sessions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_customer_sessions ON public.customer_sessions;
CREATE POLICY tenant_isolation_customer_sessions ON public.customer_sessions
  USING (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id))
  WITH CHECK (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id));

GRANT ALL PRIVILEGES ON TABLE public.customer_sessions TO service_role;

COMMIT;
