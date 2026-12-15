import type { NextFunction, Request, Response } from 'express';
import {
  getReviewInviteByToken,
  listReviews,
  submitReviewInviteByToken,
  voteReviewHelpful,
} from '../db/reviewRepository.js';
import { loadCatalogIndex } from '../engines/productEngine.js';
import { AppError } from '../middlewares/errorHandler.js';
import { assertValidUuid, isValidUuid } from '../utils/uuid.js';
import { firstString } from './queryParsers.js';

/**
 * GET /api/reviews?productId=&productSlug=&page=1&limit=3
 * Devuelve summary + lista paginada de reseñas publicadas del tenant activo.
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
    if (productId && !isValidUuid(productId)) {
      throw new AppError(400, 'INVALID_ID', 'El identificador de producto no es válido.');
    }
    const productSlug = firstString(req.query.productSlug)?.trim().toLowerCase();
    const page = Number.parseInt(firstString(req.query.page) ?? '1', 10) || 1;
    const limit = Number.parseInt(firstString(req.query.limit) ?? '20', 10) || 20;

    if (!productId && productSlug) {
      const index = await loadCatalogIndex(req.tenantId);
      const found = index.bySlug.get(productSlug);
      if (found) {
        productId = found.masterId ?? found.id;
      }
    }

    const data = await listReviews(req.tenantId, { productId, page, limit });
    res.json(data);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/reviews/:id/helpful — Incrementa helpful_count en +1 para reseñas publicadas del tenant.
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

    const reviewId = assertValidUuid(req.params.id, 'opinión');

    const review = await voteReviewHelpful(req.tenantId, reviewId);
    res.json({ review });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/reviews/invite/:token — Valida el token mágico de una orden entregada.
 */
export async function getReviewInvite(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId || !req.tenant) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    const token = String(req.params.token ?? '').trim();
    const data = await getReviewInviteByToken(
      req.tenantId,
      {
        slug: req.tenant.slug,
        name: req.tenant.name,
        logoUrl: req.tenantSettings?.branding?.logoPath ?? null,
      },
      token
    );
    res.json(data);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/reviews/invite/:token — Envía reseñas verificadas de productos y/o tienda para esa orden.
 */
export async function submitReviewInvite(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    const token = String(req.params.token ?? '').trim();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await submitReviewInviteByToken(req.tenantId, token, {
      authorName: typeof body.authorName === 'string' ? body.authorName : undefined,
      productReviews: Array.isArray(body.productReviews)
        ? (body.productReviews as Array<{
            productId: string;
            rating: number;
            title: string;
            comment: string;
          }>)
        : undefined,
      storeReview:
        body.storeReview && typeof body.storeReview === 'object'
          ? (body.storeReview as { rating: number; title: string; comment: string })
          : null,
    });

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}
