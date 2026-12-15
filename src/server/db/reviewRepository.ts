import type {
  Review,
  ReviewInviteItem,
  ReviewInviteResponse,
  ReviewStatus,
  ReviewSummary,
  ReviewsResponse,
} from '../../shared/types/index.js';
import { getSupabaseAdminClient } from './supabaseClient.js';
import { AppError } from '../middlewares/errorHandler.js';

const REVIEWS_CACHE_TTL_MS = 30_000;
const reviewsCache = new Map<string, { data: ReviewsResponse; expiresAt: number }>();

export function invalidateReviewsCache(tenantId: string | undefined | null): void {
  if (!tenantId) return;
  const prefix = `${tenantId}|`;
  for (const key of reviewsCache.keys()) {
    if (key.startsWith(prefix)) reviewsCache.delete(key);
  }
}

function mapReviewRow(row: Record<string, unknown>, productName?: string | null): Review {
  const helpfulCount = Number(row.helpful_count ?? row.helpful_yes ?? 0);
  return {
    id: String(row.id),
    tenant_id: String(row.tenant_id),
    order_id: row.order_id ? String(row.order_id) : null,
    product_id: row.product_id ? String(row.product_id) : null,
    customer_id: row.customer_id ? String(row.customer_id) : null,
    author_name: String(row.author_name ?? 'Cliente verificado'),
    rating: Math.min(5, Math.max(1, Number(row.rating ?? 5))),
    title: String(row.title ?? ''),
    comment: String(row.comment ?? ''),
    helpful_count: helpfulCount,
    helpful_yes: helpfulCount,
    helpful_no: Number(row.helpful_no ?? 0),
    is_verified_purchase: row.is_verified_purchase !== false,
    status: (row.status as ReviewStatus) || 'published',
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
    product_name: productName ?? null,
  };
}

function computeSummary(ratings: number[]): ReviewSummary {
  const totalReviews = ratings.length;
  const counts = new Map<number, number>([
    [5, 0],
    [4, 0],
    [3, 0],
    [2, 0],
    [1, 0],
  ]);

  let sum = 0;
  for (const r of ratings) {
    const rating = Math.min(5, Math.max(1, Math.round(r)));
    counts.set(rating, (counts.get(rating) ?? 0) + 1);
    sum += rating;
  }

  const averageRating = totalReviews > 0 ? Number((sum / totalReviews).toFixed(1)) : 0;
  const distribution = [5, 4, 3, 2, 1].map((rating) => {
    const count = counts.get(rating) ?? 0;
    return {
      rating,
      count,
      percentage: totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0,
    };
  });

  return { averageRating, totalReviews, distribution };
}

export async function listReviews(
  tenantId: string,
  opts?: { productId?: string | null; page?: number; limit?: number }
): Promise<ReviewsResponse> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
  }

  const productId = opts?.productId || null;
  const page = Math.max(1, Number(opts?.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(opts?.limit ?? 20) || 20));
  const cacheKey = `${tenantId}|${productId ?? 'all'}|${page}|${limit}`;
  const cached = reviewsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  // 1. Resumen (ratings de todas las reseñas publicadas que cumplen el filtro)
  let summaryQuery = supabase
    .from('reviews')
    .select('rating')
    .eq('tenant_id', tenantId)
    .eq('status', 'published');

  if (productId) {
    summaryQuery = summaryQuery.eq('product_id', productId);
  }

  // 2. Página solicitada de reseñas publicadas
  let listQuery = supabase
    .from('reviews')
    .select(
      'id, tenant_id, order_id, product_id, customer_id, author_name, rating, title, comment, helpful_count, helpful_yes, helpful_no, is_verified_purchase, status, created_at, updated_at'
    )
    .eq('tenant_id', tenantId)
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .range(from, to);

  if (productId) {
    listQuery = listQuery.eq('product_id', productId);
  }

  const [summaryRes, listRes] = await Promise.all([summaryQuery, listQuery]);

  if (summaryRes.error) {
    throw new AppError(
      500,
      'REVIEWS_LOAD_FAILED',
      'No se pudieron cargar las opiniones',
      summaryRes.error.message
    );
  }
  if (listRes.error) {
    throw new AppError(
      500,
      'REVIEWS_LOAD_FAILED',
      'No se pudieron cargar las opiniones',
      listRes.error.message
    );
  }

  const allRatings = ((summaryRes.data ?? []) as Array<{ rating: number }>).map((r) =>
    Number(r.rating)
  );
  const total = allRatings.length;
  const reviews = ((listRes.data ?? []) as Array<Record<string, unknown>>).map((row) =>
    mapReviewRow(row)
  );

  const result: ReviewsResponse = {
    summary: computeSummary(allRatings),
    reviews,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
  reviewsCache.set(cacheKey, { data: result, expiresAt: Date.now() + REVIEWS_CACHE_TTL_MS });
  return result;
}

export async function voteReviewHelpful(tenantId: string, reviewId: string): Promise<Review> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
  }

  const { data: existing, error: findErr } = await supabase
    .from('reviews')
    .select('id, helpful_count, helpful_yes, status')
    .eq('tenant_id', tenantId)
    .eq('id', reviewId)
    .eq('status', 'published')
    .maybeSingle<Record<string, unknown>>();

  if (findErr || !existing) {
    throw new AppError(404, 'REVIEW_NOT_FOUND', 'La reseña no existe o no está publicada');
  }

  const nextCount = Number(existing.helpful_count ?? existing.helpful_yes ?? 0) + 1;

  const { data: updated, error: updateErr } = await supabase
    .from('reviews')
    .update({ helpful_count: nextCount, helpful_yes: nextCount })
    .eq('tenant_id', tenantId)
    .eq('id', reviewId)
    .select('*')
    .single<Record<string, unknown>>();

  if (updateErr || !updated) {
    throw new AppError(
      500,
      'REVIEW_VOTE_FAILED',
      'No se pudo registrar tu voto útil',
      updateErr?.message
    );
  }

  invalidateReviewsCache(tenantId);
  return mapReviewRow(updated);
}

export async function getReviewInviteByToken(
  tenantId: string,
  tenantInfo: { slug: string; name: string; logoUrl?: string | null },
  token: string
): Promise<ReviewInviteResponse> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
  }

  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new AppError(400, 'REVIEW_TOKEN_REQUIRED', 'Enlace de opinión inválido');
  }

  const { data: orderRow, error: orderErr } = await supabase
    .from('orders')
    .select('id, order_number, customer_name, customer_id, status, created_at')
    .eq('tenant_id', tenantId)
    .eq('review_token', cleanToken)
    .maybeSingle<Record<string, unknown>>();

  if (orderErr) {
    throw new AppError(500, 'ORDER_LOOKUP_FAILED', 'Error al validar el enlace', orderErr.message);
  }
  if (!orderRow) {
    throw new AppError(
      404,
      'REVIEW_INVITE_NOT_FOUND',
      'Este enlace de opinión no es válido o no pertenece a esta tienda.'
    );
  }
  if (String(orderRow.status) !== 'delivered') {
    throw new AppError(
      400,
      'ORDER_NOT_DELIVERED',
      'Solo se pueden calificar pedidos que ya fueron entregados.'
    );
  }

  const orderId = String(orderRow.id);

  const [itemsRes, existingReviewsRes] = await Promise.all([
    supabase
      .from('order_items')
      .select('product_id, sku, product_name, quantity')
      .eq('tenant_id', tenantId)
      .eq('order_id', orderId)
      .order('created_at', { ascending: true }),
    supabase
      .from('reviews')
      .select('product_id')
      .eq('tenant_id', tenantId)
      .eq('order_id', orderId),
  ]);

  const reviewedProductIds = new Set<string>();
  let storeAlreadyReviewed = false;
  for (const r of (existingReviewsRes.data ?? []) as Array<{ product_id: string | null }>) {
    if (r.product_id) reviewedProductIds.add(String(r.product_id));
    else storeAlreadyReviewed = true;
  }

  const uniqueItemsMap = new Map<string, ReviewInviteItem>();
  for (const it of (itemsRes.data ?? []) as Array<{
    product_id: string | null;
    sku: string;
    product_name: string;
    quantity: number;
  }>) {
    if (!it.product_id) continue;
    const pid = String(it.product_id);
    const existing = uniqueItemsMap.get(pid);
    if (existing) {
      existing.quantity += Number(it.quantity || 0);
    } else {
      uniqueItemsMap.set(pid, {
        productId: pid,
        sku: String(it.sku ?? ''),
        productName: String(it.product_name ?? 'Producto'),
        quantity: Number(it.quantity || 1),
        alreadyReviewed: reviewedProductIds.has(pid),
      });
    }
  }

  return {
    order: {
      id: orderId,
      orderNumber: String(orderRow.order_number),
      customerName: String(orderRow.customer_name || 'Cliente'),
      createdAt: String(orderRow.created_at),
    },
    tenant: tenantInfo,
    items: Array.from(uniqueItemsMap.values()),
    storeAlreadyReviewed,
  };
}

export interface SubmitReviewInvitePayload {
  authorName?: string;
  productReviews?: Array<{
    productId: string;
    rating: number;
    title: string;
    comment: string;
  }>;
  storeReview?: {
    rating: number;
    title: string;
    comment: string;
  } | null;
}

export async function submitReviewInviteByToken(
  tenantId: string,
  token: string,
  payload: SubmitReviewInvitePayload
): Promise<{ created: Review[]; skippedDuplicates: number }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
  }

  const cleanToken = token.trim();
  const { data: orderRow, error: orderErr } = await supabase
    .from('orders')
    .select('id, order_number, customer_name, customer_id, status')
    .eq('tenant_id', tenantId)
    .eq('review_token', cleanToken)
    .maybeSingle<Record<string, unknown>>();

  if (orderErr || !orderRow) {
    throw new AppError(404, 'REVIEW_INVITE_NOT_FOUND', 'Enlace de opinión no válido.');
  }
  if (String(orderRow.status) !== 'delivered') {
    throw new AppError(
      400,
      'ORDER_NOT_DELIVERED',
      'Solo se pueden calificar pedidos entregados.'
    );
  }

  const orderId = String(orderRow.id);
  const customerId = orderRow.customer_id ? String(orderRow.customer_id) : null;
  const authorName =
    (payload.authorName?.trim() || String(orderRow.customer_name || 'Cliente verificado')).slice(
      0,
      80
    );

  const [itemsRes, existingReviewsRes] = await Promise.all([
    supabase
      .from('order_items')
      .select('product_id')
      .eq('tenant_id', tenantId)
      .eq('order_id', orderId),
    supabase
      .from('reviews')
      .select('product_id')
      .eq('tenant_id', tenantId)
      .eq('order_id', orderId),
  ]);

  const validProductIds = new Set(
    ((itemsRes.data ?? []) as Array<{ product_id: string | null }>)
      .map((i) => (i.product_id ? String(i.product_id) : null))
      .filter((x): x is string => Boolean(x))
  );

  const alreadyReviewedProducts = new Set<string>();
  let storeAlreadyReviewed = false;
  for (const r of (existingReviewsRes.data ?? []) as Array<{ product_id: string | null }>) {
    if (r.product_id) alreadyReviewedProducts.add(String(r.product_id));
    else storeAlreadyReviewed = true;
  }

  const rowsToInsert: Array<Record<string, unknown>> = [];
  let skippedDuplicates = 0;

  for (const pr of payload.productReviews ?? []) {
    const pid = String(pr.productId ?? '').trim();
    if (!pid || !validProductIds.has(pid)) {
      throw new AppError(
        400,
        'INVALID_ORDER_PRODUCT',
        'Uno de los productos seleccionados no pertenece a esta orden.'
      );
    }
    if (alreadyReviewedProducts.has(pid)) {
      skippedDuplicates += 1;
      continue;
    }
    const rating = Math.round(Number(pr.rating));
    const title = String(pr.title ?? '').trim().slice(0, 120);
    const comment = String(pr.comment ?? '').trim().slice(0, 1500);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new AppError(400, 'INVALID_RATING', 'La calificación debe estar entre 1 y 5 estrellas.');
    }
    if (!title || !comment) {
      throw new AppError(400, 'REVIEW_FIELDS_REQUIRED', 'Ingresa un título y comentario.');
    }
    alreadyReviewedProducts.add(pid);
    rowsToInsert.push({
      tenant_id: tenantId,
      order_id: orderId,
      product_id: pid,
      customer_id: customerId,
      author_name: authorName,
      rating,
      title,
      comment,
      helpful_count: 0,
      helpful_yes: 0,
      helpful_no: 0,
      is_verified_purchase: true,
      status: 'published',
    });
  }

  if (payload.storeReview) {
    if (storeAlreadyReviewed) {
      skippedDuplicates += 1;
    } else {
      const rating = Math.round(Number(payload.storeReview.rating));
      const title = String(payload.storeReview.title ?? '').trim().slice(0, 120);
      const comment = String(payload.storeReview.comment ?? '').trim().slice(0, 1500);
      if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
        throw new AppError(400, 'INVALID_RATING', 'La calificación general debe estar entre 1 y 5.');
      }
      if (!title || !comment) {
        throw new AppError(
          400,
          'REVIEW_FIELDS_REQUIRED',
          'Ingresa título y comentario para tu opinión general.'
        );
      }
      rowsToInsert.push({
        tenant_id: tenantId,
        order_id: orderId,
        product_id: null,
        customer_id: customerId,
        author_name: authorName,
        rating,
        title,
        comment,
        helpful_count: 0,
        helpful_yes: 0,
        helpful_no: 0,
        is_verified_purchase: true,
        status: 'published',
      });
    }
  }

  if (rowsToInsert.length === 0) {
    if (skippedDuplicates > 0) {
      throw new AppError(
        409,
        'ALREADY_REVIEWED',
        'Ya enviaste tu opinión para los artículos seleccionados de este pedido.'
      );
    }
    throw new AppError(
      400,
      'EMPTY_REVIEW_SUBMISSION',
      'Agrega al menos una calificación de producto o de la tienda.'
    );
  }

  const { data: inserted, error: insertErr } = await supabase
    .from('reviews')
    .insert(rowsToInsert)
    .select('*');

  if (insertErr) {
    if (insertErr.code === '23505') {
      throw new AppError(
        409,
        'ALREADY_REVIEWED',
        'Ya existe una opinión registrada para este pedido y producto.'
      );
    }
    throw new AppError(
      500,
      'REVIEW_CREATE_FAILED',
      'No se pudo guardar tu opinión',
      insertErr.message
    );
  }

  invalidateReviewsCache(tenantId);
  return {
    created: ((inserted ?? []) as Array<Record<string, unknown>>).map((row) => mapReviewRow(row)),
    skippedDuplicates,
  };
}
