import type { NextFunction, Request, Response } from 'express';
import type { TenantRole } from '../../shared/types/index.js';
import { isMockDataMode } from '../db/runtimeMode.js';
import { AppError } from './errorHandler.js';

export interface AdminUserContext {
  userId: string;
  email?: string;
  role: TenantRole;
  tenantId: string;
}

declare global {
  namespace Express {
    interface Request {
      adminUser?: AdminUserContext;
    }
  }
}

/**
 * Middleware skeleton para proteger las rutas del Business Manager Lite (`/api/admin/*`).
 * En fases posteriores validará el JWT de Supabase Auth y la membresía en `tenant_users`.
 */
export function authAdmin(allowedRoles: TenantRole[] = ['owner', 'staff']) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.tenantId) {
        throw new AppError(400, 'TENANT_REQUIRED', 'No se pudo determinar el tenant');
      }

      // En modo mock local (nunca producción) permitimos probar el Business Manager Lite sin JWT
      if (isMockDataMode()) {
        req.adminUser = {
          userId: 'dev-owner',
          email: 'owner@localhost',
          role: 'owner',
          tenantId: req.tenantId,
        };
        next();
        return;
      }

      const authHeader = req.header('authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new AppError(
          401,
          'ADMIN_UNAUTHORIZED',
          'Se requiere token de autenticación para acceder al Business Manager'
        );
      }

      // TODO (Fase 2): Validar JWT con Supabase Auth y consultar `tenant_users`
      // verificando que `role` pertenezca a `allowedRoles` y `tenant_id === req.tenantId`.
      void allowedRoles;
      throw new AppError(
        501,
        'ADMIN_AUTH_NOT_IMPLEMENTED',
        'La verificación de sesión administrativa se implementará en la siguiente fase'
      );
    } catch (error) {
      next(error);
    }
  };
}
