-- ============================================================================
-- Heccom — Migración 007: Order ID numérico (8 dígitos) + Timeout de sesión BM
-- - public.next_order_number(p_tenant_id) devuelve '00000001', '00000002', ...
-- - public.tenants.bm_session_timeout_minutes (default 240 min = 4 horas, 15..1440)
-- ============================================================================

BEGIN;

-- 1. Actualizar función RPC next_order_number a formato numérico puro de 8 dígitos
CREATE OR REPLACE FUNCTION public.next_order_number(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next bigint;
BEGIN
  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'p_tenant_id es obligatorio para generar un número de orden';
  END IF;

  INSERT INTO public.tenant_order_sequences (tenant_id, last_number, updated_at)
  VALUES (p_tenant_id, 1, now())
  ON CONFLICT (tenant_id) DO UPDATE
    SET last_number = public.tenant_order_sequences.last_number + 1,
        updated_at = now()
  RETURNING last_number INTO v_next;

  RETURN lpad(v_next::text, 8, '0');
END;
$$;

GRANT EXECUTE ON FUNCTION public.next_order_number(uuid) TO service_role;

-- 2. Timeout configurable de sesión BM por tienda (en minutos: 15 a 1440, default 240 = 4h)
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS bm_session_timeout_minutes integer NOT NULL DEFAULT 240;

ALTER TABLE public.tenants
  DROP CONSTRAINT IF EXISTS tenants_bm_session_timeout_minutes_check;

ALTER TABLE public.tenants
  ADD CONSTRAINT tenants_bm_session_timeout_minutes_check
  CHECK (bm_session_timeout_minutes >= 15 AND bm_session_timeout_minutes <= 1440);

COMMIT;

NOTIFY pgrst, 'reload schema';
