import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  FEEDBACK_CATEGORY_LABELS,
  type BugContextArea,
  type FeedbackCategory,
  type FeedbackType,
} from '@shared/types/feedback';
import { apiFetch } from '../../core/apiClient';

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
  brandPrimary?: string;
}

const FEEDBACK_AREAS: FeedbackCategory[] = [
  'sitio_web',
  'tienda',
  'soporte',
  'venta',
  'devolucion',
  'otro',
];

const BUG_CHIPS: Array<{ id: BugContextArea; label: string }> = [
  { id: 'catalogo_producto', label: 'Producto' },
  { id: 'carrito_checkout', label: 'Carrito / Pago' },
  { id: 'busqueda_filtros', label: 'Búsqueda' },
  { id: 'cuenta_pedidos', label: 'Cuenta' },
  { id: 'otro', label: 'Otro' },
];

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB

function detectInitialBugArea(): BugContextArea {
  if (typeof window === 'undefined') return 'catalogo_producto';
  const path = window.location.pathname.toLowerCase();
  const search = window.location.search.toLowerCase();
  if (path.startsWith('/cart') || path.startsWith('/checkout')) return 'carrito_checkout';
  if (path.startsWith('/p/')) return 'catalogo_producto';
  if (search.includes('q=') || search.includes('category=') || search.includes('attr_')) {
    return 'busqueda_filtros';
  }
  if (path.includes('order') || path.includes('account')) return 'cuenta_pedidos';
  return 'catalogo_producto';
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FeedbackModal({
  open,
  onClose,
  brandPrimary = '#111827',
}: FeedbackModalProps) {
  const [mode, setMode] = useState<FeedbackType>('feedback');

  // Modo Opinión / Sugerencia
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [category, setCategory] = useState<FeedbackCategory>('sitio_web');
  const [comment, setComment] = useState('');

  // Modo Reportar un error (una sola vista compacta)
  const [bugArea, setBugArea] = useState<BugContextArea>(() => detectInitialBugArea());
  const [actualResult, setActualResult] = useState('');
  const [showExtraDetails, setShowExtraDetails] = useState(false);
  const [stepsToReproduce, setStepsToReproduce] = useState('');
  const [expectedResult, setExpectedResult] = useState('');

  // Común: contacto + adjunto + estado envío
  const [contactInfo, setContactInfo] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTicketId, setCreatedTicketId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setBugArea(detectInitialBugArea());
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const attachFile = (incoming: File | null | undefined) => {
    if (!incoming) return;
    setError(null);
    if (incoming.size > MAX_BYTES) {
      setError('El archivo supera el máximo permitido de 25 MB.');
      return;
    }
    const isValidMime =
      incoming.type.startsWith('image/') ||
      incoming.type === 'video/mp4' ||
      incoming.type === 'video/webm' ||
      incoming.type === 'video/quicktime';
    const isValidExt = /\.(jpe?g|png|webp|gif|mp4|webm|mov)$/i.test(incoming.name);
    if (!isValidMime && !isValidExt) {
      setError(
        'Formato no soportado. Sube una imagen (JPG, PNG, WebP) o un video corto (MP4, MOV, WebM).'
      );
      return;
    }
    setFile(incoming);
  };

  // Soporte global de pegar capturas (Ctrl+V / Cmd+V) en modo Reportar error
  useEffect(() => {
    if (!open || mode !== 'bug' || createdTicketId) return;
    const handleWindowPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.kind === 'file' && (item.type.startsWith('image/') || item.type.startsWith('video/'))) {
          const pasted = item.getAsFile();
          if (pasted) {
            e.preventDefault();
            attachFile(pasted);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [open, mode, createdTicketId]);

  const handlePasteZone = (e: ReactClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file') {
        const pasted = item.getAsFile();
        if (pasted) {
          e.preventDefault();
          attachFile(pasted);
          return;
        }
      }
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) attachFile(dropped);
  };

  const resetAll = () => {
    setMode('feedback');
    setRating(5);
    setCategory('sitio_web');
    setComment('');
    setBugArea(detectInitialBugArea());
    setActualResult('');
    setShowExtraDetails(false);
    setStepsToReproduce('');
    setExpectedResult('');
    setContactInfo('');
    setFile(null);
    setError(null);
    setCreatedTicketId(null);
  };

  const handleClose = () => {
    onClose();
    if (createdTicketId) {
      window.setTimeout(resetAll, 200);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validación sin fricción: permite enviar si hay texto O si adjuntó imagen/video
    if (mode === 'bug' && !actualResult.trim() && !file) {
      setError('Cuéntanos brevemente qué problema tuviste o adjunta una captura/video.');
      return;
    }
    if (mode === 'feedback' && !comment.trim() && rating <= 0) {
      setError('Agrega una calificación o un comentario.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('type', mode);
      formData.append('category', mode === 'bug' ? 'error_sistema' : category);

      if (mode === 'feedback') {
        formData.append('rating', String(rating));
        formData.append('message', comment.trim());
      } else {
        formData.append('bugArea', bugArea);
        if (actualResult.trim()) {
          formData.append('actualResult', actualResult.trim());
          formData.append('message', actualResult.trim());
        }
        if (stepsToReproduce.trim()) formData.append('stepsToReproduce', stepsToReproduce.trim());
        if (expectedResult.trim()) formData.append('expectedResult', expectedResult.trim());
      }

      if (contactInfo.trim()) formData.append('contactInfo', contactInfo.trim());
      if (file) formData.append('attachment', file, file.name || 'evidencia.png');

      // Contexto técnico automático
      formData.append('pageUrl', window.location.href);
      formData.append('userAgent', navigator.userAgent);
      formData.append('viewport', `${window.innerWidth}x${window.innerHeight}`);

      const res = await apiFetch<{ id: string }>('/feedback', {
        method: 'POST',
        body: formData,
      });

      setCreatedTicketId(res.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo enviar tu reporte. Intenta de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  const isVideoFile =
    file !== null && (file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
      onClick={handleClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4 dark:border-white/10">
          <div>
            <h2
              id="feedback-modal-title"
              className="text-base font-bold text-neutral-900 dark:text-neutral-100"
            >
              {createdTicketId ? 'Reporte recibido' : 'Tu opinión nos ayuda a mejorar'}
            </h2>
            {!createdTicketId && (
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Comparte una sugerencia o repórtanos cualquier problema técnico.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            ✕
          </button>
        </div>

        {createdTicketId ? (
          <div className="space-y-4 px-6 py-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <svg
                className="h-6 w-6"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <div className="space-y-1">
              <p className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                ¡Gracias! Tu {mode === 'bug' ? 'reporte' : 'comentario'}{' '}
                <span className="font-mono text-blue-600 dark:text-blue-400">
                  #{createdTicketId}
                </span>{' '}
                fue registrado
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Nuestro equipo revisará tu mensaje lo antes posible.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={handleClose}
                style={{ backgroundColor: brandPrimary }}
                className="rounded-full px-6 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
              >
                Volver a la tienda
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
            {/* Selector de modo */}
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setMode('feedback');
                  setError(null);
                }}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  mode === 'feedback'
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-900 dark:text-white'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                Opinión / Sugerencia
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('bug');
                  setError(null);
                }}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  mode === 'bug'
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-900 dark:text-white'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                Reportar un error (Ticket)
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            {mode === 'feedback' ? (
              /* MODO 1: Opinión / Sugerencia */
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    ¿Cómo calificarías tu experiencia?
                  </label>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= (hoverRating || rating);
                      return (
                        <button
                          key={star}
                          type="button"
                          onMouseEnter={() => setHoverRating(star)}
                          onMouseLeave={() => setHoverRating(0)}
                          onClick={() => setRating(star)}
                          aria-label={`${star} estrellas`}
                          className={`text-2xl transition ${
                            active
                              ? 'text-amber-400'
                              : 'text-neutral-300 dark:text-neutral-600'
                          }`}
                        >
                          ★
                        </button>
                      );
                    })}
                    <span className="ml-2 text-xs text-neutral-500 dark:text-neutral-400">
                      {rating} / 5
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Área
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {FEEDBACK_AREAS.map((areaKey) => {
                      const selected = category === areaKey;
                      return (
                        <button
                          key={areaKey}
                          type="button"
                          onClick={() => setCategory(areaKey)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                            selected
                              ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                              : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-500 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300'
                          }`}
                        >
                          {FEEDBACK_CATEGORY_LABELS[areaKey]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Cuéntanos tu opinión o sugerencia
                  </label>
                  <textarea
                    rows={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="¿Qué te gustó o qué podríamos mejorar?"
                    className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                    Correo o WhatsApp (opcional, por si deseas seguimiento)
                  </label>
                  <input
                    type="text"
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="tu@correo.com o 33 1234 5678"
                    className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/10"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    style={{ backgroundColor: brandPrimary }}
                    className="rounded-full px-5 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                  >
                    {submitting ? 'Enviando...' : 'Enviar opinión'}
                  </button>
                </div>
              </div>
            ) : (
              /* MODO 2: Reportar un error — una sola vista compacta sin fricción */
              <div className="space-y-3.5" onPaste={handlePasteZone}>
                {/* Área en 1 clic */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Área
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {BUG_CHIPS.map((chip) => {
                      const selected = bugArea === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setBugArea(chip.id)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                            selected
                              ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                              : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-500 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300'
                          }`}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Un solo campo principal */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    ¿Qué problema tuviste?
                  </label>
                  <textarea
                    rows={3}
                    value={actualResult}
                    onChange={(e) => {
                      setActualResult(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Cuéntanos brevemente qué estabas haciendo y qué error viste..."
                    className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                  />

                  <button
                    type="button"
                    onClick={() => setShowExtraDetails((v) => !v)}
                    className="mt-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {showExtraDetails
                      ? '− Ocultar detalles adicionales'
                      : '+ Agregar más detalle (opcional)'}
                  </button>
                </div>

                {/* Detalles extra opcionales colapsados por defecto */}
                {showExtraDetails && (
                  <div className="grid gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 dark:border-white/10 dark:bg-neutral-800/40">
                    <div>
                      <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        ¿Qué estabas intentando hacer?
                      </label>
                      <textarea
                        rows={2}
                        value={stepsToReproduce}
                        onChange={(e) => setStepsToReproduce(e.target.value)}
                        placeholder="Ej. Elegí color negro, talla M y presioné Agregar al carrito"
                        className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        ¿Qué esperabas que pasara?
                      </label>
                      <textarea
                        rows={2}
                        value={expectedResult}
                        onChange={(e) => setExpectedResult(e.target.value)}
                        placeholder="Ej. Que se agregara al carrito y mostrara el total"
                        className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-100"
                      />
                    </div>
                  </div>
                )}

                {/* Evidencia (Imagen o Video corto) */}
                <div>
                  {previewUrl && file ? (
                    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 dark:border-white/10 dark:bg-neutral-800">
                      {isVideoFile ? (
                        <video
                          src={previewUrl}
                          controls
                          playsInline
                          className="max-h-44 w-full bg-black object-contain"
                        />
                      ) : (
                        <img
                          src={previewUrl}
                          alt="Vista previa de evidencia"
                          className="max-h-44 w-full object-contain"
                        />
                      )}
                      <div className="flex items-center justify-between gap-2 border-t border-neutral-200 bg-white px-3 py-1.5 text-xs dark:border-white/10 dark:bg-neutral-900">
                        <span className="truncate text-neutral-700 dark:text-neutral-300">
                          {file.name || 'evidencia'}{' '}
                          <span className="text-neutral-400">({formatFileSize(file.size)})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setFile(null)}
                          aria-label="Quitar archivo"
                          className="inline-flex h-6 w-6 flex-none items-center justify-center rounded-full text-neutral-500 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-4 text-center transition ${
                        dragging
                          ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/20'
                          : 'border-neutral-300 bg-neutral-50/60 hover:border-neutral-400 dark:border-white/15 dark:bg-neutral-800/40 dark:hover:border-white/30'
                      }`}
                    >
                      <p className="text-xs font-medium text-neutral-700 dark:text-neutral-200">
                        Sube una captura o graba/sube un video corto (MP4, MOV, WebM · máx. 25 MB) o
                        pega con{' '}
                        <kbd className="rounded border border-neutral-300 bg-white px-1.5 py-0.5 font-mono text-[10px] dark:border-white/20 dark:bg-neutral-900">
                          Ctrl+V
                        </kbd>
                      </p>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,video/mp4,video/webm,video/quicktime"
                        onChange={(e) => attachFile(e.target.files?.[0])}
                        className="hidden"
                      />
                    </div>
                  )}
                </div>

                {/* Contacto opcional */}
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                    Tu correo o WhatsApp (opcional, para avisarte cuando se resuelva)
                  </label>
                  <input
                    type="text"
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="tu@correo.com o 33 1234 5678"
                    className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                  />
                </div>

                {/* Botón directo */}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/10"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    style={{ backgroundColor: brandPrimary }}
                    className="rounded-full px-5 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                  >
                    {submitting ? 'Enviando...' : 'Enviar reporte'}
                  </button>
                </div>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

export default FeedbackModal;
