import type { Review, ReviewSummary, ReviewsResponse } from '../../shared/types/index.js';
import { isMockDataMode } from './runtimeMode.js';
import { getSeedTenantById } from './seedData.js';
import { getSupabaseAdminClient } from './supabaseClient.js';
import { AppError } from '../middlewares/errorHandler.js';

function computeSummary(reviews: Review[]): ReviewSummary {
  const totalReviews = reviews.length;
  const counts = new Map<number, number>([
    [5, 0],
    [4, 0],
    [3, 0],
    [2, 0],
    [1, 0],
  ]);

  let sum = 0;
  for (const review of reviews) {
    const rating = Math.min(5, Math.max(1, Math.round(review.rating)));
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
  productId?: string | null
): Promise<ReviewsResponse> {
  let rows: Review[] = [];

  if (isMockDataMode()) {
    const seed = getSeedTenantById(tenantId);
    const all = seed?.reviews ?? [];
    if (productId) {
      const productOnly = all.filter((r) => r.product_id === productId);
      // Si el producto aún no tiene reseñas propias, combinar con reseñas generales de la tienda
      rows = productOnly.length > 0 ? productOnly : all.filter((r) => r.product_id === null);
    } else {
      rows = all;
    }
    rows = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  } else {
    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
    }

    let query = supabase
      .from('reviews')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });

    if (productId) {
      query = query.eq('product_id', productId);
    }

    const { data, error } = await query;
    if (error) {
      throw new AppError(500, 'REVIEWS_LOAD_FAILED', 'No se pudieron cargar las opiniones', error.message);
    }

    rows = (data ?? []) as Review[];

    if (productId && rows.length === 0) {
      const { data: storeReviews } = await supabase
        .from('reviews')
        .select('*')
        .eq('tenant_id', tenantId)
        .is('product_id', null)
        .order('created_at', { ascending: false });
      rows = (storeReviews ?? []) as Review[];
    }
  }

  return {
    summary: computeSummary(rows),
    reviews: rows,
  };
}

export async function voteReviewHelpful(
  tenantId: string,
  reviewId: string,
  vote: 'yes' | 'no'
): Promise<Review> {
  if (isMockDataMode()) {
    const seed = getSeedTenantById(tenantId);
    const review = seed?.reviews.find((r) => r.id === reviewId);
    if (!review) {
      throw new AppError(404, 'REVIEW_NOT_FOUND', 'La reseña no existe');
    }
    if (vote === 'yes') review.helpful_yes += 1;
    else review.helpful_no += 1;
    return { ...review };
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
  }

  const { data: existing, error: findErr } = await supabase
    .from('reviews')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('id', reviewId)
    .maybeSingle();

  if (findErr || !existing) {
    throw new AppError(404, 'REVIEW_NOT_FOUND', 'La reseña no existe');
  }

  const column = vote === 'yes' ? 'helpful_yes' : 'helpful_no';
  const nextCount = Number(existing[column] ?? 0) + 1;

  const { data: updated, error: updateErr } = await supabase
    .from('reviews')
    .update({ [column]: nextCount })
    .eq('tenant_id', tenantId)
    .eq('id', reviewId)
    .select('*')
    .single();

  if (updateErr || !updated) {
    throw new AppError(500, 'REVIEW_VOTE_FAILED', 'No se pudo registrar tu voto', updateErr?.message);
  }

  return updated as Review;
}
