import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middlewares/errorHandler.js';

/**
 * GET /api/product/:slug — Equivalente SFRA Product-Show.
 */
export async function show(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    res.status(501).json({
      error: {
        code: 'NOT_IMPLEMENTED',
        message: `Endpoint Product-Show (${req.params.slug}) pendiente para Fase 2`,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/product/variation — Equivalente SFRA Product-Variation.
 */
export async function variation(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    res.status(501).json({
      error: {
        code: 'NOT_IMPLEMENTED',
        message: 'Endpoint Product-Variation pendiente para Fase 2',
      },
    });
  } catch (error) {
    next(error);
  }
}
