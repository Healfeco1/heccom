import type { Request, Response } from 'express';

export function getSettings(req: Request, res: Response): void {
  res.json({
    tenant: req.tenant ?? null,
    settings: req.tenantSettings ?? null,
  });
}
