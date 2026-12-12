import type { Request } from 'express';
import type {
  AdminModuleKey,
  AdminRoleDefinition,
  Customer,
  ModulePermission,
  RolePermissionsMap,
  UserRole,
} from '../../shared/types/customer.js';
import { updateCustomerDb } from '../db/customerRepository.js';
import { getSupabaseAdminClient } from '../db/supabaseClient.js';
import { recordSecurityAudit } from '../security/authSecurity.js';

export type AdminRoleId = Exclude<UserRole, 'customer'>;

export const ADMIN_MODULE_KEYS: AdminModuleKey[] = [
  'catalog',
  'customers',
  'orders',
  'cms',
  'replication',
  'settings',
  'users_roles',
];

export const ADMIN_ROLE_IDS: AdminRoleId[] = [
  'super_admin',
  'store_admin',
  'merchandiser',
  'support',
];

export function isAdminRole(role: string | null | undefined): role is AdminRoleId {
  return ADMIN_ROLE_IDS.includes(role as AdminRoleId);
}

function fullPermissions(): RolePermissionsMap {
  return {
    catalog: { read: true, write: true },
    customers: { read: true, write: true },
    orders: { read: true, write: true },
    cms: { read: true, write: true },
    replication: { read: true, write: true },
    settings: { read: true, write: true },
    users_roles: { read: true, write: true },
  };
}

export const DEFAULT_ADMIN_ROLES: Record<AdminRoleId, AdminRoleDefinition> = {
  super_admin: {
    id: 'super_admin',
    name: 'Super Admin',
    description: 'Acceso total a todas las tiendas, módulos, replicación y usuarios/roles.',
    scope: 'global',
    isSystem: true,
    permissions: fullPermissions(),
  },
  store_admin: {
    id: 'store_admin',
    name: 'Store Admin',
    description: 'Acceso completo a la administración de su propia tienda.',
    scope: 'tenant',
    isSystem: true,
    permissions: {
      catalog: { read: true, write: true },
      customers: { read: true, write: true },
      orders: { read: true, write: true },
      cms: { read: true, write: true },
      replication: { read: false, write: false },
      settings: { read: true, write: true },
      users_roles: { read: true, write: true },
    },
  },
  merchandiser: {
    id: 'merchandiser',
    name: 'Merchandiser',
    description: 'Gestión de catálogo, productos, categorías, precios, banners y contenido CMS.',
    scope: 'tenant',
    isSystem: true,
    permissions: {
      catalog: { read: true, write: true },
      customers: { read: false, write: false },
      orders: { read: false, write: false },
      cms: { read: true, write: true },
      replication: { read: false, write: false },
      settings: { read: false, write: false },
      users_roles: { read: false, write: false },
    },
  },
  support: {
    id: 'support',
    name: 'Support',
    description: 'Atención a clientes, consulta y gestión de pedidos y tickets.',
    scope: 'tenant',
    isSystem: true,
    permissions: {
      catalog: { read: true, write: false },
      customers: { read: true, write: true },
      orders: { read: true, write: true },
      cms: { read: false, write: false },
      replication: { read: false, write: false },
      settings: { read: false, write: false },
      users_roles: { read: false, write: false },
    },
  },
};

// Respaldo en memoria solo cuando Supabase aún no tiene la tabla admin_roles
const fallbackRolesStore = new Map<AdminRoleId, AdminRoleDefinition>(
  ADMIN_ROLE_IDS.map((id) => [
    id,
    {
      ...DEFAULT_ADMIN_ROLES[id],
      permissions: { ...DEFAULT_ADMIN_ROLES[id].permissions },
    },
  ])
);

export function normalizePermissions(
  raw: unknown,
  fallback: RolePermissionsMap
): RolePermissionsMap {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const result = {} as RolePermissionsMap;
  for (const key of ADMIN_MODULE_KEYS) {
    const entry =
      input[key] && typeof input[key] === 'object'
        ? (input[key] as Partial<ModulePermission>)
        : {};
    const write = entry.write !== undefined ? Boolean(entry.write) : fallback[key].write;
    const read =
      write || (entry.read !== undefined ? Boolean(entry.read) : fallback[key].read);
    result[key] = { read, write };
  }
  return result;
}

export async function listAdminRolesDb(): Promise<AdminRoleDefinition[]> {
  const supabase = getSupabaseAdminClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('admin_roles')
        .select('*')
        .order('id', { ascending: true });

      if (!error && data && data.length > 0) {
        const byId = new Map<string, AdminRoleDefinition>();
        for (const row of data as Record<string, unknown>[]) {
          const id = String(row.id) as AdminRoleId;
          if (!isAdminRole(id)) continue;
          const base = DEFAULT_ADMIN_ROLES[id];
          byId.set(id, {
            id,
            name: String(row.name || base.name),
            description: String(row.description ?? base.description),
            scope: row.scope === 'global' ? 'global' : 'tenant',
            isSystem: row.is_system !== false,
            permissions:
              id === 'super_admin'
                ? fullPermissions()
                : normalizePermissions(row.permissions, base.permissions),
          });
        }
        return ADMIN_ROLE_IDS.map((id) => byId.get(id) ?? DEFAULT_ADMIN_ROLES[id]);
      }
    } catch {
      // Fallback si migración 004 aún no se aplicó
    }
  }

  return ADMIN_ROLE_IDS.map((id) => fallbackRolesStore.get(id) ?? DEFAULT_ADMIN_ROLES[id]);
}

export async function getAdminRoleDefinition(role: AdminRoleId): Promise<AdminRoleDefinition> {
  if (role === 'super_admin') {
    return DEFAULT_ADMIN_ROLES.super_admin;
  }
  const all = await listAdminRolesDb();
  return all.find((r) => r.id === role) ?? DEFAULT_ADMIN_ROLES[role];
}

export async function updateAdminRolePermissionsDb(
  roleId: AdminRoleId,
  patch: { name?: string; description?: string; permissions: Partial<RolePermissionsMap> }
): Promise<AdminRoleDefinition> {
  if (roleId === 'super_admin') {
    return DEFAULT_ADMIN_ROLES.super_admin;
  }

  const current = await getAdminRoleDefinition(roleId);
  const nextPermissions = normalizePermissions(patch.permissions, current.permissions);
  const nextDef: AdminRoleDefinition = {
    ...current,
    name: patch.name?.trim() || current.name,
    description: patch.description !== undefined ? patch.description.trim() : current.description,
    permissions: nextPermissions,
  };

  fallbackRolesStore.set(roleId, nextDef);

  const supabase = getSupabaseAdminClient();
  if (supabase) {
    try {
      await supabase.from('admin_roles').upsert(
        {
          id: roleId,
          name: nextDef.name,
          description: nextDef.description,
          scope: nextDef.scope,
          is_system: nextDef.isSystem,
          permissions: nextDef.permissions,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Mantener fallback si la tabla aún no existe
    }
  }

  return nextDef;
}

export function hasModulePermission(
  role: UserRole,
  permissions: RolePermissionsMap | undefined,
  module: AdminModuleKey,
  action: 'read' | 'write'
): boolean {
  if (role === 'super_admin') return true;
  if (!isAdminRole(role)) return false;
  const effective = permissions ?? DEFAULT_ADMIN_ROLES[role].permissions;
  const mod = effective[module];
  if (!mod) return false;
  return action === 'write' ? Boolean(mod.write) : Boolean(mod.read || mod.write);
}

/**
 * Bootstrap seguro del primer super_admin desde BOOTSTRAP_SUPER_ADMIN_EMAIL.
 * Si el email del usuario coincide con la variable de entorno y aún no es super_admin,
 * lo promueve automáticamente y registra el evento en el Audit Log.
 */
export async function maybeBootstrapSuperAdmin(params: {
  req?: Request;
  tenantId: string;
  tenantSlug: string;
  user: Customer;
}): Promise<Customer> {
  const bootstrapEmail = process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  if (!bootstrapEmail) return params.user;
  if (params.user.email.trim().toLowerCase() !== bootstrapEmail) return params.user;
  if (params.user.role === 'super_admin') return params.user;

  const updated =
    (await updateCustomerDb(params.tenantId, params.tenantSlug, params.user.id, {
      role: 'super_admin',
      enabled: true,
    })) ?? { ...params.user, role: 'super_admin' as const };

  await recordSecurityAudit({
    req: params.req,
    tenantId: params.tenantId,
    userId: updated.id,
    userEmail: updated.email,
    userRole: 'super_admin',
    scope: 'bm',
    action: 'bm.bootstrap.super_admin',
    targetId: updated.id,
    details: {
      previousRole: params.user.role,
      source: 'BOOTSTRAP_SUPER_ADMIN_EMAIL',
    },
  });

  console.info(
    `[Heccom Bootstrap] Cuenta ${updated.email} promovida automáticamente a super_admin (tenant: ${params.tenantSlug}).`
  );

  return updated;
}

/**
 * Bootstrap silencioso al arrancar el servidor: si existe una cuenta con BOOTSTRAP_SUPER_ADMIN_EMAIL
 * en Supabase y todavía no es super_admin, la promueve automáticamente.
 */
export async function runStartupSuperAdminBootstrap(): Promise<void> {
  const bootstrapEmail = process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  if (!bootstrapEmail) return;

  const supabase = getSupabaseAdminClient();
  if (!supabase) return;

  try {
    const { data, error } = await supabase
      .from('customers')
      .select('id, tenant_id, email, role')
      .eq('email', bootstrapEmail)
      .neq('role', 'super_admin');

    if (error || !data || data.length === 0) return;

    for (const row of data as Array<{ id: string; tenant_id: string; email: string; role: string }>) {
      const { error: updErr } = await supabase
        .from('customers')
        .update({ role: 'super_admin', enabled: true })
        .eq('id', row.id);

      if (!updErr) {
        await recordSecurityAudit({
          tenantId: row.tenant_id,
          userId: row.id,
          userEmail: row.email,
          userRole: 'super_admin',
          scope: 'bm',
          action: 'bm.bootstrap.super_admin',
          targetId: row.id,
          details: { previousRole: row.role, source: 'startup_bootstrap' },
        });
        console.info(
          `[Heccom Bootstrap] Startup: ${row.email} promovido a super_admin en tenant ${row.tenant_id}.`
        );
      }
    }
  } catch {
    // Nunca romper el arranque si la migración aún no se aplicó
  }
}
