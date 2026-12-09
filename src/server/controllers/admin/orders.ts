import type { Request, Response } from 'express';

export function listOrders(_req: Request, res: Response): void {
  res.status(501).json({
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'Módulo admin/orders pendiente para Fase 2',
    },
  });
}
