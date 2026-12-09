import type { NextFunction, Request, Response } from 'express';
import { productEngine } from '../engines/productEngine.js';
import { recommendationEngine } from '../engines/recommendationEngine.js';
import { AppError } from '../middlewares/errorHandler.js';
import { firstString, parseAttributeSelection } from './queryParsers.js';

function requireTenant(req: Request) {
  if (!req.tenantId || !req.tenantSettings) {
    throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
  }
  return {
    tenantId: req.tenantId,
    ctx: { currency: req.tenantSettings.currency, locale: req.tenantSettings.locale },
  };
}

/**
 * GET /api/product/:slug — Equivalente SFRA Product-Show.
 * Acepta `?attr_color=negro&attr_talla=m` para preseleccionar una variante.
 */
export async function show(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { tenantId, ctx } = requireTenant(req);
    const slug = String(req.params.slug ?? '').toLowerCase();

    const product = await productEngine.getProductBySlug(
      tenantId,
      slug,
      parseAttributeSelection(req.query),
      ctx
    );
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'El producto no existe o no está disponible');
    }

    res.json({ product });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/product/variation — Equivalente SFRA Product-Variation.
 * Parámetros: `slug` (master), `attr_<nombre>=<valor>` y `changed=<nombre>` (atributo que cambió).
 */
export async function variation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { tenantId, ctx } = requireTenant(req);
    const slug = (firstString(req.query.slug) ?? firstString(req.query.pid) ?? '').toLowerCase();
    if (!slug) {
      throw new AppError(400, 'SLUG_REQUIRED', 'Falta el parámetro "slug" del producto');
    }

    const changed = firstString(req.query.changed)?.toLowerCase();
    const product = await productEngine.resolveVariation(
      tenantId,
      slug,
      parseAttributeSelection(req.query),
      changed,
      ctx
    );
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'El producto no existe o no está disponible');
    }

    res.json({ product });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/product/:slug/recommendations — Recomendaciones estilo Einstein.
 */
export async function recommendations(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, ctx } = requireTenant(req);
    const slug = String(req.params.slug ?? '').toLowerCase();

    const data = await recommendationEngine.getForProductSlug(tenantId, slug, ctx);
    if (!data) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'El producto no existe o no está disponible');
    }

    res.json(data);
  } catch (error) {
    next(error);
  }
}
