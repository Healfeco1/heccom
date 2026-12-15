import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ReviewInviteResponse } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';

interface DraftReview {
  rating: number;
  title: string;
  comment: string;
  enabled: boolean;
}

function StarPicker({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (rating: number) => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} estrella${star === 1 ? '' : 's'}`}
          onClick={() => onChange(star)}
          className={`text-2xl leading-none transition hover:scale-110 ${
            star <= value ? 'text-amber-400' : 'text-neutral-300 dark:text-neutral-700'
          }`}
        >
          ★
        </button>
      ))}
      <span className="ml-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
        {value} / 5
      </span>
    </div>
  );
}

export function ReviewInvitePage() {
  const { token } = useParams<{ token: string }>();

  const [invite, setInvite] = useState<ReviewInviteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [authorName, setAuthorName] = useState('');
  const [productDrafts, setProductDrafts] = useState<Record<string, DraftReview>>({});
  const [storeDraft, setStoreDraft] = useState<DraftReview>({
    rating: 5,
    title: '',
    comment: '',
    enabled: false,
  });

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedCount, setSubmittedCount] = useState<number | null>(null);

  useEffect(() => {
    if (!token) {
      setLoadError('Enlace de opinión inválido.');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);

    apiFetch<ReviewInviteResponse>(`/reviews/invite/${encodeURIComponent(token)}`, {
      signal: controller.signal,
    })
      .then((res) => {
        setInvite(res);
        setAuthorName(res.order.customerName || '');
        const drafts: Record<string, DraftReview> = {};
        for (const item of res.items) {
          drafts[item.productId] = {
            rating: 5,
            title: '',
            comment: '',
            enabled: !item.alreadyReviewed,
          };
        }
        setProductDrafts(drafts);
        setStoreDraft({
          rating: 5,
          title: '',
          comment: '',
          enabled: res.items.every((i) => i.alreadyReviewed) && !res.storeAlreadyReviewed,
        });
        setLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setLoadError(err instanceof Error ? err.message : 'No pudimos validar tu enlace de opinión.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [token]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !invite) return;

    setSubmitError(null);

    const productReviews = invite.items
      .filter((item) => !item.alreadyReviewed)
      .map((item) => ({ item, draft: productDrafts[item.productId] }))
      .filter(({ draft }) => draft && draft.enabled && (draft.title.trim() || draft.comment.trim()))
      .map(({ item, draft }) => ({
        productId: item.productId,
        rating: draft.rating,
        title: draft.title.trim() || `Excelente ${item.productName}`,
        comment: draft.comment.trim(),
      }));

    for (const pr of productReviews) {
      if (!pr.comment) {
        setSubmitError('Escribe un breve comentario en los productos que deseas calificar.');
        return;
      }
    }

    const includeStore =
      !invite.storeAlreadyReviewed &&
      storeDraft.enabled &&
      (storeDraft.title.trim().length > 0 || storeDraft.comment.trim().length > 0);

    if (includeStore && !storeDraft.comment.trim()) {
      setSubmitError('Escribe un comentario para tu opinión general de la tienda.');
      return;
    }

    if (productReviews.length === 0 && !includeStore) {
      setSubmitError('Califica y escribe al menos un comentario antes de enviar.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ created: unknown[] }>(
        `/reviews/invite/${encodeURIComponent(token)}`,
        {
          method: 'POST',
          body: JSON.stringify({
            authorName: authorName.trim() || undefined,
            productReviews,
            storeReview: includeStore
              ? {
                  rating: storeDraft.rating,
                  title: storeDraft.title.trim() || 'Muy buena atención y entrega',
                  comment: storeDraft.comment.trim(),
                }
              : null,
          }),
        }
      );
      setSubmittedCount(res.created.length);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'No se pudo enviar tu opinión.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="h-52 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-900" />
      </div>
    );
  }

  if (loadError || !invite) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-neutral-900">
          <h1 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
            Enlace no disponible
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            {loadError || 'Este enlace de opinión no es válido o ya expiró.'}
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex rounded-full bg-neutral-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900"
          >
            Ir a la tienda
          </Link>
        </div>
      </div>
    );
  }

  const allAlreadyReviewed =
    invite.items.every((i) => i.alreadyReviewed) && invite.storeAlreadyReviewed;

  if (submittedCount !== null || allAlreadyReviewed) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <div className="rounded-2xl border border-emerald-200 bg-white p-7 shadow-xs dark:border-emerald-500/20 dark:bg-neutral-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-xl text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
            ✓
          </div>
          <h1 className="mt-4 text-xl font-bold text-neutral-900 dark:text-neutral-100">
            ¡Gracias por tu opinión!
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            {submittedCount !== null
              ? `Registramos ${submittedCount} opinión(es) verificada(s) para tu pedido #${invite.order.orderNumber} en ${invite.tenant.name}.`
              : `Ya calificaste tu pedido #${invite.order.orderNumber} en ${invite.tenant.name}.`}
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex rounded-full bg-neutral-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900"
          >
            Volver a {invite.tenant.name}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <div className="mb-6 text-center">
        <span className="inline-flex rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          Compra verificada · Pedido #{invite.order.orderNumber}
        </span>
        <h1 className="mt-3 text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          ¿Qué te pareció tu compra en {invite.tenant.name}?
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Tu opinión ayuda a otros clientes y nos ayuda a mejorar.
        </p>
      </div>

      {submitError && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Nombre visible */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Tu nombre (como aparecerá en la opinión)
            <input
              type="text"
              maxLength={80}
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Ej. Sofía R."
              className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
            />
          </label>
        </div>

        {/* Productos entregados */}
        {invite.items.map((item) => {
          const draft = productDrafts[item.productId];
          if (!draft) return null;

          if (item.alreadyReviewed) {
            return (
              <div
                key={item.productId}
                className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-950/30 dark:text-emerald-300"
              >
                ✓ Ya calificaste <strong>{item.productName}</strong>.
              </div>
            );
          }

          return (
            <div
              key={item.productId}
              className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                    {item.productName}
                  </h2>
                  <p className="font-mono text-[11px] text-neutral-500">
                    {item.sku} · Cantidad: {item.quantity}
                  </p>
                </div>
              </div>

              <StarPicker
                value={draft.rating}
                label={`Calificación para ${item.productName}`}
                onChange={(rating) =>
                  setProductDrafts((prev) => ({
                    ...prev,
                    [item.productId]: { ...draft, rating, enabled: true },
                  }))
                }
              />

              <input
                type="text"
                maxLength={120}
                value={draft.title}
                onChange={(e) =>
                  setProductDrafts((prev) => ({
                    ...prev,
                    [item.productId]: { ...draft, title: e.target.value, enabled: true },
                  }))
                }
                placeholder="Título breve (ej. Excelente calidad)"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
              />

              <textarea
                rows={3}
                maxLength={1500}
                value={draft.comment}
                onChange={(e) =>
                  setProductDrafts((prev) => ({
                    ...prev,
                    [item.productId]: { ...draft, comment: e.target.value, enabled: true },
                  }))
                }
                placeholder="Cuéntanos qué te gustó o qué mejorarías de este producto..."
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
              />
            </div>
          );
        })}

        {/* Opinión general de la tienda / entrega (opcional) */}
        {!invite.storeAlreadyReviewed && (
          <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                  Atención y entrega de {invite.tenant.name} (opcional)
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Califica tu experiencia general comprando en nuestra tienda.
                </p>
              </div>
              <input
                type="checkbox"
                checked={storeDraft.enabled}
                onChange={(e) => setStoreDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
                aria-label="Incluir opinión general de la tienda"
              />
            </div>

            {storeDraft.enabled && (
              <div className="space-y-3 pt-1">
                <StarPicker
                  value={storeDraft.rating}
                  label="Calificación general de la tienda"
                  onChange={(rating) => setStoreDraft((prev) => ({ ...prev, rating }))}
                />
                <input
                  type="text"
                  maxLength={120}
                  value={storeDraft.title}
                  onChange={(e) => setStoreDraft((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Título (ej. Entrega súper rápida)"
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                />
                <textarea
                  rows={3}
                  maxLength={1500}
                  value={storeDraft.comment}
                  onChange={(e) => setStoreDraft((prev) => ({ ...prev, comment: e.target.value }))}
                  placeholder="¿Cómo fue la atención, empaque y tiempo de entrega?"
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                />
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-full bg-neutral-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {submitting ? 'Enviando opinión...' : 'Enviar opinión'}
        </button>
      </form>
    </div>
  );
}

export default ReviewInvitePage;
