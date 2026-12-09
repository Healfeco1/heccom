import type { NextFunction, Request, Response } from 'express';
import { listReviews, voteReviewHelpful } from '../db/reviewRepository.js';
import { loadCatalogIndex } from '../engines/productEngine.js';
import { AppError } from '../middlewares/errorHandler.js';
import { firstString } from './queryParsers.js';

/**
 * GET /api/reviews — Opiniones de tienda o de un producto (?productId= o ?productSlug=).
 */
export async function getReviews(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    let productId = firstString(req.query.productId)?.trim() || null;
    const productSlug = firstString(req.query.productSlug)?.trim().toLowerCase();

    if (!productId && productSlug) {
      const index = await loadCatalogIndex(req.tenantId);
      const found = index.bySlug.get(productSlug);
      if (found) {
        productId = found.masterId ?? found.id;
      }
    }

    const data = await listReviews(req.tenantId, productId);
    res.json(data);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/reviews/:id/helpful — Registra voto útil (`{ vote: 'yes' | 'no' }`).
 */
export async function voteHelpful(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    const reviewId = String(req.params.id ?? '').trim();
    const vote = req.body?.vote === 'no' ? 'no' : 'yes';
    if (!reviewId) {
      throw new AppError(400, 'REVIEW_ID_REQUIRED', 'Falta el identificador de la reseña');
    }

    const review = await voteReviewHelpful(req.tenantId, reviewId, vote);
    res.json({ review });
  } catch (error) {
    next(error);
  }
}
