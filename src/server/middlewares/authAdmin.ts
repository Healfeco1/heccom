import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../../shared/types/customer.js';
import { resolveSessionDb, revokeSessionDb } from '../db/customerRepository.js';
import {
  BM_COOKIE_NAME,
  clearSessionCookie,
  DISABLED_ACCOUNT_MESSAGE,
  extractBmToken,
  formatLockoutMessage,
  revokeSessionToken,
} from '../security/authSecurity.js';
import { AppError } from './errorHandler.js';

export type AdminAllowedRole = 'store_admin' | 'super_admin';

export interface AdminUserContext {
  userId: string;
  email: string;
  name: string;
  role: AdminAllowedRole;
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
 * Valida la sesión BM en `public.customer_sessions` (Supabase) sin estado en memoria.
 */
export function authAdmin(allowedRoles: AdminAllowedRole[] = ['store_admin', 'super_admin']) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.tenantId || !req.tenant) {
        throw new AppError(400, 'TENANT_REQUIRED', 'No se pudo determinar la tienda activa');
      }

      const token = extractBmToken(req);
      const resolved = await resolveSessionDb(req.tenantId, req.tenant.slug, token, 'bm');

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
      if (currentRole !== 'store_admin' && currentRole !== 'super_admin') {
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

      req.adminUser = {
        userId: userRecord.id,
        email: userRecord.email,
        name: userRecord.name,
        role: currentRole,
        tenantId: resolved.sessionTenantId,
        tenantSlug: resolved.sessionTenantSlug,
      };

      next();
    } catch (error) {
      next(error);
    }
  };
}
