import type { NextFunction, Request, Response } from 'express';
import {
  createSessionDb,
  findCustomerByEmailDb,
  recordFailedLoginDb,
  resetFailedLoginDb,
  revokeSessionDb,
  updateCustomerDb,
} from '../../db/customerRepository.js';
import {
  isCustomerLocked,
  verifyPassword,
} from '../../db/customerStore.js';
import { getSupabaseAdminClient } from '../../db/supabaseClient.js';
import { AppError } from '../../middlewares/errorHandler.js';
import {
  BM_COOKIE_NAME,
  clearSessionCookie,
  DISABLED_ACCOUNT_MESSAGE,
  extractBmToken,
  formatLockoutMessage,
  INVALID_CREDENTIALS_MESSAGE,
  recordSecurityAudit,
  resolveBmSessionTtlMs,
  revokeSessionToken,
  setSessionCookie,
} from '../../security/authSecurity.js';
import {
  getAdminRoleDefinition,
  isAdminRole,
  maybeBootstrapSuperAdmin,
} from '../../services/rbac.js';

async function resolveAvailableAdminTenants(
  req: Request,
  role: string
): Promise<Array<{ slug: string; label: string }>> {
  const current = req.tenant
    ? [{ slug: req.tenant.slug, label: req.tenant.name }]
    : [];

  // Si el dominio está bloqueado a un custom_domain o el rol no es super_admin, solo exponer la tienda actual
  if (req.domainLocked || role !== 'super_admin') {
    return current;
  }

  const supabase = getSupabaseAdminClient();
  if (supabase) {
    try {
      const { data } = await supabase
        .from('tenants')
        .select('slug, name')
        .neq('status', 'suspended')
        .order('name', { ascending: true });
      if (data && data.length > 0) {
        return (data as Array<{ slug: string; name: string }>).map((t) => ({
          slug: t.slug,
          label: t.name,
        }));
      }
    } catch {
      // Fallback a la tienda actual
    }
  }

  return current;
}

/**
 * POST /api/admin/auth/login (y alias /api/admin/login)
 * Inicia sesión en Business Manager usando las mismas credenciales de Storefront,
 * validando contraseña, estado activo, lockout y rol administrativo para el tenant actual.
 */
export async function loginAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant || !req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'No se pudo resolver la tienda activa.');
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      throw new AppError(400, 'CREDENTIALS_REQUIRED', 'Ingresa tu correo y contraseña.');
    }

    const user = await findCustomerByEmailDb(req.tenantId, req.tenant.slug, email);

    // Si existe pero está bloqueado temporalmente por intentos fallidos
    if (user && isCustomerLocked(user)) {
      await recordSecurityAudit({
        req,
        tenantId: req.tenantId,
        userId: user.id,
        userEmail: user.email,
        userRole: user.role,
        scope: 'bm',
        action: 'bm.login.locked',
      });
      throw new AppError(423, 'ACCOUNT_LOCKED', formatLockoutMessage(user.lockedUntil!));
    }

    // Validación de credenciales (prevención de enumeración de usuarios)
    if (!user || !verifyPassword(password, user.passwordHash)) {
      if (user) {
        const lockResult = await recordFailedLoginDb(req.tenantId, req.tenant.slug, user);
        await recordSecurityAudit({
          req,
          tenantId: req.tenantId,
          userId: user.id,
          userEmail: user.email,
          userRole: user.role,
          scope: 'bm',
          action: lockResult.locked ? 'bm.login.locked' : 'bm.login.failed',
          details: { attempts: lockResult.attempts },
        });
        if (lockResult.locked && lockResult.lockedUntil) {
          throw new AppError(423, 'ACCOUNT_LOCKED', formatLockoutMessage(lockResult.lockedUntil));
        }
      } else {
        await recordSecurityAudit({
          req,
          tenantId: req.tenantId,
          userEmail: email,
          scope: 'bm',
          action: 'bm.login.failed',
        });
      }
      throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
    }

    // Control de cuentas deshabilitadas
    if (!user.enabled) {
      await recordSecurityAudit({
        req,
        tenantId: req.tenantId,
        userId: user.id,
        userEmail: user.email,
        userRole: user.role,
        scope: 'bm',
        action: 'bm.login.disabled',
      });
      throw new AppError(403, 'ACCOUNT_DISABLED', DISABLED_ACCOUNT_MESSAGE);
    }

    // Bootstrap seguro del primer super_admin (BOOTSTRAP_SUPER_ADMIN_EMAIL) sin SQL manual
    const effectiveUser = await maybeBootstrapSuperAdmin({
      req,
      tenantId: req.tenantId,
      tenantSlug: req.tenant.slug,
      user,
    });

    // Validar rol administrativo (super_admin, store_admin, merchandiser, support)
    if (!isAdminRole(effectiveUser.role)) {
      await recordSecurityAudit({
        req,
        tenantId: req.tenantId,
        userId: effectiveUser.id,
        userEmail: effectiveUser.email,
        userRole: effectiveUser.role,
        scope: 'bm',
        action: 'bm.login.forbidden_role',
      });
      throw new AppError(
        403,
        'ADMIN_FORBIDDEN',
        'Tu cuenta no tiene permisos administrativos para acceder al Business Manager.'
      );
    }

    const roleDef = await getAdminRoleDefinition(effectiveUser.role);

    await resetFailedLoginDb(req.tenantId, req.tenant.slug, effectiveUser);
    await updateCustomerDb(req.tenantId, req.tenant.slug, effectiveUser.id, {
      lastLoginAt: new Date().toISOString(),
    });

    const bmTtlMs = resolveBmSessionTtlMs(req.tenant.bm_session_timeout_minutes);
    const token = await createSessionDb(
      req.tenantId,
      req.tenant.slug,
      effectiveUser,
      'bm',
      req.tenant.bm_session_timeout_minutes
    );
    setSessionCookie(res, BM_COOKIE_NAME, token, bmTtlMs, 'Strict');

    await recordSecurityAudit({
      req,
      tenantId: req.tenantId,
      userId: effectiveUser.id,
      userEmail: effectiveUser.email,
      userRole: effectiveUser.role,
      scope: 'bm',
      action: 'bm.login.success',
    });

    const availableTenants = await resolveAvailableAdminTenants(req, effectiveUser.role);

    res.json({
      token,
      domainLocked: Boolean(req.domainLocked),
      availableTenants,
      user: {
        id: effectiveUser.id,
        email: effectiveUser.email,
        name: effectiveUser.name,
        role: effectiveUser.role,
        roleScope: roleDef.scope,
        permissions: roleDef.permissions,
        tenantId: req.tenantId,
        tenantSlug: req.tenant.slug,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/auth/logout
 */
export async function logoutAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBmToken(req);
    if (token) {
      await revokeSessionDb(token);
      revokeSessionToken(token);
    }
    clearSessionCookie(res, BM_COOKIE_NAME, 'Strict');

    await recordSecurityAudit({
      req,
      tenantId: req.tenantId ?? null,
      userId: req.adminUser?.userId ?? null,
      userEmail: req.adminUser?.email ?? null,
      userRole: req.adminUser?.role ?? null,
      scope: 'bm',
      action: 'bm.logout',
    });

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/auth/me (protegido con authAdmin)
 */
export async function getAdminMe(req: Request, res: Response): Promise<void> {
  const admin = req.adminUser!;
  const availableTenants = await resolveAvailableAdminTenants(req, admin.role);
  res.json({
    domainLocked: Boolean(req.domainLocked),
    availableTenants,
    user: {
      id: admin.userId,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      roleScope: admin.roleScope,
      permissions: admin.permissions,
      tenantId: admin.tenantId,
      tenantSlug: admin.tenantSlug,
    },
  });
}
