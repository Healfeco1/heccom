import { useEffect, useMemo, useState } from 'react';
import { getDisImageUrl } from '@shared/helpers/disImageHelper';
import { MediaBrowserPanel, type MediaFileItem } from '../content/MediaBrowserPanel';

export interface ProductMediaItem {
  id?: string;
  path: string;
  alt: string;
  title: string;
  colorFilter: string;
}

export interface VariantScopeOption {
  value: string;
  label: string;
  group: 'color' | 'size';
}

interface ImageManagerModalProps {
  open: boolean;
  productName: string;
  variantScopes: VariantScopeOption[];
  initialScope?: string;
  initialMedia: ProductMediaItem[];
  initialVideoPath: string;
  onClose: () => void;
  onApply: (media: ProductMediaItem[], videoPath: string) => void;
}

export function ImageManagerModal({
  open,
  productName,
  variantScopes,
  initialScope = '',
  initialMedia,
  initialVideoPath,
  onClose,
  onApply,
}: ImageManagerModalProps) {
  const [media, setMedia] = useState<ProductMediaItem[]>(initialMedia);
  const [videoPath, setVideoPath] = useState(initialVideoPath);
  const [selectedScope, setSelectedScope] = useState<string>(initialScope);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setMedia(initialMedia.map((m) => ({ ...m })));
      setVideoPath(initialVideoPath);
      setSelectedScope(initialScope);
      setSelectedIndex(initialMedia.length > 0 ? 0 : null);
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
    return undefined;
  }, [open, initialMedia, initialVideoPath, initialScope]);

  const colorScopes = useMemo(
    () => variantScopes.filter((s) => s.group === 'color'),
    [variantScopes]
  );
  const sizeScopes = useMemo(
    () => variantScopes.filter((s) => s.group === 'size'),
    [variantScopes]
  );

  const scopeItems = useMemo(() => {
    return media
      .map((item, globalIndex) => ({ item, globalIndex }))
      .filter(({ item }) =>
        selectedScope === ''
          ? true
          : item.colorFilter.trim().toLowerCase() === selectedScope.trim().toLowerCase()
      );
  }, [media, selectedScope]);

  const activeItem =
    selectedIndex !== null && media[selectedIndex] ? media[selectedIndex] : null;

  if (!open) return null;

  const handlePickFromBrowser = (file: MediaFileItem) => {
    if (file.kind === 'video') {
      setVideoPath(file.publicUrl);
      return;
    }
    const newItem: ProductMediaItem = {
      path: file.publicUrl,
      alt: productName || file.name,
      title: '',
      colorFilter: selectedScope,
    };
    setMedia((prev) => {
      const next = [...prev, newItem];
      setSelectedIndex(next.length - 1);
      return next;
    });
  };

  const moveItem = (globalIndex: number, delta: -1 | 1) => {
    const target = globalIndex + delta;
    if (target < 0 || target >= media.length) return;
    setMedia((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(globalIndex, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
    setSelectedIndex(target);
  };

  const removeItem = (globalIndex: number) => {
    setMedia((prev) => prev.filter((_, i) => i !== globalIndex));
    setSelectedIndex(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Image Manager"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="flex h-[82vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl dark:border-white/15 dark:bg-neutral-900">
        {/* Header del modal */}
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5 dark:border-white/10">
          <div>
            <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
              Image Manager — {productName || 'Producto'}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Modelo de imagen única con DIS auto-resize (`thumb`, `plp`, `pdp`).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-white/10"
          >
            ✕
          </button>
        </div>

        {/* Cuerpo en 3 paneles */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-neutral-200 overflow-hidden dark:divide-white/10 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Panel izquierdo: Alcance / Variantes (color, sabor, talla o presentación) */}
          <div className="overflow-y-auto bg-neutral-50/70 p-3 dark:bg-neutral-950/50 lg:col-span-2">
            <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Alcance / Variante
            </p>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setSelectedScope('')}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                  selectedScope === ''
                    ? 'bg-blue-600 text-white'
                    : 'text-neutral-700 hover:bg-neutral-200/60 dark:text-neutral-300 dark:hover:bg-white/10'
                }`}
              >
                <span>Producto base</span>
                <span className="opacity-80">{media.length}</span>
              </button>

              {colorScopes.length > 0 && (
                <div className="pt-2">
                  <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                    Color / Sabor
                  </p>
                  {colorScopes.map((scope) => {
                    const count = media.filter(
                      (m) => m.colorFilter.trim().toLowerCase() === scope.value.toLowerCase()
                    ).length;
                    return (
                      <button
                        key={`color-${scope.value}`}
                        type="button"
                        onClick={() => setSelectedScope(scope.value)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium capitalize transition ${
                          selectedScope.toLowerCase() === scope.value.toLowerCase()
                            ? 'bg-blue-600 text-white'
                            : 'text-neutral-700 hover:bg-neutral-200/60 dark:text-neutral-300 dark:hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate">{scope.label}</span>
                        <span className="opacity-80">{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {sizeScopes.length > 0 && (
                <div className="pt-2">
                  <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                    Talla / Presentación
                  </p>
                  {sizeScopes.map((scope) => {
                    const count = media.filter(
                      (m) => m.colorFilter.trim().toLowerCase() === scope.value.toLowerCase()
                    ).length;
                    return (
                      <button
                        key={`size-${scope.value}`}
                        type="button"
                        onClick={() => setSelectedScope(scope.value)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                          selectedScope.toLowerCase() === scope.value.toLowerCase()
                            ? 'bg-blue-600 text-white'
                            : 'text-neutral-700 hover:bg-neutral-200/60 dark:text-neutral-300 dark:hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate">{scope.label}</span>
                        <span className="opacity-80">{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Panel central: Imágenes asignadas + metadatos + Video 360° */}
          <div className="flex min-h-0 flex-col overflow-hidden p-4 lg:col-span-5">
            <div className="mb-2.5 flex items-center justify-between">
              <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                Imágenes asignadas{' '}
                {selectedScope ? `(Variante: ${selectedScope})` : '(Todas)'} — {scopeItems.length}
              </p>
            </div>

            <div className="flex-1 overflow-y-auto">
              {scopeItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-xs text-neutral-500 dark:border-white/15 dark:text-neutral-400">
                  Haz clic en cualquier imagen del File Browser a la derecha para asignarla aquí.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {scopeItems.map(({ item, globalIndex }, pos) => {
                    const isSelected = selectedIndex === globalIndex;
                    return (
                      <div
                        key={`${item.path}-${globalIndex}`}
                        onClick={() => setSelectedIndex(globalIndex)}
                        className={`cursor-pointer overflow-hidden rounded-lg border transition ${
                          isSelected
                            ? 'border-blue-500 ring-2 ring-blue-500/30'
                            : 'border-neutral-200 hover:border-neutral-400 dark:border-white/10'
                        }`}
                      >
                        <div className="relative aspect-square bg-neutral-100 dark:bg-neutral-800">
                          <img
                            src={getDisImageUrl(item.path, 'thumb')}
                            alt={item.alt || 'Imagen'}
                            className="h-full w-full object-cover"
                          />
                          {globalIndex === 0 && (
                            <span className="absolute top-1.5 left-1.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              Principal
                            </span>
                          )}
                          {globalIndex === 1 && (
                            <span className="absolute top-1.5 left-1.5 rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              Hover
                            </span>
                          )}
                          {item.colorFilter && (
                            <span className="absolute right-1.5 bottom-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] capitalize text-white">
                              {item.colorFilter}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between bg-neutral-50 px-1.5 py-1 text-[11px] dark:bg-neutral-800/70">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              disabled={globalIndex === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveItem(globalIndex, -1);
                              }}
                              title="Mover a la izquierda"
                              className="rounded border border-neutral-300 px-1.5 disabled:opacity-30 dark:border-white/15"
                            >
                              ←
                            </button>
                            <button
                              type="button"
                              disabled={globalIndex === media.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveItem(globalIndex, 1);
                              }}
                              title="Mover a la derecha"
                              className="rounded border border-neutral-300 px-1.5 disabled:opacity-30 dark:border-white/15"
                            >
                              →
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeItem(globalIndex);
                            }}
                            title={`Quitar imagen #${pos + 1}`}
                            className="text-red-600 hover:underline dark:text-red-400"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Editor de metadatos de la miniatura seleccionada */}
            {activeItem && selectedIndex !== null && (
              <div className="mt-3 space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-xs dark:border-white/10 dark:bg-neutral-800/50">
                <p className="font-semibold text-neutral-800 dark:text-neutral-200">
                  Metadatos de imagen #{selectedIndex + 1}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="text-[11px] text-neutral-500">Path (solo lectura)</span>
                    <input
                      type="text"
                      readOnly
                      value={activeItem.path}
                      className="mt-0.5 w-full rounded border border-neutral-200 bg-neutral-100 px-2 py-1 font-mono text-[11px] text-neutral-600 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-400"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-neutral-500">Alt (SEO / accesibilidad)</span>
                    <input
                      type="text"
                      value={activeItem.alt}
                      onChange={(e) =>
                        setMedia((prev) =>
                          prev.map((row, i) =>
                            i === selectedIndex ? { ...row, alt: e.target.value } : row
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-neutral-500">Title</span>
                    <input
                      type="text"
                      value={activeItem.title}
                      onChange={(e) =>
                        setMedia((prev) =>
                          prev.map((row, i) =>
                            i === selectedIndex ? { ...row, title: e.target.value } : row
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Bloque discreto de Video 360° */}
            <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-xs dark:border-white/10">
              <div className="min-w-0">
                <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                  Video 360°:{' '}
                </span>
                <span className="truncate font-mono text-[11px] text-neutral-500">
                  {videoPath || 'Sin video (haz clic en un .mp4 a la derecha)'}
                </span>
              </div>
              {videoPath && (
                <button
                  type="button"
                  onClick={() => setVideoPath('')}
                  className="flex-none text-red-600 hover:underline dark:text-red-400"
                >
                  Quitar
                </button>
              )}
            </div>
          </div>

          {/* Panel derecho: File Browser del Tenant */}
          <div className="flex min-h-0 flex-col overflow-hidden p-3 lg:col-span-5">
            <p className="mb-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              File Browser del Tenant (clic en una imagen para asignar)
            </p>
            <div className="min-h-0 flex-1">
              <MediaBrowserPanel mode="picker" compact onPickFile={handlePickFromBrowser} />
            </div>
          </div>
        </div>

        {/* Footer del modal */}
        <div className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3 dark:border-white/10 dark:bg-neutral-950/60">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-neutral-300 bg-white px-4 py-1.5 text-sm font-medium text-neutral-800 hover:bg-neutral-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onApply(media, videoPath)}
            className="rounded-lg bg-blue-600 px-5 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Aplicar imágenes
          </button>
        </div>
      </div>
    </div>
  );
}
