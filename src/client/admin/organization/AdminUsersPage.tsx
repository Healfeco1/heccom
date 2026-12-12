import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { evaluatePasswordPolicy } from '@shared/helpers/authValidation';
import type { AdminRoleDefinition, PublicCustomer, UserRole } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminAuth } from '../auth/AdminAuthContext';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface OrganizationUsersResponse {
  tenant: { id: string; slug: string; name: string };
  adminUsers: PublicCustomer[];
  promotableCustomers: PublicCustomer[];
  roles: AdminRoleDefinition[];
  tenants: Array<{ id: string; slug: string; name: string }>;
}

const ROLE_BADGE: Record<string, string> = {
  super_admin: 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-300',
  store_admin: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300',
  merchandiser: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  support: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
};

export function AdminUsersPage() {
  const { tenantSlug } = useAdminTenant();
  const { adminUser } = useAdminAuth();
  const isSuperAdmin = adminUser?.role === 'super_admin';
  const canWrite = Boolean(isSuperAdmin || adminUser?.permissions?.users_roles?.write);

  const [data, setData] = useState<OrganizationUsersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modal crear / promover
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'promote'>('create');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<Exclude<UserRole, 'customer'>>('store_admin');
  const [targetTenantSlug, setTargetTenantSlug] = useState(tenantSlug);
  const [promoteId, setPromoteId] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSubmitting, setModalSubmitting] = useState(false);

  // Modal restablecer contraseña
  const [resetUser, setResetUser] = useState<PublicCustomer | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);

  const fetchUsers = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<OrganizationUsersResponse>('/admin/organization/users', {
          headers: { 'x-tenant-slug': tenantSlug },
          signal,
        });
        setData(res);
      } catch (err: unknown) {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los usuarios.');
      } finally {
        setLoading(false);
      }
    },
    [tenantSlug]
  );

  useEffect(() => {
    setTargetTenantSlug(tenantSlug);
    const controller = new AbortController();
    fetchUsers(controller.signal);
    return () => controller.abort();
  }, [tenantSlug, fetchUsers]);

  const assignableRoles = (data?.roles ?? []).filter(
    (r) => isSuperAdmin || r.id !== 'super_admin'
  );

  const handlePatchUser = async (
    userId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyId(userId);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/admin/organization/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify(payload),
      });
      setNotice(successMsg);
      await fetchUsers();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el usuario.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateOrPromote = async (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (modalMode === 'create') {
      const pwdCheck = evaluatePasswordPolicy(newPassword);
      if (!pwdCheck.ok) {
        setModalError(pwdCheck.error || 'Contraseña demasiado débil.');
        return;
      }
    } else if (!promoteId) {
      setModalError('Selecciona un cliente existente para promover.');
      return;
    }

    setModalSubmitting(true);
    try {
      const payload =
        modalMode === 'promote'
          ? {
              promoteCustomerId: promoteId,
              role: newRole,
              tenantSlug: isSuperAdmin ? targetTenantSlug : tenantSlug,
            }
          : {
              name: newName.trim(),
              email: newEmail.trim().toLowerCase(),
              phone: newPhone.trim(),
              password: newPassword,
              role: newRole,
              tenantSlug: isSuperAdmin ? targetTenantSlug : tenantSlug,
            };

      await apiFetch('/admin/organization/users', {
        method: 'POST',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify(payload),
      });

      setModalOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      setPromoteId('');
      setNotice(
        modalMode === 'promote'
          ? 'Cliente promovido con acceso a Business Manager.'
          : 'Nuevo administrador creado correctamente.'
      );
      await fetchUsers();
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'No se pudo guardar el usuario.');
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleConfirmResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    const check = evaluatePasswordPolicy(resetPasswordVal);
    if (!check.ok) {
      setResetError(check.error || 'Contraseña demasiado débil.');
      return;
    }
    setResetError(null);
    await handlePatchUser(
      resetUser.id,
      { newPassword: resetPasswordVal },
      `Contraseña restablecida para ${resetUser.email} (sesiones activas revocadas).`
    );
    setResetUser(null);
    setResetPasswordVal('');
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Usuarios</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Administra cuentas con acceso a Business Manager, asigna roles por tienda y controla
            accesos o bloqueos en tiempo real.
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => {
              setModalMode('create');
              setModalError(null);
              setModalOpen(true);
            }}
            className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-700"
          >
            + Nuevo administrador / Promover
          </button>
        )}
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

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        {loading ? (
          <div className="p-6 text-sm text-neutral-500 dark:text-neutral-400">
            Cargando usuarios administrativos...
          </div>
        ) : !data || data.adminUsers.length === 0 ? (
          <div className="p-6 text-sm text-neutral-500 dark:text-neutral-400">
            No hay usuarios administrativos registrados en esta tienda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600 dark:border-white/10 dark:bg-neutral-800/70 dark:text-neutral-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Usuario</th>
                  <th className="px-4 py-3 font-semibold">Rol</th>
                  <th className="px-4 py-3 font-semibold">Tienda</th>
                  <th className="px-4 py-3 font-semibold">Estado</th>
                  <th className="px-4 py-3 text-right font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                {data.adminUsers.map((u) => {
                  const isSelf = u.id === adminUser?.id;
                  const isLocked =
                    Boolean(u.lockedUntil) && new Date(u.lockedUntil!).getTime() > Date.now();
                  const canEditRow =
                    canWrite && (isSuperAdmin || u.role !== 'super_admin');

                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {u.name} {isSelf && <span className="text-[10px] text-sky-600">(Tú)</span>}
                        </div>
                        <div className="text-neutral-500 dark:text-neutral-400">{u.email}</div>
                      </td>

                      <td className="px-4 py-3">
                        {canEditRow && !isSelf ? (
                          <select
                            aria-label={`Rol de ${u.email}`}
                            disabled={busyId === u.id}
                            value={u.role}
                            onChange={(e) =>
                              handlePatchUser(
                                u.id,
                                { role: e.target.value },
                                `Rol de ${u.email} actualizado a ${e.target.value}.`
                              )
                            }
                            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-800 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                          >
                            {assignableRoles.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                            <option value="customer">Revocar acceso BM (customer)</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              ROLE_BADGE[u.role] ?? 'bg-neutral-100 text-neutral-700'
                            }`}
                          >
                            {u.role}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 font-mono text-neutral-600 dark:text-neutral-400">
                        {u.role === 'super_admin' ? 'Todas (Global)' : data.tenant.slug}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              u.enabled
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                            }`}
                          >
                            {u.enabled ? 'Activo' : 'Deshabilitado'}
                          </span>
                          {isLocked && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                              Bloqueado
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {canEditRow && isLocked && (
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={() =>
                                handlePatchUser(
                                  u.id,
                                  { unlock: true },
                                  `Cuenta ${u.email} desbloqueada.`
                                )
                              }
                              className="rounded-lg border border-amber-300 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-500/10"
                            >
                              Desbloquear
                            </button>
                          )}

                          {canEditRow && (
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={() => {
                                setResetUser(u);
                                setResetPasswordVal('');
                                setResetError(null);
                              }}
                              className="rounded-lg border border-neutral-300 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/10"
                            >
                              Restablecer clave
                            </button>
                          )}

                          {canEditRow && !isSelf && (
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={() =>
                                handlePatchUser(
                                  u.id,
                                  { enabled: !u.enabled },
                                  u.enabled
                                    ? `Cuenta ${u.email} deshabilitada y sesiones revocadas.`
                                    : `Cuenta ${u.email} habilitada nuevamente.`
                                )
                              }
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                                u.enabled
                                  ? 'border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/10'
                                  : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/30 dark:text-emerald-300 dark:hover:bg-emerald-500/10'
                              }`}
                            >
                              {u.enabled ? 'Deshabilitar' : 'Habilitar'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Crear / Promover */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-neutral-900">
            <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
              Agregar acceso a Business Manager
            </h2>

            <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1 text-xs dark:bg-neutral-800">
              <button
                type="button"
                onClick={() => setModalMode('create')}
                className={`rounded-lg py-1.5 font-semibold ${
                  modalMode === 'create'
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-900 dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Crear nuevo
              </button>
              <button
                type="button"
                onClick={() => setModalMode('promote')}
                className={`rounded-lg py-1.5 font-semibold ${
                  modalMode === 'promote'
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-900 dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Promover cliente
              </button>
            </div>

            {modalError && (
              <p className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300">
                {modalError}
              </p>
            )}

            <form onSubmit={handleCreateOrPromote} className="mt-4 space-y-3 text-xs">
              {modalMode === 'promote' ? (
                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                    Cliente existente *
                  </label>
                  <select
                    required
                    value={promoteId}
                    onChange={(e) => setPromoteId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                  >
                    <option value="">Selecciona un cliente...</option>
                    {(data?.promotableCustomers ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.email})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                      Nombre completo *
                    </label>
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                      Correo electrónico *
                    </label>
                    <input
                      type="email"
                      required
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                      Teléfono (10 dígitos, opcional)
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                      Contraseña temporal *
                    </label>
                    <input
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Mín. 8 chars, mayúscula, número y símbolo"
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                  Rol administrativo *
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as Exclude<UserRole, 'customer'>)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  {assignableRoles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} — {r.scope === 'global' ? 'Global' : 'Por tienda'}
                    </option>
                  ))}
                </select>
              </div>

              {isSuperAdmin && data && data.tenants.length > 1 && modalMode === 'create' && (
                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                    Tienda asignada
                  </label>
                  <select
                    value={targetTenantSlug}
                    onChange={(e) => setTargetTenantSlug(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                  >
                    {data.tenants.map((t) => (
                      <option key={t.slug} value={t.slug}>
                        {t.name} ({t.slug})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-neutral-300 px-3.5 py-2 font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={modalSubmitting}
                  className="rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  {modalSubmitting ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Restablecer contraseña */}
      {resetUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-neutral-900">
            <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
              Restablecer contraseña
            </h2>
            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
              Usuario: <strong>{resetUser.email}</strong>. Al cambiarla se cerrarán sus sesiones
              activas.
            </p>
            {resetError && (
              <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{resetError}</p>
            )}
            <form onSubmit={handleConfirmResetPassword} className="mt-4 space-y-3 text-xs">
              <input
                type="password"
                required
                value={resetPasswordVal}
                onChange={(e) => setResetPasswordVal(e.target.value)}
                placeholder="Nueva contraseña segura (8+ chars)"
                className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetUser(null)}
                  className="rounded-lg border border-neutral-300 px-3 py-1.5 font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-sky-600 px-3.5 py-1.5 font-semibold text-white hover:bg-sky-700"
                >
                  Actualizar contraseña
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminUsersPage;
