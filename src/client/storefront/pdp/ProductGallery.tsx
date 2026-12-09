import { useEffect, useState } from 'react';
import { getDisImageProps } from '@shared/helpers/disImageHelper';
import type { ProductMedia } from '@shared/types/index';

interface ProductGalleryProps {
  gallery: ProductMedia[];
  alt: string;
}

export function ProductGallery({ gallery, alt }: ProductGalleryProps) {
  const [active, setActive] = useState(0);
  const galleryKey = gallery.map((media) => media.id).join('|');

  // Al cambiar de variante (otra galería filtrada) vuelve a la primera foto.
  useEffect(() => setActive(0), [galleryKey]);

  const current = gallery[Math.min(active, gallery.length - 1)];
  const main = getDisImageProps(current?.path, 'pdp', current?.alt ?? alt, { loading: 'eager' });

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl bg-gray-100">
        <img {...main} height={main.width} fetchPriority="high" className="aspect-square w-full object-cover" />
      </div>

      {gallery.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {gallery.map((media, index) => {
            const thumb = getDisImageProps(media.path, 'thumb', media.alt);
            return (
              <li key={media.id} className="flex-none">
                <button
                  type="button"
                  onClick={() => setActive(index)}
                  aria-label={`Ver foto ${index + 1}`}
                  aria-current={index === active}
                  className={`overflow-hidden rounded-lg border-2 ${
                    index === active ? 'border-gray-900' : 'border-transparent opacity-70 hover:opacity-100'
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
