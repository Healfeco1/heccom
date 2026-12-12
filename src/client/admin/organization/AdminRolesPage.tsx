import { useCallback, useEffect, useState } from 'react';
import type {
  AdminModuleKey,
  AdminRoleDefinition,
  RolePermissionsMap,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminAuth } from '../auth/AdminAuthContext';
import { useAdminTenant } from '../layout/AdminTenantContext';

const MODULE_META: Array<{ key: AdminModuleKey; label: string; hint: string }> = [
  { key: 'catalog', label: 'Catálogo', hint: 'Productos, categorías, precios e inventario' },
  { key: 'customers', label: 'Clientes', hint: 'Cuentas, direcciones y grupos' },
  { key: 'orders', label: 'Pedidos y Soporte', hint: 'Órdenes, envíos, pagos y tickets QA' },
  { key: 'cms', label: 'CMS y Marketing', hint: 'Content Assets, Media Library, banners y cupones' },
  { key: 'replication', label: 'Data Replication', hint: 'Sincronización Dev ↔ Prod' },
  { key: 'settings', label: 'Configuración', hint: 'Site Preferences y System Object Types' },
  { key: 'users_roles', label: 'Usuarios y Roles', hint: 'Administración de Organización y RBAC' },
];

export function AdminRolesPage() {
  const { tenantSlug } = useAdminTenant();
  const { adminUser } = useAdminAuth();
  const canWrite = Boolean(
    adminUser?.role === 'super_admin' || adminUser?.permissions?.users_roles?.write
  );

  const [roles, setRoles] = useState<AdminRoleDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingRoleId, setSavingRoleId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchRoles = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<{ roles: AdminRoleDefinition[] }>('/admin/organization/roles', {
          headers: { 'x-tenant-slug': tenantSlug },
          signal,
        });
        setRoles(res.roles ?? []);
      } catch (err: unknown) {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los roles.');
      } finally {
        setLoading(false);
      }
    },
    [tenantSlug]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchRoles(controller.signal);
    return () => controller.abort();
  }, [fetchRoles]);

  const togglePermission = (
    roleId: string,
    moduleKey: AdminModuleKey,
    action: 'read' | 'write'
  ) => {
    setRoles((prev) =>
      prev.map((role) => {
        if (role.id !== roleId || role.id === 'super_admin') return role;
        const cur = role.permissions[moduleKey];
        let nextRead = cur.read;
        let nextWrite = cur.write;

        if (action === 'write') {
          nextWrite = !cur.write;
          if (nextWrite) nextRead = true;
        } else {
          nextRead = !cur.read;
          if (!nextRead) nextWrite = false;
        }

        const nextPerms: RolePermissionsMap = {
          ...role.permissions,
          [moduleKey]: { read: nextRead, write: nextWrite },
        };
        return { ...role, permissions: nextPerms };
      })
    );
  };

  const handleSaveRole = async (role: AdminRoleDefinition) => {
    setSavingRoleId(role.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ role: AdminRoleDefinition }>(
        `/admin/organization/roles/${encodeURIComponent(role.id)}`,
        {
          method: 'PUT',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify({
            name: role.name,
            description: role.description,
            permissions: role.permissions,
          }),
        }
      );
      setRoles((prev) => prev.map((r) => (r.id === role.id ? res.role : r)));
      setNotice(`Permisos del rol "${role.name}" actualizados correctamente.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar los permisos.');
    } finally {
      setSavingRoleId(null);
    }
  };

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Roles y Permisos
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Configura qué módulos puede consultar (Leer) o modificar (Escribir) cada rol dentro del
          Business Manager.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-500 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-400">
          Cargando matriz de roles y permisos...
        </div>
      ) : (
        <div className="space-y-4">
          {roles.map((role) => {
            const isImmutable = role.id === 'super_admin';
            return (
              <div
                key={role.id}
                className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-5 py-3.5 dark:border-white/10">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                        {role.name}
                      </h2>
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                        {role.id}
                      </span>
                      <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                        {role.scope === 'global' ? 'Alcance Global' : 'Por tienda'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      {role.description}
                    </p>
                  </div>

                  {isImmutable ? (
                    <span className="text-[11px] font-semibold text-neutral-400">
                      Acceso total protegido
                    </span>
                  ) : (
                    canWrite && (
                      <button
                        type="button"
                        disabled={savingRoleId === role.id}
                        onClick={() => handleSaveRole(role)}
                        className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
                      >
                        {savingRoleId === role.id ? 'Guardando...' : 'Guardar permisos'}
                      </button>
                    )
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-50 text-neutral-600 dark:bg-neutral-800/60 dark:text-neutral-300">
                      <tr>
                        <th className="px-5 py-2.5 font-semibold">Módulo</th>
                        <th className="px-5 py-2.5 text-center font-semibold">Leer</th>
                        <th className="px-5 py-2.5 text-center font-semibold">Modificar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                      {MODULE_META.map((mod) => {
                        const perm = role.permissions[mod.key] ?? { read: false, write: false };
                        return (
                          <tr key={mod.key}>
                            <td className="px-5 py-2.5">
                              <div className="font-medium text-neutral-900 dark:text-neutral-100">
                                {mod.label}
                              </div>
                              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                {mod.hint}
                              </div>
                            </td>
                            <td className="px-5 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={perm.read}
                                disabled={isImmutable || !canWrite}
                                onChange={() => togglePermission(role.id, mod.key, 'read')}
                                aria-label={`Leer ${mod.label} para ${role.name}`}
                                className="h-4 w-4 accent-sky-600"
                              />
                            </td>
                            <td className="px-5 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={perm.write}
                                disabled={isImmutable || !canWrite}
                                onChange={() => togglePermission(role.id, mod.key, 'write')}
                                aria-label={`Modificar ${mod.label} para ${role.name}`}
                                className="h-4 w-4 accent-sky-600"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default AdminRolesPage;
