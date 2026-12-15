-- ============================================================================
-- Heccom — Migración 005: Consecutivo atómico de número de orden por tienda
-- Formato: ORD-<AÑO>-<6 dígitos> (ej. ORD-2026-000001, ORD-2026-000002)
-- ============================================================================

BEGIN;

-- 1. Tabla de secuencias independientes por tenant_id
CREATE TABLE IF NOT EXISTS public.tenant_order_sequences (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  last_number bigint NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_tenant_order_sequences_updated_at ON public.tenant_order_sequences;
CREATE TRIGGER trg_tenant_order_sequences_updated_at
  BEFORE UPDATE ON public.tenant_order_sequences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.tenant_order_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_order_sequences FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_tenant_order_sequences ON public.tenant_order_sequences;
CREATE POLICY tenant_isolation_tenant_order_sequences ON public.tenant_order_sequences
  USING (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id))
  WITH CHECK (tenant_id = public.current_tenant_id() OR public.is_tenant_admin(tenant_id));

GRANT ALL PRIVILEGES ON TABLE public.tenant_order_sequences TO service_role;

-- 2. Función RPC atómica por tienda
CREATE OR REPLACE FUNCTION public.next_order_number(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next bigint;
  v_year text;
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

  v_year := to_char(now() AT TIME ZONE 'UTC', 'YYYY');
  RETURN 'ORD-' || v_year || '-' || lpad(v_next::text, 6, '0');
END;
$$;

GRANT EXECUTE ON FUNCTION public.next_order_number(uuid) TO service_role;

-- 3. Garantizar unicidad (tenant_id, order_number) en public.orders
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_tenant_order_number_unique
  ON public.orders (tenant_id, order_number);

COMMIT;

NOTIFY pgrst, 'reload schema';
