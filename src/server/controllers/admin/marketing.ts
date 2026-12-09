import type { Request, Response } from 'express';

export function listMarketing(_req: Request, res: Response): void {
  res.status(501).json({
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'Módulo admin/marketing pendiente para Fase 2',
    },
  });
}
