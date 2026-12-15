-- ============================================================================
-- Heccom — Migración 006: paid_at en public.orders para Corte de Caja y Dashboard
-- ============================================================================

BEGIN;

-- 1. Columna paid_at para contabilizar ingresos por fecha real de cobro (no created_at)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS paid_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_orders_tenant_paid_at
  ON public.orders (tenant_id, paid_at);

-- 2. Ampliar constraints de orders para métodos reales de cobro y estatus operativos
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_payment_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_status_check
  CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded', 'cancelled'));

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_payment_method_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_method_check
  CHECK (
    payment_method IN (
      'bank_transfer',
      'cash_on_delivery',
      'pay_in_store',
      'stripe',
      'mercadopago',
      'cash',
      'card',
      'transfer',
      'other'
    )
  );

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (
    status IN (
      'pending_payment',
      'pending',
      'confirmed',
      'preparing',
      'ready',
      'ready_for_pickup',
      'shipped',
      'delivered',
      'cancelled'
    )
  );

-- 3. Backfill seguro para órdenes existentes ya marcadas como pagadas
UPDATE public.orders
SET paid_at = COALESCE(updated_at, created_at)
WHERE payment_status = 'paid'
  AND paid_at IS NULL;

COMMIT;

NOTIFY pgrst, 'reload schema';
