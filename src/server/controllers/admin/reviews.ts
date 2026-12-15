import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdminClient } from '../../db/supabaseClient.js';
import { invalidateReviewsCache } from '../../db/reviewRepository.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { recordSecurityAudit } from '../../security/authSecurity.js';
import { assertValidUuid } from '../../utils/uuid.js';

const VALID_STATUSES = new Set(['published', 'hidden', 'pending']);

function requireReviewsModerationRole(req: Request): void {
  const role = req.adminUser?.role;
  if (role !== 'super_admin' && role !== 'store_admin' && role !== 'support') {
    throw new AppError(
      403,
      'REVIEWS_MODERATION_FORBIDDEN',
      'No tienes permisos para moderar opiniones.'
    );
  }
}

/**
 * GET /api/admin/reviews?status=&rating=&q=
 */
export async function listAdminReviews(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    }
    requireReviewsModerationRole(req);

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
    }

    const status =
      typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const ratingParam =
      typeof req.query.rating === 'string' ? Number.parseInt(req.query.rating.trim(), 10) : NaN;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let query = supabase
      .from('reviews')
      .select(
        'id, tenant_id, order_id, product_id, customer_id, author_name, rating, title, comment, helpful_count, helpful_yes, is_verified_purchase, status, created_at, updated_at, products(name, sku), orders(order_number)'
      )
      .eq('tenant_id', req.tenantId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (status && status !== 'all' && VALID_STATUSES.has(status)) {
      query = query.eq('status', status);
    }
    if (Number.isFinite(ratingParam) && ratingParam >= 1 && ratingParam <= 5) {
      query = query.eq('rating', ratingParam);
    }

    const { data, error } = await query;
    if (error) {
      throw new AppError(
        500,
        'ADMIN_REVIEWS_LOAD_FAILED',
        'No se pudieron cargar las opiniones',
        error.message
      );
    }

    type RawRow = Record<string, unknown> & {
      products?: { name?: string; sku?: string } | Array<{ name?: string; sku?: string }> | null;
      orders?: { order_number?: string } | Array<{ order_number?: string }> | null;
    };

    let rows = ((data ?? []) as RawRow[]).map((row) => {
      const prod = Array.isArray(row.products) ? row.products[0] : row.products;
      const ord = Array.isArray(row.orders) ? row.orders[0] : row.orders;
      return {
        id: String(row.id),
        tenant_id: String(row.tenant_id),
        order_id: row.order_id ? String(row.order_id) : null,
        order_number: ord?.order_number ?? null,
        product_id: row.product_id ? String(row.product_id) : null,
        product_name: prod?.name ?? null,
        product_sku: prod?.sku ?? null,
        author_name: String(row.author_name ?? ''),
        rating: Number(row.rating ?? 5),
        title: String(row.title ?? ''),
        comment: String(row.comment ?? ''),
        helpful_count: Number(row.helpful_count ?? row.helpful_yes ?? 0),
        is_verified_purchase: row.is_verified_purchase !== false,
        status: String(row.status ?? 'published'),
        created_at: String(row.created_at),
      };
    });

    if (q) {
      rows = rows.filter((r) => {
        const hay = `${r.author_name} ${r.title} ${r.comment} ${r.product_name ?? ''} ${r.order_number ?? ''}`.toLowerCase();
        return hay.includes(q);
      });
    }

    res.json({ reviews: rows, total: rows.length });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/admin/reviews/:id — Publica u oculta una opinión.
 */
export async function updateAdminReviewStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    }
    requireReviewsModerationRole(req);

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
    }

    const reviewId = assertValidUuid(req.params.id, 'opinión');
    const nextStatus =
      typeof req.body?.status === 'string' ? req.body.status.trim().toLowerCase() : '';

    if (!VALID_STATUSES.has(nextStatus)) {
      throw new AppError(
        400,
        'INVALID_REVIEW_STATUS',
        'El estatus debe ser published, hidden o pending'
      );
    }

    const { data: updated, error } = await supabase
      .from('reviews')
      .update({ status: nextStatus })
      .eq('tenant_id', req.tenantId)
      .eq('id', reviewId)
      .select('id, status, product_id, author_name, rating, title')
      .maybeSingle<Record<string, unknown>>();

    if (error) {
      throw new AppError(
        500,
        'ADMIN_REVIEW_UPDATE_FAILED',
        'No se pudo actualizar la opinión',
        error.message
      );
    }
    if (!updated) {
      throw new AppError(404, 'REVIEW_NOT_FOUND', 'Opinión no encontrada en esta tienda');
    }

    await recordSecurityAudit({
      req,
      tenantId: req.tenantId,
      userId: req.adminUser?.userId,
      userEmail: req.adminUser?.email,
      userRole: req.adminUser?.role,
      scope: 'bm',
      action: 'bm.review.moderated',
      targetId: reviewId,
      details: { status: nextStatus },
    });

    invalidateReviewsCache(req.tenantId);

    res.json({ review: updated });
  } catch (error) {
    next(error);
  }
}
