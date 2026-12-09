import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middlewares/errorHandler.js';

function notImplementedCart(req: Request, res: Response, action: string): void {
  if (!req.tenantId) {
    throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
  }

  res.status(501).json({
    error: {
      code: 'NOT_IMPLEMENTED',
      message: `Endpoint de carrito (${action}) pendiente para Fase 2`,
    },
  });
}

export function getCart(req: Request, res: Response, next: NextFunction): void {
  try {
    notImplementedCart(req, res, 'GET /api/cart');
  } catch (error) {
    next(error);
  }
}

export function getMiniCart(req: Request, res: Response, next: NextFunction): void {
  try {
    notImplementedCart(req, res, 'GET /api/cart/minicart');
  } catch (error) {
    next(error);
  }
}

export function addItem(req: Request, res: Response, next: NextFunction): void {
  try {
    notImplementedCart(req, res, 'POST /api/cart/add');
  } catch (error) {
    next(error);
  }
}

export function updateItem(req: Request, res: Response, next: NextFunction): void {
  try {
    notImplementedCart(req, res, 'PATCH /api/cart/update');
  } catch (error) {
    next(error);
  }
}

export function applyCoupon(req: Request, res: Response, next: NextFunction): void {
  try {
    notImplementedCart(req, res, 'POST /api/cart/coupon');
  } catch (error) {
    next(error);
  }
}
