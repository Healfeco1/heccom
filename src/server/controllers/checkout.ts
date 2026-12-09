import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middlewares/errorHandler.js';

/**
 * POST /api/checkout/place-order — Equivalente SFRA CheckoutServices-PlaceOrder.
 */
export function placeOrder(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    res.status(501).json({
      error: {
        code: 'NOT_IMPLEMENTED',
        message: 'Endpoint Checkout place-order pendiente para Fase 2',
      },
    });
  } catch (error) {
    next(error);
  }
}
