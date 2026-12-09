import { useEffect, useMemo, useState } from 'react';
import { getDisImageProps, getDisImageUrl } from '@shared/helpers/disImageHelper';
import type { ProductMedia } from '@shared/types/index';

interface ProductGalleryProps {
  gallery: ProductMedia[];
  videoUrl?: string | null;
  alt: string;
}

type GalleryItem =
  | { id: string; type: 'image'; path: string; alt: string }
  | { id: string; type: 'video'; src: string; posterPath: string | null; alt: string };

function PlayIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="currentColor"
      className="h-5 w-5 text-white drop-shadow"
      aria-hidden="true"
    >
      <path d="M8 5.14v14l11-7-11-7z" />
    </svg>
  );
}

export function ProductGallery({ gallery, videoUrl, alt }: ProductGalleryProps) {
  const [active, setActive] = useState(0);
  const galleryKey = gallery.map((media) => media.id).join('|');

  const galleryItems = useMemo<GalleryItem[]>(() => {
    const images: GalleryItem[] = gallery.map((media) => ({
      id: media.id,
      type: 'image',
      path: media.path,
      alt: media.alt,
    }));

    if (videoUrl) {
      images.push({
        id: '__product-video__',
        type: 'video',
        src: videoUrl,
        posterPath: gallery[0]?.path ?? null,
        alt: `Video de ${alt}`,
      });
    }

    return images;
  }, [gallery, videoUrl, alt]);

  // Al cambiar de variante/color, reinicia siempre a la primera imagen de esa variante.
  useEffect(() => {
    setActive(0);
  }, [galleryKey]);

  const safeIndex = Math.min(active, Math.max(0, galleryItems.length - 1));
  const current = galleryItems[safeIndex];

  return (
    <div className="space-y-3">
      {/* Visor principal unificado (mismo contenedor y aspect-square para fotos y video) */}
      <div className="overflow-hidden rounded-2xl bg-neutral-100 dark:bg-neutral-900">
        {current?.type === 'video' ? (
          <video
            key={current.src}
            controls
            playsInline
            preload="metadata"
            poster={current.posterPath ? getDisImageUrl(current.posterPath, 'pdp') : undefined}
            src={current.src}
            aria-label={current.alt}
            className="aspect-square w-full bg-black object-cover"
          />
        ) : (
          (() => {
            const main = getDisImageProps(
              current?.type === 'image' ? current.path : null,
              'pdp',
              current?.alt ?? alt,
              { loading: 'eager' }
            );
            return (
              <img
                {...main}
                height={main.width}
                fetchPriority="high"
                className="aspect-square w-full object-cover"
              />
            );
          })()
        )}
      </div>

      {/* Miniaturas unificadas (fotos + video con ícono Play) */}
      {galleryItems.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {galleryItems.map((item, index) => {
            const isSelected = index === safeIndex;

            if (item.type === 'video') {
              const thumb = item.posterPath
                ? getDisImageProps(item.posterPath, 'thumb', item.alt)
                : null;
              return (
                <li key={item.id} className="flex-none">
                  <button
                    type="button"
                    onClick={() => setActive(index)}
                    aria-label="Ver video del producto"
                    aria-current={isSelected}
                    className={`relative block h-16 w-16 overflow-hidden rounded-lg border-2 bg-neutral-900 ${
                      isSelected
                        ? 'border-neutral-900 dark:border-white'
                        : 'border-transparent opacity-80 hover:opacity-100'
                    }`}
                  >
                    {thumb && (
                      <img
                        {...thumb}
                        height={thumb.width}
                        className="h-full w-full object-cover opacity-65"
                      />
                    )}
                    <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60">
                        <PlayIcon />
                      </span>
                    </span>
                  </button>
                </li>
              );
            }

            const thumb = getDisImageProps(item.path, 'thumb', item.alt);
            return (
              <li key={item.id} className="flex-none">
                <button
                  type="button"
                  onClick={() => setActive(index)}
                  aria-label={`Ver foto ${index + 1}`}
                  aria-current={isSelected}
                  className={`block overflow-hidden rounded-lg border-2 ${
                    isSelected
                      ? 'border-neutral-900 dark:border-white'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img {...thumb} height={thumb.width} className="h-16 w-16 object-cover" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
