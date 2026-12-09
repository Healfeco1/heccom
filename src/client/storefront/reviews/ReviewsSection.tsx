import { useEffect, useState } from 'react';
import type { Review, ReviewsResponse } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';

interface ReviewsSectionProps {
  productId?: string;
  productSlug?: string;
  title?: string;
}

const REVIEWS_PER_SLIDE = 3;

function Stars({ rating }: { rating: number }) {
  const rounded = Math.round(rating);
  return (
    <span className="inline-flex text-amber-400" aria-label={`${rating} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span key={star} className={star <= rounded ? 'text-amber-400' : 'text-gray-300'}>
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
}: ReviewsSectionProps) {
  const [data, setData] = useState<ReviewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [slidePage, setSlidePage] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [votedIds, setVotedIds] = useState<Record<string, 'yes' | 'no'>>({});

  useEffect(() => {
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
  }, [productId, productSlug]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const handleVote = async (reviewId: string, vote: 'yes' | 'no') => {
    if (votedIds[reviewId]) return;
    setVotedIds((prev) => ({ ...prev, [reviewId]: vote }));

    try {
      const { review: updated } = await apiFetch<{ review: Review }>(
        `/reviews/${encodeURIComponent(reviewId)}/helpful`,
        {
          method: 'POST',
          body: JSON.stringify({ vote }),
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
      setVotedIds((prev) => {
        const copy = { ...prev };
        delete copy[reviewId];
        return copy;
      });
    }
  };

  if (loading && !data) {
    return (
      <section className="border-t border-gray-200 pt-8">
        <div className="h-32 animate-pulse rounded-2xl bg-gray-100" />
      </section>
    );
  }

  if (!data || data.reviews.length === 0) return null;

  const { summary, reviews } = data;
  const totalSlides = Math.max(1, Math.ceil(reviews.length / REVIEWS_PER_SLIDE));
  const visibleReviews = reviews.slice(
    slidePage * REVIEWS_PER_SLIDE,
    slidePage * REVIEWS_PER_SLIDE + REVIEWS_PER_SLIDE
  );

  return (
    <section className="space-y-6 border-t border-gray-200 pt-8" aria-label={title}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-bold text-gray-900">{title}</h2>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="self-start text-sm font-semibold text-gray-900 underline hover:opacity-80 sm:self-auto"
        >
          Ver todas las opiniones ({summary.totalReviews})
        </button>
      </div>

      {/* Resumen + barras de distribución 5 a 1 estrellas */}
      <div className="grid gap-6 rounded-2xl border border-gray-200 bg-gray-50 p-5 md:grid-cols-[200px_1fr]">
        <div className="flex flex-col items-center justify-center text-center">
          <p className="text-4xl font-bold text-gray-900">{summary.averageRating.toFixed(1)}</p>
          <div className="mt-1 text-lg">
            <Stars rating={summary.averageRating} />
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Basado en {summary.totalReviews} {summary.totalReviews === 1 ? 'opinión' : 'opiniones'}
          </p>
        </div>

        <div className="space-y-1.5">
          {summary.distribution.map((row) => (
            <div key={row.rating} className="flex items-center gap-3 text-xs">
              <span className="w-12 font-medium text-gray-700">{row.rating} ★</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-200">
                <div
                  className="h-full rounded-full bg-amber-400"
                  style={{ width: `${row.percentage}%` }}
                />
              </div>
              <span className="w-10 text-right text-gray-500">{row.count}</span>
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
              className="flex flex-col justify-between rounded-2xl border border-gray-200 bg-white p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <Stars rating={review.rating} />
                  <span className="text-xs text-gray-400">
                    {formatReviewDate(review.created_at)}
                  </span>
                </div>
                {review.title && (
                  <h3 className="mt-2 text-sm font-semibold text-gray-900">{review.title}</h3>
                )}
                <p className="mt-1 line-clamp-4 text-sm text-gray-600">{review.comment}</p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3 text-xs text-gray-500">
                <span className="font-medium text-gray-800">{review.author_name}</span>
                <span>Útil ({review.helpful_yes})</span>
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
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
            >
              &lt; Anterior
            </button>
            <span className="text-xs text-gray-500">
              {slidePage + 1} / {totalSlides}
            </span>
            <button
              type="button"
              disabled={slidePage >= totalSlides - 1}
              onClick={() => setSlidePage((p) => Math.min(totalSlides - 1, p + 1))}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h3 className="text-lg font-bold text-gray-900">{title}</h3>
                <p className="text-xs text-gray-500">
                  {summary.averageRating.toFixed(1)} ★ · {summary.totalReviews} opiniones
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md px-2.5 py-1 text-sm text-gray-500 hover:bg-gray-100"
              >
                Cerrar
              </button>
            </div>

            <div className="flex-1 divide-y divide-gray-100 overflow-y-auto px-5 py-2">
              {reviews.map((review) => {
                const userVote = votedIds[review.id];
                return (
                  <article key={review.id} className="space-y-2 py-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Stars rating={review.rating} />
                        <span className="text-sm font-semibold text-gray-900">
                          {review.author_name}
                        </span>
                      </div>
                      <span className="text-xs text-gray-400">
                        {formatReviewDate(review.created_at)}
                      </span>
                    </div>

                    {review.title && (
                      <h4 className="text-sm font-semibold text-gray-900">{review.title}</h4>
                    )}
                    <p className="text-sm text-gray-600">{review.comment}</p>

                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-gray-500">
                      <span>¿Fue útil esta reseña?</span>
                      <button
                        type="button"
                        disabled={Boolean(userVote)}
                        onClick={() => handleVote(review.id, 'yes')}
                        className={`rounded-full border px-2.5 py-0.5 font-medium transition ${
                          userVote === 'yes'
                            ? 'border-green-600 bg-green-50 text-green-700'
                            : 'border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50'
                        }`}
                      >
                        Sí ({review.helpful_yes})
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(userVote)}
                        onClick={() => handleVote(review.id, 'no')}
                        className={`rounded-full border px-2.5 py-0.5 font-medium transition ${
                          userVote === 'no'
                            ? 'border-red-600 bg-red-50 text-red-700'
                            : 'border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50'
                        }`}
                      >
                        No ({review.helpful_no})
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
