import type { NextFunction, Request, Response } from 'express';
import type { SearchSortOption } from '../../shared/types/index.js';
import { searchEngine } from '../engines/searchEngine.js';
import { AppError } from '../middlewares/errorHandler.js';

function parseOptionalInt(raw: unknown): number | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function extractSearchParams(req: Request) {
  if (!req.tenantId || !req.tenantSettings) {
    throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
  }

  return {
    tenantId: req.tenantId,
    plpPageSize: req.tenantSettings.plp_page_size,
    currency: req.tenantSettings.currency,
    locale: req.tenantSettings.locale,
    query: typeof req.query.q === 'string' ? req.query.q : undefined,
    page: parseOptionalInt(req.query.page),
    pageSize: parseOptionalInt(req.query.pageSize),
    sort: (typeof req.query.sort === 'string'
      ? req.query.sort
      : undefined) as SearchSortOption | undefined,
    filters: {
      categorySlug:
        typeof req.query.category === 'string' ? req.query.category : undefined,
      brand: typeof req.query.brand === 'string' ? req.query.brand : undefined,
    },
  };
}

/**
 * GET /api/search/show — Equivalente SFRA Search-Show (datos completos de PLP).
 */
export async function show(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const base = extractSearchParams(req);
    const result = await searchEngine.searchProducts({
      ...base,
      context: 'plp',
    });

    res.json({
      tenant: req.tenant
        ? {
            id: req.tenant.id,
            slug: req.tenant.slug,
            name: req.tenant.name,
          }
        : null,
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/search/grid — Equivalente SFRA Search-UpdateGrid (solo grid y paginación).
 */
export async function grid(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const base = extractSearchParams(req);
    const result = await searchEngine.searchProducts({
      ...base,
      context: 'plp',
    });

    res.json({
      items: result.items,
      pagination: result.pagination,
      sort: result.sort,
      appliedFilters: result.appliedFilters,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/search/suggestions — Equivalente SFRA SearchServices-GetSuggestions.
 */
export async function suggestions(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId || !req.tenantSettings) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = parseOptionalInt(req.query.limit);

    const result = await searchEngine.getSearchSuggestions({
      tenantId: req.tenantId,
      plpPageSize: req.tenantSettings.plp_page_size,
      currency: req.tenantSettings.currency,
      locale: req.tenantSettings.locale,
      query,
      limit,
    });

    res.json(result);
  } catch (error) {
    next(error);
  }
}
