import { useEffect, useState } from 'react';
import type { Review, ReviewsResponse } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { loadVotedHelpfulIds, markVotedHelpful } from './reviewHelpers';

interface ReviewsSectionProps {
  productId?: string;
  productSlug?: string;
  title?: string;
  /** Datos precargados desde PDP para evitar una segunda petición HTTP. */
  initialData?: ReviewsResponse | null;
}

const REVIEWS_PER_SLIDE = 3;

function Stars({ rating }: { rating: number }) {
  const rounded = Math.round(rating);
  return (
    <span className="inline-flex text-amber-400" aria-label={`${rating} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span
          key={star}
          className={star <= rounded ? 'text-amber-400' : 'text-neutral-300 dark:text-neutral-700'}
        >
          ★
        </span>
      ))}
    </span>
  );
}

function formatReviewDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-MX', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function ReviewsSection({
  productId,
  productSlug,
  title = 'Opiniones de clientes',
  initialData,
}: ReviewsSectionProps) {
  const [data, setData] = useState<ReviewsResponse | null>(initialData ?? null);
  const [loading, setLoading] = useState(initialData === undefined);
  const [slidePage, setSlidePage] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [votedIds, setVotedIds] = useState<Set<string>>(() => loadVotedHelpfulIds());

  useEffect(() => {
    if (initialData !== undefined) {
      setData(initialData);
      setLoading(false);
      setSlidePage(0);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setSlidePage(0);

    apiFetch<ReviewsResponse>('/reviews', {
      params: { productId, productSlug },
      signal: controller.signal,
    })
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!isAbortError(err)) setLoading(false);
      });

    return () => controller.abort();
  }, [productId, productSlug, initialData]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const handleHelpful = async (reviewId: string) => {
    if (votedIds.has(reviewId)) return;
    setVotedIds(markVotedHelpful(reviewId));

    try {
      const { review: updated } = await apiFetch<{ review: Review }>(
        `/reviews/${encodeURIComponent(reviewId)}/helpful`,
        {
          method: 'POST',
        }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              reviews: prev.reviews.map((r) => (r.id === updated.id ? updated : r)),
            }
          : prev
      );
    } catch {
      // Ignorar fallo transitorio
    }
  };

  if (loading && !data) {
    return null;
  }

  if (!data || data.reviews.length === 0 || data.summary.totalReviews === 0) return null;

  const { summary, reviews } = data;
  const totalSlides = Math.max(1, Math.ceil(reviews.length / REVIEWS_PER_SLIDE));
  const visibleReviews = reviews.slice(
    slidePage * REVIEWS_PER_SLIDE,
    slidePage * REVIEWS_PER_SLIDE + REVIEWS_PER_SLIDE
  );

  return (
    <section
      className="space-y-6 border-t border-neutral-200 pt-8 dark:border-neutral-800"
      aria-label={title}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{title}</h2>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="self-start text-sm font-semibold text-neutral-900 underline hover:opacity-80 dark:text-neutral-100 sm:self-auto"
        >
          Ver todas las opiniones ({summary.totalReviews})
        </button>
      </div>

      {/* Resumen + barras de distribución 5 a 1 estrellas */}
      <div className="grid gap-6 rounded-2xl border border-neutral-200 bg-neutral-50 p-5 dark:border-neutral-800 dark:bg-neutral-900 md:grid-cols-[200px_1fr]">
        <div className="flex flex-col items-center justify-center text-center">
          <p className="text-4xl font-bold text-neutral-900 dark:text-neutral-100">
            {summary.averageRating.toFixed(1)}
          </p>
          <div className="mt-1 text-lg">
            <Stars rating={summary.averageRating} />
          </div>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            Basado en {summary.totalReviews} {summary.totalReviews === 1 ? 'opinión' : 'opiniones'}
          </p>
        </div>

        <div className="space-y-1.5">
          {summary.distribution.map((row) => (
            <div key={row.rating} className="flex items-center gap-3 text-xs">
              <span className="w-12 font-medium text-neutral-700 dark:text-neutral-300">
                {row.rating} ★
              </span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                <div
                  className="h-full rounded-full bg-amber-400"
                  style={{ width: `${row.percentage}%` }}
                />
              </div>
              <span className="w-10 text-right text-neutral-500 dark:text-neutral-400">
                {row.count}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Carrusel paginado de reseñas */}
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          {visibleReviews.map((review) => (
            <article
              key={review.id}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <Stars rating={review.rating} />
                  <span className="text-xs text-neutral-400">
                    {formatReviewDate(review.created_at)}
                  </span>
                </div>
                {review.title && (
                  <h3 className="mt-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    {review.title}
                  </h3>
                )}
                <p className="mt-1 line-clamp-4 text-sm text-neutral-600 dark:text-neutral-400">
                  {review.comment}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-neutral-100 pt-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="truncate font-medium text-neutral-800 dark:text-neutral-200">
                    {review.author_name}
                  </span>
                  {review.is_verified_purchase && (
                    <span className="flex-none rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      ✓ Verificada
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={votedIds.has(review.id)}
                  onClick={() => void handleHelpful(review.id)}
                  className="min-h-[36px] flex-none rounded-lg border border-neutral-200 px-3 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-default disabled:opacity-60 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/10"
                >
                  Útil ({review.helpful_count ?? review.helpful_yes ?? 0})
                </button>
              </div>
            </article>
          ))}
        </div>

        {totalSlides > 1 && (
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={slidePage <= 0}
              onClick={() => setSlidePage((p) => Math.max(0, p - 1))}
              className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-900"
            >
              &lt; Anterior
            </button>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              {slidePage + 1} / {totalSlides}
            </span>
            <button
              type="button"
              disabled={slidePage >= totalSlides - 1}
              onClick={() => setSlidePage((p) => Math.min(totalSlides - 1, p + 1))}
              className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-900"
            >
              Siguiente &gt;
            </button>
          </div>
        )}
      </div>

      {/* Modal con listado completo y votación útil */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Todas las opiniones"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4 dark:border-neutral-800">
              <div>
                <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">{title}</h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {summary.averageRating.toFixed(1)} ★ · {summary.totalReviews} opiniones
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md px-2.5 py-1 text-sm text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
              >
                Cerrar
              </button>
            </div>

            <div className="flex-1 divide-y divide-neutral-100 overflow-y-auto px-5 py-2 dark:divide-neutral-800">
              {reviews.map((review) => {
                const alreadyVoted = votedIds.has(review.id);
                return (
                  <article key={review.id} className="space-y-2 py-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Stars rating={review.rating} />
                        <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                          {review.author_name}
                        </span>
                        {review.is_verified_purchase && (
                          <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                            ✓ Compra verificada
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-neutral-400">
                        {formatReviewDate(review.created_at)}
                      </span>
                    </div>

                    {review.title && (
                      <h4 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        {review.title}
                      </h4>
                    )}
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">
                      {review.comment}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-neutral-500 dark:text-neutral-400">
                      <button
                        type="button"
                        disabled={alreadyVoted}
                        onClick={() => void handleHelpful(review.id)}
                        className={`rounded-full border px-2.5 py-0.5 font-medium transition ${
                          alreadyVoted
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'border-neutral-300 text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800'
                        }`}
                      >
                        {alreadyVoted ? '✓ Útil' : 'Útil'} ({review.helpful_count ?? review.helpful_yes ?? 0})
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default ReviewsSection;
