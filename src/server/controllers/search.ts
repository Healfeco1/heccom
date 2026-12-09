import type { NextFunction, Request, Response } from 'express';
import { searchEngine } from '../engines/searchEngine.js';
import { AppError } from '../middlewares/errorHandler.js';
import {
  firstString,
  parseOptionalInt,
  parseSearchFilters,
  parseSort,
} from './queryParsers.js';

function extractSearchParams(req: Request) {
  if (!req.tenantId || !req.tenantSettings) {
    throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
  }

  return {
    tenantId: req.tenantId,
    plpPageSize: req.tenantSettings.plp_page_size,
    currency: req.tenantSettings.currency,
    locale: req.tenantSettings.locale,
    query: firstString(req.query.q),
    page: parseOptionalInt(req.query.page),
    pageSize: parseOptionalInt(req.query.pageSize),
    sort: parseSort(req.query.sort),
    filters: parseSearchFilters(req.query),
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

    const query = firstString(req.query.q) ?? '';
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
