-- ============================================================================
-- Heccom — Migración 002: Roles por tienda (SF <-> BM), Account Lockout y Audit Log
-- Ejecutar en Supabase SQL Editor (tanto en heccom-dev como en heccom-prod)
-- ============================================================================

BEGIN;

-- 1. Roles y control de bloqueo temporal (Account Lockout) en public.customers
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer', 'store_admin', 'super_admin')),
  ADD COLUMN IF NOT EXISTS failed_login_attempts integer NOT NULL DEFAULT 0
    CHECK (failed_login_attempts >= 0),
  ADD COLUMN IF NOT EXISTS locked_until timestamptz;

CREATE INDEX IF NOT EXISTS idx_customers_tenant_role
  ON public.customers (tenant_id, role);

-- 2. Tabla de auditoría de seguridad (Business Manager & Storefront)
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id text,
  user_email text,
  user_role text,
  scope text NOT NULL CHECK (scope IN ('sf', 'bm')),
  action text NOT NULL,
  target_id text,
  ip_address text,
  user_agent text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_tenant_created
  ON public.security_audit_logs (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_action_created
  ON public.security_audit_logs (action, created_at DESC);

ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_security_audit_logs ON public.security_audit_logs;
CREATE POLICY tenant_isolation_security_audit_logs ON public.security_audit_logs
  USING (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id))
  WITH CHECK (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id));

-- 3. Permisos explícitos para roles de Supabase
GRANT ALL PRIVILEGES ON TABLE public.security_audit_logs TO service_role;
GRANT SELECT, INSERT ON TABLE public.security_audit_logs TO authenticated;

COMMIT;
