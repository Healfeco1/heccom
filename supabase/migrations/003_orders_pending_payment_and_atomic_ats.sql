-- ============================================================================
-- Heccom — 003: Estado pending_payment en órdenes y funciones atómicas de ATS
-- ============================================================================

-- 1. Permitir estado `pending_payment` en public.orders y hacer `customer_email` opcional en guest checkout
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check CHECK (
    status IN (
      'pending_payment',
      'pending',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'shipped',
      'delivered',
      'cancelled'
    )
  );

ALTER TABLE public.orders
  ALTER COLUMN status SET DEFAULT 'pending_payment',
  ALTER COLUMN customer_email SET DEFAULT '';

-- 2. Función atómica para descontar / reservar stock (ATS) al confirmar una orden
CREATE OR REPLACE FUNCTION public.reserve_inventory_ats(
  p_tenant_id uuid,
  p_product_id uuid,
  p_quantity integer
) RETURNS TABLE(ok boolean, remaining_ats integer, is_perpetual boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ats integer;
  v_perpetual boolean;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RETURN QUERY SELECT false, 0, false;
    RETURN;
  END IF;

  UPDATE public.inventory_records
     SET reserved = CASE WHEN perpetual THEN reserved ELSE reserved + p_quantity END
   WHERE tenant_id = p_tenant_id
     AND product_id = p_product_id
     AND (perpetual = true OR (allocation - reserved) >= p_quantity)
  RETURNING ats, perpetual INTO v_ats, v_perpetual;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, COALESCE(
      (SELECT ats FROM public.inventory_records WHERE tenant_id = p_tenant_id AND product_id = p_product_id),
      0
    ), false;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, v_ats, v_perpetual;
END;
$$;

-- 3. Función atómica para liberar stock si se cancela una orden
CREATE OR REPLACE FUNCTION public.release_inventory_ats(
  p_tenant_id uuid,
  p_product_id uuid,
  p_quantity integer
) RETURNS TABLE(ok boolean, remaining_ats integer, is_perpetual boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ats integer;
  v_perpetual boolean;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RETURN QUERY SELECT false, 0, false;
    RETURN;
  END IF;

  UPDATE public.inventory_records
     SET reserved = CASE WHEN perpetual THEN reserved ELSE GREATEST(reserved - p_quantity, 0) END
   WHERE tenant_id = p_tenant_id
     AND product_id = p_product_id
  RETURNING ats, perpetual INTO v_ats, v_perpetual;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, false;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, v_ats, v_perpetual;
END;
$$;
