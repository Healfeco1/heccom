import type { NextFunction, Request, Response } from 'express';
import type { SearchSortOption } from '../../../shared/types/index.js';
import { searchEngine } from '../../engines/searchEngine.js';
import { AppError } from '../../middlewares/errorHandler.js';

/**
 * GET /api/admin/products — Reutiliza `searchEngine` con `context: 'admin'`.
 */
export async function listProducts(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId || !req.tenantSettings) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    const page =
      typeof req.query.page === 'string'
        ? Number.parseInt(req.query.page, 10) || 1
        : 1;
    const pageSize =
      typeof req.query.pageSize === 'string'
        ? Number.parseInt(req.query.pageSize, 10) || undefined
        : undefined;

    const result = await searchEngine.searchProducts({
      tenantId: req.tenantId,
      context: 'admin',
      plpPageSize: req.tenantSettings.plp_page_size,
      currency: req.tenantSettings.currency,
      locale: req.tenantSettings.locale,
      query: typeof req.query.q === 'string' ? req.query.q : undefined,
      page,
      pageSize,
      sort: (typeof req.query.sort === 'string'
        ? req.query.sort
        : undefined) as SearchSortOption | undefined,
    });

    res.json(result);
  } catch (error) {
    next(error);
  }
}
