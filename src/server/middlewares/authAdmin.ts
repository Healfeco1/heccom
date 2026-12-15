import type { NextFunction, Request, Response } from 'express';
import type {
  AdminModuleKey,
  RolePermissionsMap,
  UserRole,
} from '../../shared/types/customer.js';
import { resolveSessionDb, revokeSessionDb } from '../db/customerRepository.js';
import {
  BM_COOKIE_NAME,
  clearSessionCookie,
  DISABLED_ACCOUNT_MESSAGE,
  extractBmToken,
  formatLockoutMessage,
  resolveBmSessionTtlMs,
  revokeSessionToken,
  setSessionCookie,
} from '../security/authSecurity.js';
import {
  getAdminRoleDefinition,
  hasModulePermission,
  isAdminRole,
  type AdminRoleId,
} from '../services/rbac.js';
import { AppError } from './errorHandler.js';

export type AdminAllowedRole = AdminRoleId;

export interface AdminUserContext {
  userId: string;
  email: string;
  name: string;
  role: AdminRoleId;
  roleScope: 'global' | 'tenant';
  permissions: RolePermissionsMap;
  tenantId: string;
  tenantSlug: string;
}

declare global {
  namespace Express {
    interface Request {
      adminUser?: AdminUserContext;
    }
  }
}

/**
 * Middleware de autenticación y aislamiento multi-tenant para Business Manager (`/api/admin/*`).
 * Valida la sesión BM en `public.customer_sessions` (Supabase) sin estado en memoria y carga permisos RBAC.
 */
export function authAdmin(
  allowedRoles: AdminRoleId[] = ['super_admin', 'store_admin', 'merchandiser', 'support']
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authStart = performance.now();
    try {
      if (!req.tenantId || !req.tenant) {
        throw new AppError(400, 'TENANT_REQUIRED', 'No se pudo determinar la tienda activa');
      }

      // Candado de dominio: si el host pertenece a un custom_domain, rechazar cualquier intento de operar sobre otro tenant (incluso super_admin)
      if (req.domainLocked && req.domainLockedTenant) {
        const lockedSlug = req.domainLockedTenant.slug.toLowerCase();
        const headerSlug = req.header('x-tenant-slug')?.trim().toLowerCase();
        const querySlug =
          typeof req.query.tenant === 'string' ? req.query.tenant.trim().toLowerCase() : undefined;
        const body =
          req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
        const bodySlug =
          typeof body?.tenantSlug === 'string'
            ? body.tenantSlug.trim().toLowerCase()
            : typeof body?.tenant_slug === 'string'
              ? body.tenant_slug.trim().toLowerCase()
              : undefined;

        for (const candidate of [headerSlug, querySlug, bodySlug]) {
          if (candidate && candidate !== lockedSlug) {
            throw new AppError(
              403,
              'TENANT_DOMAIN_MISMATCH',
              `Este dominio está bloqueado a la tienda "${req.domainLockedTenant.name}". No puedes acceder a otro tenant.`
            );
          }
        }
      }

      const token = extractBmToken(req);
      const resolved = await resolveSessionDb(
        req.tenantId,
        req.tenant.slug,
        token,
        'bm',
        req.tenant.bm_session_timeout_minutes
      );

      if (resolved.status === 'disabled') {
        await revokeSessionDb(token);
        revokeSessionToken(token);
        clearSessionCookie(res, BM_COOKIE_NAME, 'Strict');
        throw new AppError(403, 'ACCOUNT_DISABLED', DISABLED_ACCOUNT_MESSAGE);
      }

      if (resolved.status === 'locked') {
        await revokeSessionDb(token);
        revokeSessionToken(token);
        clearSessionCookie(res, BM_COOKIE_NAME, 'Strict');
        throw new AppError(
          423,
          'ACCOUNT_LOCKED',
          formatLockoutMessage(resolved.customer.lockedUntil!)
        );
      }

      if (resolved.status === 'tenant_mismatch') {
        throw new AppError(
          403,
          'TENANT_FORBIDDEN',
          'No tienes permisos para consultar o administrar otra tienda.'
        );
      }

      if (resolved.status !== 'ok') {
        clearSessionCookie(res, BM_COOKIE_NAME, 'Strict');
        throw new AppError(
          401,
          'ADMIN_UNAUTHORIZED',
          'Tu sesión de Business Manager ha expirado o no has iniciado sesión.'
        );
      }

      const userRecord = resolved.customer;
      const currentRole: UserRole = userRecord.role;
      if (!isAdminRole(currentRole)) {
        await revokeSessionDb(token);
        revokeSessionToken(token);
        clearSessionCookie(res, BM_COOKIE_NAME, 'Strict');
        throw new AppError(
          403,
          'ADMIN_FORBIDDEN',
          'Tu cuenta no tiene permisos administrativos para acceder al Business Manager.'
        );
      }

      if (!allowedRoles.includes(currentRole)) {
        throw new AppError(
          403,
          'ADMIN_ROLE_FORBIDDEN',
          'Tu rol actual no tiene permisos suficientes para esta operación.'
        );
      }

      const roleDef = await getAdminRoleDefinition(currentRole);

      // Renovar cookie de sesión BM (sliding expiration alineado al timeout del tenant)
      if (token) {
        setSessionCookie(
          res,
          BM_COOKIE_NAME,
          token,
          resolveBmSessionTtlMs(req.tenant.bm_session_timeout_minutes),
          'Strict'
        );
      }

      req.adminUser = {
        userId: userRecord.id,
        email: userRecord.email,
        name: userRecord.name,
        role: currentRole,
        roleScope: roleDef.scope,
        permissions: roleDef.permissions,
        tenantId: resolved.sessionTenantId,
        tenantSlug: resolved.sessionTenantSlug,
      };
      req.serverTimings = { ...(req.serverTimings ?? {}), auth: performance.now() - authStart };

      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Middleware granular por módulo y acción (`read` | `write`) para rutas `/api/admin/*`.
 */
export function requireAdminPermission(module: AdminModuleKey, action: 'read' | 'write' = 'read') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const admin = req.adminUser;
    if (!admin) {
      next(new AppError(401, 'ADMIN_UNAUTHORIZED', 'Sesión administrativa requerida.'));
      return;
    }

    if (!hasModulePermission(admin.role, admin.permissions, module, action)) {
      next(
        new AppError(
          403,
          'PERMISSION_DENIED',
          `Tu rol (${admin.role}) no tiene permiso de ${action === 'write' ? 'escritura' : 'lectura'} para el módulo ${module}.`
        )
      );
      return;
    }

    next();
  };
}
