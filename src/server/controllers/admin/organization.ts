import type { NextFunction, Request, Response } from 'express';
import {
  validateEmailAddress,
  validateFullName,
  validatePhoneNumber,
} from '../../../shared/helpers/authValidation.js';
import type { RolePermissionsMap, UserRole } from '../../../shared/types/customer.js';
import {
  createCustomerDb,
  findCustomerByEmailDb,
  findCustomerByIdDb,
  listCustomersDb,
  revokeAllCustomerSessionsDb,
  updateCustomerDb,
} from '../../db/customerRepository.js';
import { toPublicCustomer } from '../../db/customerStore.js';
import { getSupabaseAdminClient } from '../../db/supabaseClient.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { recordSecurityAudit, validatePasswordPolicy } from '../../security/authSecurity.js';
import {
  isAdminRole,
  listAdminRolesDb,
  updateAdminRolePermissionsDb,
  type AdminRoleId,
} from '../../services/rbac.js';

async function resolveTargetTenant(
  req: Request,
  requestedSlug?: string
): Promise<{ id: string; slug: string; name: string }> {
  if (!req.tenant || !req.tenantId) {
    throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
  }

  const cleanSlug = requestedSlug?.trim().toLowerCase();
  if (!cleanSlug || cleanSlug === req.tenant.slug.toLowerCase()) {
    return { id: req.tenantId, slug: req.tenant.slug, name: req.tenant.name };
  }

  if (req.domainLocked) {
    throw new AppError(
      403,
      'TENANT_DOMAIN_MISMATCH',
      `Este dominio está bloqueado exclusivamente a la tienda "${req.tenant.name}".`
    );
  }

  if (req.adminUser?.role !== 'super_admin') {
    throw new AppError(
      403,
      'TENANT_FORBIDDEN',
      'Solo un Super Admin puede administrar usuarios de otras tiendas.'
    );
  }

  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const { data } = await supabase
      .from('tenants')
      .select('id, slug, name')
      .eq('slug', cleanSlug)
      .maybeSingle<{ id: string; slug: string; name: string }>();
    if (data) return data;
  }

  throw new AppError(404, 'TENANT_NOT_FOUND', `No se encontró la tienda '${cleanSlug}'.`);
}

/**
 * GET /api/admin/organization/users
 * Lista usuarios con acceso al BM y clientes existentes que pueden promoverse.
 */
export async function listOrganizationUsers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenant || !req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    }

    const [allCustomers, roles] = await Promise.all([
      listCustomersDb(req.tenantId, req.tenant.slug),
      listAdminRolesDb(),
    ]);

    const adminUsers = allCustomers
      .filter((c) => c.role !== 'customer')
      .map((c) => toPublicCustomer(c));

    const promotableCustomers = allCustomers
      .filter((c) => c.role === 'customer')
      .map((c) => toPublicCustomer(c));

    let tenants: Array<{ id: string; slug: string; name: string }> = [
      { id: req.tenantId, slug: req.tenant.slug, name: req.tenant.name },
    ];
    if (!req.domainLocked && req.adminUser?.role === 'super_admin') {
      const supabase = getSupabaseAdminClient();
      if (supabase) {
        const { data } = await supabase
          .from('tenants')
          .select('id, slug, name')
          .order('name', { ascending: true });
        if (data && data.length > 0) {
          tenants = data as Array<{ id: string; slug: string; name: string }>;
        }
      }
    }

    res.json({
      domainLocked: Boolean(req.domainLocked),
      tenant: { id: req.tenantId, slug: req.tenant.slug, name: req.tenant.name },
      adminUsers,
      promotableCustomers,
      roles,
      tenants,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/organization/users
 * Crea un nuevo usuario administrativo o promueve un cliente existente.
 */
export async function createOrPromoteOrganizationUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const targetTenant = await resolveTargetTenant(
      req,
      typeof body.tenantSlug === 'string' ? body.tenantSlug : undefined
    );

    const roleRaw = typeof body.role === 'string' ? body.role.trim() : '';
    if (!isAdminRole(roleRaw)) {
      throw new AppError(
        400,
        'INVALID_ROLE',
        'El rol debe ser super_admin, store_admin, merchandiser o support.'
      );
    }

    if (roleRaw === 'super_admin' && req.adminUser?.role !== 'super_admin') {
      throw new AppError(
        403,
        'ADMIN_ROLE_FORBIDDEN',
        'Solo un Super Admin puede asignar el rol super_admin.'
      );
    }

    // Modo 1: Promover cliente existente
    const promoteCustomerId =
      typeof body.promoteCustomerId === 'string' ? body.promoteCustomerId.trim() : '';
    if (promoteCustomerId) {
      const existing = await findCustomerByIdDb(targetTenant.id, targetTenant.slug, promoteCustomerId);
      if (!existing) {
        throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente no encontrado en esta tienda.');
      }

      const prevRole = existing.role;
      const updated = await updateCustomerDb(targetTenant.id, targetTenant.slug, existing.id, {
        role: roleRaw,
        enabled: true,
      });

      await recordSecurityAudit({
        req,
        tenantId: targetTenant.id,
        userId: req.adminUser?.userId,
        userEmail: req.adminUser?.email,
        userRole: req.adminUser?.role,
        scope: 'bm',
        action: 'bm.organization.user_promoted',
        targetId: existing.id,
        details: { targetEmail: existing.email, from: prevRole, to: roleRaw },
      });

      res.status(200).json({ user: toPublicCustomer(updated!) });
      return;
    }

    // Modo 2: Crear nuevo usuario administrador
    const nameCheck = validateFullName(typeof body.name === 'string' ? body.name : '');
    if (!nameCheck.ok || !nameCheck.normalized) {
      throw new AppError(400, 'INVALID_NAME', nameCheck.error || 'Nombre inválido.');
    }

    const emailCheck = validateEmailAddress(typeof body.email === 'string' ? body.email : '');
    if (!emailCheck.ok || !emailCheck.normalized) {
      throw new AppError(400, 'INVALID_EMAIL', emailCheck.error || 'Correo inválido.');
    }

    const phoneCheck = validatePhoneNumber(typeof body.phone === 'string' ? body.phone : '', {
      required: false,
    });
    if (!phoneCheck.ok) {
      throw new AppError(400, 'INVALID_PHONE', phoneCheck.error || 'Teléfono inválido.');
    }

    const password = typeof body.password === 'string' ? body.password : '';
    const pwdCheck = validatePasswordPolicy(password);
    if (!pwdCheck.ok) {
      throw new AppError(400, 'WEAK_PASSWORD', pwdCheck.message || 'Contraseña demasiado débil.');
    }

    const clash = await findCustomerByEmailDb(
      targetTenant.id,
      targetTenant.slug,
      emailCheck.normalized
    );
    if (clash) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'Ya existe una cuenta con ese correo en esta tienda. Usa la opción "Promover cliente existente".'
      );
    }

    const created = await createCustomerDb(targetTenant.id, targetTenant.slug, {
      name: nameCheck.normalized,
      email: emailCheck.normalized,
      phone: phoneCheck.normalized ?? '',
      password,
      role: roleRaw,
      enabled: true,
    });

    await recordSecurityAudit({
      req,
      tenantId: targetTenant.id,
      userId: req.adminUser?.userId,
      userEmail: req.adminUser?.email,
      userRole: req.adminUser?.role,
      scope: 'bm',
      action: 'bm.organization.user_created',
      targetId: created.id,
      details: { targetEmail: created.email, role: roleRaw, tenantSlug: targetTenant.slug },
    });

    res.status(201).json({ user: toPublicCustomer(created) });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/admin/organization/users/:id
 * Edita rol, estado enabled/disabled (revocando sesiones al instante), desbloqueo o restablece contraseña.
 */
export async function patchOrganizationUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const targetTenant = await resolveTargetTenant(
      req,
      typeof body.tenantSlug === 'string' ? body.tenantSlug : undefined
    );

    const targetId = req.params.id;
    const existing = await findCustomerByIdDb(targetTenant.id, targetTenant.slug, targetId);
    if (!existing) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado en esta tienda.');
    }

    // Proteger auto-bloqueo del administrador actual
    if (existing.id === req.adminUser?.userId && body.enabled === false) {
      throw new AppError(
        400,
        'SELF_DISABLE_FORBIDDEN',
        'No puedes deshabilitar tu propia cuenta mientras estás autenticado.'
      );
    }

    let nextRole: UserRole | undefined;
    if (typeof body.role === 'string') {
      const r = body.role.trim();
      if (r !== 'customer' && !isAdminRole(r)) {
        throw new AppError(400, 'INVALID_ROLE', 'Rol no válido.');
      }
      if (
        (r === 'super_admin' || existing.role === 'super_admin') &&
        req.adminUser?.role !== 'super_admin'
      ) {
        throw new AppError(
          403,
          'ADMIN_ROLE_FORBIDDEN',
          'Solo un Super Admin puede modificar o asignar cuentas Super Admin.'
        );
      }
      nextRole = r as UserRole;
    }

    const newPassword =
      typeof body.newPassword === 'string' && body.newPassword.trim()
        ? body.newPassword.trim()
        : undefined;
    if (newPassword) {
      const pwdCheck = validatePasswordPolicy(newPassword);
      if (!pwdCheck.ok) {
        throw new AppError(400, 'WEAK_PASSWORD', pwdCheck.message || 'Contraseña demasiado débil.');
      }
    }

    const prevRole = existing.role;
    const prevEnabled = existing.enabled;
    const shouldUnlock = body.unlock === true;

    const updated = await updateCustomerDb(targetTenant.id, targetTenant.slug, targetId, {
      role: nextRole,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      password: newPassword,
      ...(shouldUnlock ? { failedLoginAttempts: 0, lockedUntil: null } : {}),
    });

    if (updated) {
      // Si se revoca acceso a BM (vuelve a customer) o se cambia contraseña, cerrar sesiones activas
      if (nextRole === 'customer' || newPassword) {
        await revokeAllCustomerSessionsDb(targetTenant.id, updated.id);
      }

      if (nextRole && nextRole !== prevRole) {
        await recordSecurityAudit({
          req,
          tenantId: targetTenant.id,
          userId: req.adminUser?.userId,
          userEmail: req.adminUser?.email,
          userRole: req.adminUser?.role,
          scope: 'bm',
          action: 'bm.customer.role_changed',
          targetId: updated.id,
          details: { targetEmail: updated.email, from: prevRole, to: nextRole },
        });
      }

      if (typeof body.enabled === 'boolean' && body.enabled !== prevEnabled) {
        await recordSecurityAudit({
          req,
          tenantId: targetTenant.id,
          userId: req.adminUser?.userId,
          userEmail: req.adminUser?.email,
          userRole: req.adminUser?.role,
          scope: 'bm',
          action: body.enabled ? 'bm.customer.enabled' : 'bm.customer.disabled',
          targetId: updated.id,
          details: { targetEmail: updated.email },
        });
      }

      if (newPassword) {
        await recordSecurityAudit({
          req,
          tenantId: targetTenant.id,
          userId: req.adminUser?.userId,
          userEmail: req.adminUser?.email,
          userRole: req.adminUser?.role,
          scope: 'bm',
          action: 'bm.organization.password_reset',
          targetId: updated.id,
          details: { targetEmail: updated.email },
        });
      }

      if (shouldUnlock) {
        await recordSecurityAudit({
          req,
          tenantId: targetTenant.id,
          userId: req.adminUser?.userId,
          userEmail: req.adminUser?.email,
          userRole: req.adminUser?.role,
          scope: 'bm',
          action: 'bm.customer.unlocked',
          targetId: updated.id,
          details: { targetEmail: updated.email },
        });
      }
    }

    res.json({ user: toPublicCustomer(updated!) });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/organization/roles
 */
export async function listOrganizationRoles(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roles = await listAdminRolesDb();
    res.json({ roles });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/admin/organization/roles/:roleId
 */
export async function updateOrganizationRole(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roleIdRaw = req.params.roleId?.trim();
    if (!isAdminRole(roleIdRaw)) {
      throw new AppError(404, 'ROLE_NOT_FOUND', 'Rol administrativo no encontrado.');
    }

    const roleId = roleIdRaw as AdminRoleId;
    if (roleId === 'super_admin') {
      throw new AppError(
        400,
        'SUPER_ADMIN_IMMUTABLE',
        'El rol super_admin siempre mantiene acceso total y no puede restringirse.'
      );
    }

    const body = (req.body ?? {}) as {
      name?: string;
      description?: string;
      permissions?: Partial<RolePermissionsMap>;
    };

    if (!body.permissions || typeof body.permissions !== 'object') {
      throw new AppError(400, 'PERMISSIONS_REQUIRED', 'Debes enviar el objeto permissions.');
    }

    const updated = await updateAdminRolePermissionsDb(roleId, {
      name: body.name,
      description: body.description,
      permissions: body.permissions,
    });

    await recordSecurityAudit({
      req,
      tenantId: req.tenantId ?? null,
      userId: req.adminUser?.userId,
      userEmail: req.adminUser?.email,
      userRole: req.adminUser?.role,
      scope: 'bm',
      action: 'bm.organization.role_updated',
      targetId: roleId,
      details: { permissions: updated.permissions },
    });

    res.json({ role: updated });
  } catch (error) {
    next(error);
  }
}
