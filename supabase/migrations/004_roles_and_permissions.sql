-- ============================================================================
-- Heccom — Migración 004: Roles configurables y Permisos por módulo (RBAC SFCC)
-- Ejecutar en Supabase SQL Editor (tanto en heccom-dev como en heccom-prod)
-- ============================================================================

BEGIN;

-- 1. Tabla de roles administrativos y matriz de permisos por módulo
CREATE TABLE IF NOT EXISTS public.admin_roles (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  scope text NOT NULL DEFAULT 'tenant' CHECK (scope IN ('global', 'tenant')),
  is_system boolean NOT NULL DEFAULT false,
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_admin_roles_updated_at ON public.admin_roles;
CREATE TRIGGER trg_admin_roles_updated_at
  BEFORE UPDATE ON public.admin_roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_roles FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_roles_service_only ON public.admin_roles;
CREATE POLICY admin_roles_service_only ON public.admin_roles
  USING (true)
  WITH CHECK (false);

GRANT ALL PRIVILEGES ON TABLE public.admin_roles TO service_role;
GRANT SELECT ON TABLE public.admin_roles TO authenticated;

-- 2. Roles base estilo SFCC
INSERT INTO public.admin_roles (id, name, description, scope, is_system, permissions)
VALUES
  (
    'super_admin',
    'Super Admin',
    'Acceso total a todas las tiendas, módulos, replicación y administración de usuarios/roles.',
    'global',
    true,
    '{
      "catalog":     {"read": true, "write": true},
      "customers":   {"read": true, "write": true},
      "orders":      {"read": true, "write": true},
      "cms":         {"read": true, "write": true},
      "replication": {"read": true, "write": true},
      "settings":    {"read": true, "write": true},
      "users_roles": {"read": true, "write": true}
    }'::jsonb
  ),
  (
    'store_admin',
    'Store Admin',
    'Acceso completo a la administración de su propia tienda (sin cambiar de tenant).',
    'tenant',
    true,
    '{
      "catalog":     {"read": true, "write": true},
      "customers":   {"read": true, "write": true},
      "orders":      {"read": true, "write": true},
      "cms":         {"read": true, "write": true},
      "replication": {"read": false, "write": false},
      "settings":    {"read": true, "write": true},
      "users_roles": {"read": true, "write": true}
    }'::jsonb
  ),
  (
    'merchandiser',
    'Merchandiser',
    'Gestión de catálogo, productos, categorías, precios, banners y contenido CMS.',
    'tenant',
    true,
    '{
      "catalog":     {"read": true, "write": true},
      "customers":   {"read": false, "write": false},
      "orders":      {"read": false, "write": false},
      "cms":         {"read": true, "write": true},
      "replication": {"read": false, "write": false},
      "settings":    {"read": false, "write": false},
      "users_roles": {"read": false, "write": false}
    }'::jsonb
  ),
  (
    'support',
    'Support',
    'Atención a clientes, consulta y gestión de pedidos y tickets de soporte.',
    'tenant',
    true,
    '{
      "catalog":     {"read": true, "write": false},
      "customers":   {"read": true, "write": true},
      "orders":      {"read": true, "write": true},
      "cms":         {"read": false, "write": false},
      "replication": {"read": false, "write": false},
      "settings":    {"read": false, "write": false},
      "users_roles": {"read": false, "write": false}
    }'::jsonb
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  scope = EXCLUDED.scope,
  is_system = EXCLUDED.is_system;

-- 3. Ampliar la columna role en public.customers para soportar merchandiser, support y roles futuros
ALTER TABLE public.customers
  DROP CONSTRAINT IF EXISTS customers_role_check;

ALTER TABLE public.customers
  ADD CONSTRAINT customers_role_check
  CHECK (role IN ('customer', 'store_admin', 'super_admin', 'merchandiser', 'support'));

COMMIT;

NOTIFY pgrst, 'reload schema';
